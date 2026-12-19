/** @jsxRuntime automatic */
/** @jsxImportSource react */
"use client";

import {
  Check,
  ChevronRight,
  Pause,
  Play,
  RefreshCw,
  Repeat,
  RotateCcw,
  SlidersHorizontal,
  StepForward,
} from "lucide-react";
import {
  ARENA_PRESET_CATALOG,
  type ArenaDisplayFlags,
  type ArenaPlaybackSpeed,
  type ArenaPresetId,
} from "../../logic/powerLab/arena";
import type { ArenaScenarioConfig } from "../../logic/powerLab/types";
import type { ExtendedStatusId } from "../../logic/statusReactions";
import styles from "./ArenaInspector.module.scss";
import {
  ARENA_PRESET_CARD_META,
  ArenaPresetDiagram,
} from "./ArenaPresetDiagram";
import {
  clampNumericScenarioField,
  getPresetDisplayLabel,
  PATCH_TARGET_STATUS_PRESETS,
  PLAYBACK_SPEED_OPTIONS,
  patchScenarioConfig,
} from "./arenaInspectorModel";

/** Props accepted by `ArenaScenarioControls`. */
export interface ArenaScenarioControlsProps {
  /** Compact mode for embedding directly inside the Live preview column. */
  compact?: boolean;
  /** Optional display flags (`showHitboxes`, `showPaths`, `manualControl`). */
  displayFlags?: Partial<ArenaDisplayFlags>;
  /** Render without the outer card box when mounted directly in the Test arena tab. */
  flat?: boolean;
  /** Parent-owned paused state (component never runs its own clock). */
  isPaused: boolean;
  /** Intent callback when display toggles change. */
  onDisplayFlagsChange?: (next: ArenaDisplayFlags) => void;
  /** Intent callback for pause/resume. */
  onPauseToggle?: (paused: boolean) => void;
  /** Intent callback for playback rate (`0.25x`, `0.5x`, `1x`). */
  onPlaybackSpeedChange?: (speed: ArenaPlaybackSpeed) => void;
  /** Intent callback for repeating the last cast. */
  onRepeatCast?: () => void;
  /** Intent callback for resetting the isolated Arena scenario. */
  onReset?: () => void;
  /** Intent callback for respawning all Arena targets. */
  onRespawnTargets?: () => void;
  /** Emitted when any Arena scenario field or toggle changes. */
  onScenarioChange: (next: ArenaScenarioConfig) => void;
  /** Intent callback for advancing exactly one fixed simulation tick. */
  onSingleStep?: () => void;
  /** Active parent-owned playback speed multiplier. */
  playbackSpeed: ArenaPlaybackSpeed;
  /** Current Arena scenario configuration. */
  scenario: ArenaScenarioConfig;
}

interface ScenarioToggleDef {
  key:
    | "cooldownBypass"
    | "disableEnemyAttacks"
    | "forcedCrit"
    | "freezeEnemyMovement"
    | "includeDryControlTarget"
    | "infiniteTargetHp"
    | "invinciblePlayer"
    | "unlimitedMana";
  label: string;
}

const SCENARIO_TOGGLES: readonly ScenarioToggleDef[] = [
  { key: "invinciblePlayer", label: "Invincible player" },
  { key: "unlimitedMana", label: "Unlimited mana" },
  { key: "cooldownBypass", label: "Cooldown bypass" },
  { key: "forcedCrit", label: "Forced crit" },
  { key: "freezeEnemyMovement", label: "Freeze enemy movement" },
  { key: "disableEnemyAttacks", label: "Disable enemy attacks" },
  { key: "infiniteTargetHp", label: "Infinite target HP" },
  { key: "includeDryControlTarget", label: "Dry control dummy" },
];

/** Builds a short one-line summary for the collapsed fine-grain controls header. */
function buildFineGrainSummary(
  scenario: ArenaScenarioConfig,
  displayFlags: ArenaDisplayFlags,
): string {
  const activeToggleCount =
    SCENARIO_TOGGLES.filter((t) => scenario[t.key]).length +
    (displayFlags.showHitboxes ? 1 : 0) +
    (displayFlags.showPaths ? 1 : 0) +
    (displayFlags.manualControl ? 1 : 0);
  const parts = [
    `Seed ${scenario.seed}`,
    `${scenario.targetCount}× ${scenario.enemyArchetype}`,
    `${activeToggleCount} toggles on`,
  ];
  if (scenario.preAppliedStatuses.length > 0) {
    parts.push(scenario.preAppliedStatuses.join(", "));
  }
  return parts.join(" · ");
}

/**
 * Isolated Arena preset picker, transport controls, and collapsible fine-grain
 * overrides. Emits all playback actions to the parent without creating an
 * independent timer.
 *
 * @param props - Scenario config, parent playback state, and intent callbacks
 * @returns Scenario controls card
 */
export function ArenaScenarioControls({
  compact = false,
  displayFlags,
  flat = false,
  isPaused,
  onDisplayFlagsChange,
  onPauseToggle,
  onPlaybackSpeedChange,
  onRepeatCast,
  onReset,
  onRespawnTargets,
  onScenarioChange,
  onSingleStep,
  playbackSpeed,
  scenario,
}: ArenaScenarioControlsProps) {
  const activePresetMeta = ARENA_PRESET_CATALOG.find(
    (entry) => entry.id === scenario.presetId,
  );
  const resolvedDisplay: ArenaDisplayFlags = {
    manualControl: displayFlags?.manualControl ?? false,
    showHitboxes: displayFlags?.showHitboxes ?? false,
    showPaths: displayFlags?.showPaths ?? false,
  };
  const fineGrainSummary = buildFineGrainSummary(scenario, resolvedDisplay);

  function togglePreAppliedStatus(statusId: ExtendedStatusId) {
    const exists = scenario.preAppliedStatuses.includes(statusId);
    const nextStatuses = exists
      ? scenario.preAppliedStatuses.filter((s) => s !== statusId)
      : [...scenario.preAppliedStatuses, statusId];
    onScenarioChange(
      patchScenarioConfig(scenario, { preAppliedStatuses: nextStatuses }),
    );
  }

  const useFlat = flat || compact;
  return (
    <section
      aria-label="Arena Scenario Controls"
      className={`${useFlat ? styles.flatSection : styles.card} ${compact ? styles.compactSection : ""}`}
      data-testid="arena-scenario-controls"
    >
      <div className={useFlat ? styles.flatHeader : styles.cardHeader}>
        <div>
          <h3 className={useFlat ? styles.flatTitle : styles.cardTitle}>
            {compact
              ? `Scene (${ARENA_PRESET_CATALOG.length})`
              : `Scenario presets (${ARENA_PRESET_CATALOG.length})`}
          </h3>
          {compact ? null : (
            <p className={styles.cardHint}>
              Pick a realistic encounter to replay your power against — isolated
              from your live run.
            </p>
          )}
        </div>
        <span className={`${styles.badge} ${styles.badgeLocal}`}>
          {activePresetMeta?.label ?? scenario.presetId}
        </span>
      </div>

      <div className={compact ? styles.presetGridCompact : styles.presetGrid}>
        {ARENA_PRESET_CATALOG.map((preset) => {
          const active = preset.id === scenario.presetId;
          const cardMeta = ARENA_PRESET_CARD_META[preset.id];
          return (
            <button
              aria-pressed={active}
              className={`${styles.presetCard} ${active ? styles.presetCardActive : ""}`}
              data-testid={`arena-preset-card-${preset.id}`}
              key={preset.id}
              onClick={() =>
                onScenarioChange(
                  patchScenarioConfig(scenario, { presetId: preset.id }),
                )
              }
              type="button"
            >
              <div className={styles.presetDiagram}>
                <ArenaPresetDiagram presetId={preset.id} />
                <span className={styles.presetCategory}>
                  {cardMeta.category}
                </span>
                {active ? (
                  <span aria-hidden="true" className={styles.presetCheck}>
                    <Check size={12} strokeWidth={3} />
                  </span>
                ) : null}
              </div>
              <strong className={styles.presetTitle}>{preset.label}</strong>
              {compact ? null : (
                <span className={styles.presetDesc}>{cardMeta.useFor}</span>
              )}
            </button>
          );
        })}
      </div>

      {scenario.presetId === "simulated-coop" ? (
        <div className={styles.callout} data-testid="simulated-coop-notice">
          <strong>Local simulated allies only (no network):</strong> party seats
          are locally simulated for HP scaling and formation drills. Zero room
          updates or network writes are sent.{" "}
          <label htmlFor="arena-party-size">Party size:</label>{" "}
          <select
            aria-label="Simulated party size"
            className={styles.select}
            id="arena-party-size"
            onChange={(event) =>
              onScenarioChange(
                patchScenarioConfig(scenario, {
                  simulatedPartySize: clampNumericScenarioField(
                    event.target.value,
                    1,
                    4,
                    scenario.simulatedPartySize,
                    true,
                  ) as 1 | 2 | 3 | 4,
                }),
              )
            }
            style={{ display: "inline-block", width: "72px" }}
            value={scenario.simulatedPartySize}
          >
            <option value={1}>1</option>
            <option value={2}>2</option>
            <option value={3}>3</option>
            <option value={4}>4</option>
          </select>
        </div>
      ) : null}

      {compact ? (
        <div className={styles.compactRateRow}>
          <span className={styles.label}>Playback rate</span>
          <fieldset
            aria-label="Playback rate selector"
            className={styles.speedGroup}
            style={{ border: 0, margin: 0, padding: 0 }}
          >
            {PLAYBACK_SPEED_OPTIONS.map((speed) => {
              const active = playbackSpeed === speed;
              return (
                <button
                  aria-pressed={active}
                  className={`${styles.speedButton} ${active ? styles.speedButtonActive : ""}`}
                  data-testid={`arena-speed-${speed}`}
                  disabled={!onPlaybackSpeedChange}
                  key={speed}
                  onClick={() => onPlaybackSpeedChange?.(speed)}
                  type="button"
                >
                  {speed}x
                </button>
              );
            })}
          </fieldset>
        </div>
      ) : (
        <div className={styles.transportRow}>
          <div className={styles.buttonGroup}>
            <button
              className={styles.actionButton}
              data-testid="arena-action-reset"
              disabled={!onReset}
              onClick={() => onReset?.()}
              type="button"
            >
              <RotateCcw aria-hidden="true" size={13} />
              Reset
            </button>
            <button
              className={styles.actionButton}
              data-testid="arena-action-repeat-cast"
              disabled={!onRepeatCast}
              onClick={() => onRepeatCast?.()}
              type="button"
            >
              <Repeat aria-hidden="true" size={13} />
              Repeat Cast
            </button>
            <button
              className={styles.actionButton}
              data-testid="arena-action-respawn"
              disabled={!onRespawnTargets}
              onClick={() => onRespawnTargets?.()}
              type="button"
            >
              <RefreshCw aria-hidden="true" size={13} />
              Respawn Targets
            </button>
            <button
              className={`${styles.actionButton} ${isPaused ? "" : styles.actionButtonPrimary}`}
              data-testid="arena-action-pause"
              disabled={!onPauseToggle}
              onClick={() => onPauseToggle?.(!isPaused)}
              type="button"
            >
              {isPaused ? (
                <Play aria-hidden="true" size={13} />
              ) : (
                <Pause aria-hidden="true" size={13} />
              )}
              {isPaused ? "Resume" : "Pause"}
            </button>
            <button
              className={styles.actionButton}
              data-testid="arena-action-single-step"
              disabled={!onSingleStep}
              onClick={() => onSingleStep?.()}
              type="button"
            >
              <StepForward aria-hidden="true" size={13} />
              Single Step
            </button>
          </div>

          <fieldset
            aria-label="Playback rate selector"
            className={styles.speedGroup}
            style={{ border: 0, margin: 0, padding: 0 }}
          >
            <span className={styles.label}>Rate</span>
            {PLAYBACK_SPEED_OPTIONS.map((speed) => {
              const active = playbackSpeed === speed;
              return (
                <button
                  aria-pressed={active}
                  className={`${styles.speedButton} ${active ? styles.speedButtonActive : ""}`}
                  data-testid={`arena-speed-${speed}`}
                  disabled={!onPlaybackSpeedChange}
                  key={speed}
                  onClick={() => onPlaybackSpeedChange?.(speed)}
                  type="button"
                >
                  {speed}x
                </button>
              );
            })}
          </fieldset>
        </div>
      )}

      <details className={styles.fineGrain}>
        <summary className={styles.fineGrainSummary}>
          <span className={styles.fineGrainTitle}>
            <ChevronRight
              aria-hidden="true"
              className={styles.fineGrainChevron}
              size={14}
            />
            <SlidersHorizontal aria-hidden="true" size={13} />
            Fine-grain controls
          </span>
          <span className={styles.fineGrainMeta}>{fineGrainSummary}</span>
        </summary>

        <div className={styles.fineGrainBody}>
          <div className={styles.controlGrid}>
            <label className={`${styles.field} ${styles.fieldWide}`}>
              <span className={styles.label}>Scenario Preset</span>
              <select
                aria-label="Scenario preset"
                className={styles.select}
                data-testid="arena-preset-select"
                onChange={(event) =>
                  onScenarioChange(
                    patchScenarioConfig(scenario, {
                      presetId: event.target.value as ArenaPresetId,
                    }),
                  )
                }
                value={scenario.presetId}
              >
                {ARENA_PRESET_CATALOG.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {getPresetDisplayLabel(preset.id)}
                  </option>
                ))}
              </select>
            </label>

            <label className={styles.field}>
              <span className={styles.label}>Seed</span>
              <input
                aria-label="Arena seed"
                className={styles.input}
                data-testid="arena-seed-input"
                onChange={(event) =>
                  onScenarioChange(
                    patchScenarioConfig(scenario, {
                      seed: clampNumericScenarioField(
                        event.target.value,
                        0,
                        2_147_483_647,
                        scenario.seed,
                        true,
                      ),
                    }),
                  )
                }
                step={1}
                type="number"
                value={scenario.seed}
              />
            </label>

            <label className={styles.field}>
              <span className={styles.label}>Archetype</span>
              <select
                aria-label="Enemy archetype"
                className={styles.select}
                onChange={(event) =>
                  onScenarioChange(
                    patchScenarioConfig(scenario, {
                      enemyArchetype: event.target
                        .value as ArenaScenarioConfig["enemyArchetype"],
                    }),
                  )
                }
                value={scenario.enemyArchetype}
              >
                <option value="slime">Slime</option>
                <option value="sprite">Bramble Sprite</option>
                <option value="meadow-boss">Meadow Golem (Boss)</option>
              </select>
            </label>

            <label className={styles.field}>
              <span className={styles.label}>Target Count</span>
              <input
                aria-label="Target count"
                className={styles.input}
                data-testid="arena-target-count-input"
                max={24}
                min={1}
                onChange={(event) =>
                  onScenarioChange(
                    patchScenarioConfig(scenario, {
                      targetCount: clampNumericScenarioField(
                        event.target.value,
                        1,
                        24,
                        scenario.targetCount,
                        true,
                      ),
                    }),
                  )
                }
                step={1}
                type="number"
                value={scenario.targetCount}
              />
            </label>

            <label className={styles.field}>
              <span className={styles.label}>Spacing (u)</span>
              <input
                aria-label="Target spacing"
                className={styles.input}
                max={10}
                min={0.6}
                onChange={(event) =>
                  onScenarioChange(
                    patchScenarioConfig(scenario, {
                      targetSpacingUnits: clampNumericScenarioField(
                        event.target.value,
                        0.6,
                        10,
                        scenario.targetSpacingUnits,
                      ),
                    }),
                  )
                }
                step={0.2}
                type="number"
                value={scenario.targetSpacingUnits}
              />
            </label>

            <label className={styles.field}>
              <span className={styles.label}>Distance (u)</span>
              <input
                aria-label="Target distance"
                className={styles.input}
                max={16}
                min={0.8}
                onChange={(event) =>
                  onScenarioChange(
                    patchScenarioConfig(scenario, {
                      distanceUnits: clampNumericScenarioField(
                        event.target.value,
                        0.8,
                        16,
                        scenario.distanceUnits,
                      ),
                    }),
                  )
                }
                step={0.2}
                type="number"
                value={scenario.distanceUnits}
              />
            </label>

            <label className={styles.field}>
              <span className={styles.label}>Target HP Override</span>
              <input
                aria-label="Target HP override"
                className={styles.input}
                data-testid="arena-target-hp-input"
                min={1}
                onChange={(event) => {
                  const raw = event.target.value.trim();
                  if (raw === "") {
                    onScenarioChange(
                      patchScenarioConfig(scenario, {
                        targetHpOverride: undefined,
                      }),
                    );
                    return;
                  }
                  onScenarioChange(
                    patchScenarioConfig(scenario, {
                      targetHpOverride: clampNumericScenarioField(
                        raw,
                        1,
                        1_000_000,
                        scenario.targetHpOverride ?? 160,
                        true,
                      ),
                    }),
                  );
                }}
                placeholder="Default"
                step={10}
                type="number"
                value={scenario.targetHpOverride ?? ""}
              />
            </label>
          </div>

          <div className={styles.toggleGrid}>
            {SCENARIO_TOGGLES.map((toggle) => (
              <label className={styles.toggleItem} key={toggle.key}>
                <input
                  checked={scenario[toggle.key]}
                  className={styles.checkbox}
                  data-testid={`arena-toggle-${toggle.key}`}
                  onChange={(event) =>
                    onScenarioChange(
                      patchScenarioConfig(scenario, {
                        [toggle.key]: event.target.checked,
                      }),
                    )
                  }
                  type="checkbox"
                />
                <span>{toggle.label}</span>
              </label>
            ))}

            {onDisplayFlagsChange ? (
              <>
                <label className={styles.toggleItem}>
                  <input
                    checked={resolvedDisplay.showHitboxes}
                    className={styles.checkbox}
                    onChange={(event) =>
                      onDisplayFlagsChange({
                        ...resolvedDisplay,
                        showHitboxes: event.target.checked,
                      })
                    }
                    type="checkbox"
                  />
                  <span>Show hitboxes</span>
                </label>
                <label className={styles.toggleItem}>
                  <input
                    checked={resolvedDisplay.showPaths}
                    className={styles.checkbox}
                    onChange={(event) =>
                      onDisplayFlagsChange({
                        ...resolvedDisplay,
                        showPaths: event.target.checked,
                      })
                    }
                    type="checkbox"
                  />
                  <span>Show paths</span>
                </label>
                <label className={styles.toggleItem}>
                  <input
                    checked={resolvedDisplay.manualControl}
                    className={styles.checkbox}
                    onChange={(event) =>
                      onDisplayFlagsChange({
                        ...resolvedDisplay,
                        manualControl: event.target.checked,
                      })
                    }
                    type="checkbox"
                  />
                  <span>Manual control</span>
                </label>
              </>
            ) : null}
          </div>

          <div className={styles.field}>
            <span className={styles.label}>Pre-applied Target Statuses</span>
            <div className={styles.statusChipRow}>
              {PATCH_TARGET_STATUS_PRESETS.map((statusId) => {
                const active = scenario.preAppliedStatuses.includes(statusId);
                return (
                  <button
                    aria-pressed={active}
                    className={`${styles.statusChip} ${active ? styles.statusChipActive : ""}`}
                    key={statusId}
                    onClick={() => togglePreAppliedStatus(statusId)}
                    type="button"
                  >
                    {statusId}
                  </button>
                );
              })}
            </div>
          </div>

          <p className={styles.smallMeta}>
            Rate ({playbackSpeed}x) adjusts playback speed only — simulation
            math stays fixed-dt.
          </p>
        </div>
      </details>
    </section>
  );
}
