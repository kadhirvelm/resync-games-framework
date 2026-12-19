"use client";

import {
  AlertTriangle,
  Code2,
  Copy,
  Crown,
  FastForward,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import type { MutableRefObject } from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ALL_BOSS_COLOSSAL_SHAPES,
  ALL_BOSS_PHASE_TRANSITIONS,
  ALL_BOSS_TIER_PROFILES,
  assembleBossFromSpec,
  BOSS_COLOSSAL_SHAPE_CATALOG,
  BOSS_EXCLUSIVE_TRAIT_CATALOG,
  BOSS_PHASE_TRANSITION_CATALOG,
  BOSS_RULE_GROUPS,
  BOSS_SIGNATURE_ATTACK_CATALOG,
  BOSS_SIGNATURE_GROUPS,
  BOSS_STARTER_PRESETS,
  BOSS_TIER_PROFILE_CATALOG,
  type BossAttackSlot,
  type BossBodyShape,
  type BossConstructBlueprint,
  type BossConstructStats,
  type BossExclusiveTraitId,
  type BossPhaseConfig,
  type BossSignatureAttackId,
  type BossSpec,
  bossConstructToSpec,
  cloneBossConstruct,
  computeBossEncounterSummary,
  createBossDraftSlot,
  createBossEnemySignatureSlot,
  createBossRecipeSlot,
  createBossSignatureSlot,
  deleteSavedBossConstruct,
  getBossBodyShapeMeta,
  loadSavedBossConstructs,
  type SavedBossConstruct,
  saveBossConstruct,
  validateBossConstruct,
} from "../../logic/bossLab";
import {
  appendPhase,
  phaseBounds,
  phaseRange,
} from "../../logic/bossLab/phaseEditor";
import {
  ALL_ENEMY_BODY_SHAPES,
  ALL_ENEMY_INTERACTION_TRAITS,
  ALL_ENEMY_MOVEMENT_BEHAVIORS,
  ALL_ENEMY_SIGNATURE_ATTACKS,
  ENEMY_BODY_SHAPE_CATALOG,
  ENEMY_MOVEMENT_CATALOG,
  ENEMY_SIGNATURE_ATTACK_CATALOG,
  ENEMY_TRAIT_CATALOG,
  type EnemyInteractionTraitId,
  type EnemySignatureAttackId,
} from "../../logic/enemyLab";
import {
  type GameplayState,
  spawnBossConstruct,
  triggerBossConstructAction,
} from "../../logic/gameplayLoop";
import {
  MELEE_WEAPON_CATALOG,
  MELEE_WEAPON_ORDER,
} from "../../logic/meleeSkills";
import { createPowerLibraryStore } from "../../logic/powerLibrary";
import {
  RANGED_WEAPON_CATALOG,
  RANGED_WEAPON_ORDER,
} from "../../logic/rangedProjectiles";
import {
  createDefaultSandboxDraft,
  getSandboxDraftSummary,
  MELEE_PRESET_LABELS,
  type MeleePresetKey,
  RANGED_PRESET_LABELS,
  type RangedPresetKey,
  type SandboxAbilityFamily,
  type SandboxDraft,
  toggleDraftKey,
} from "../../logic/sandboxBuilder";
import type { WandererState } from "../../logic/wandererSimulation";
import { resolveWorldPosition, type WorldMapData } from "../../logic/worldMap";
import styles from "../../TheWanderersExperience.module.scss";
import labStyles from "../enemyLab/EnemyLab.module.scss";
import bossStyles from "./BossLab.module.scss";
import { BossStudyCanvas } from "./BossStudyCanvas";

const ACCENT_SWATCHES = [
  "#dc2626",
  "#0e7490",
  "#15803d",
  "#b45309",
  "#7e22ce",
  "#be185d",
  "#1d4ed8",
  "#334155",
] as const;

const BOSS_SIZE_PRESETS: ReadonlyArray<{ label: string; scale: number }> = [
  { label: "Compact (125%)", scale: 1.25 },
  { label: "Large (145%)", scale: 1.45 },
  { label: "Colossal (165%)", scale: 1.65 },
  { label: "Titanic (185%)", scale: 1.85 },
];

type BossAttackFamilyChoice =
  "boss-signature" | "enemy-signature" | SandboxAbilityFamily;

const BOSS_ATTACK_FAMILIES: ReadonlyArray<{
  hint: string;
  id: BossAttackFamilyChoice;
  label: string;
}> = [
  {
    hint: "Lasers, shockwaves, safe-spot, meteors, pylons",
    id: "boss-signature",
    label: "Boss-only",
  },
  {
    hint: "Spiral, +/×, mortar, swarmer adds",
    id: "enemy-signature",
    label: "Enemy-only",
  },
  { hint: "Power Lab projectiles", id: "ranged", label: "Ranged" },
  { hint: "Power Lab weapon swings", id: "melee", label: "Melee" },
  { hint: "Piercing rays & cones", id: "beam", label: "Beam" },
  { hint: "Blasts & hazard zones", id: "burst-zone", label: "Area" },
  { hint: "Self-barrier ward", id: "defense", label: "Ward" },
  { hint: "Centered damage pulse", id: "aura-cast", label: "Pulse" },
];

const BOSS_RANGED_KEYS: readonly RangedPresetKey[] = [
  "coneTriple",
  "ringBurst",
  "staggeredBurst",
  "homing",
  "boomerang",
  "pierceTwo",
];

const BOSS_MELEE_KEYS: readonly MeleePresetKey[] = [
  "wideCleave",
  "crossSlash",
  "ringWhirlwind",
  "heavyKnockback",
];

const BOSS_STAT_FIELDS: ReadonlyArray<{
  key: keyof BossConstructStats;
  label: string;
  max: number;
  min: number;
  step: number;
}> = [
  { key: "maxHealth", label: "Boss HP", max: 1500, min: 120, step: 20 },
  { key: "attackDamage", label: "Damage", max: 65, min: 6, step: 1 },
  { key: "moveSpeed", label: "Speed", max: 5, min: 0.6, step: 0.1 },
  {
    key: "attacksBeforeRecovery",
    label: "Moves before opening",
    max: 6,
    min: 2,
    step: 1,
  },
  {
    key: "recoveryWindowSeconds",
    label: "Vulnerable window (s)",
    max: 3.5,
    min: 0.8,
    step: 0.1,
  },
  {
    key: "telegraphSeconds",
    label: "Wind-up (s)",
    max: 1.6,
    min: 0.35,
    step: 0.05,
  },
];

interface BossLabModalProps {
  gameplayRef: MutableRefObject<GameplayState>;
  onClose: () => void;
  onSyncNow: () => void;
  previewOnly?: boolean;
  stateRef: MutableRefObject<WandererState>;
  world: WorldMapData;
}

/**
 * Dedicated Boss Lab modal (`F4`). Assemble multi-phase roguelike bosses with
 * colossal silhouettes, HP threshold transitions (Tethered Ward Pylons, Rebirth 2nd Bar,
 * Cataclysm Storms), Wizard-of-Legend attack cadence openings, 8 boss-exclusive signatures,
 * and full reuse of Character Power Lab & Enemy Lab foundations.
 */
export function BossLabModal({
  gameplayRef,
  onClose,
  onSyncNow,
  previewOnly = false,
  stateRef,
  world,
}: BossLabModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [sourceId, setSourceId] = useState<string>(BOSS_STARTER_PRESETS[0].id);
  const [blueprint, setBlueprint] = useState<BossConstructBlueprint>(() =>
    cloneBossConstruct(BOSS_STARTER_PRESETS[0]),
  );
  const [panel, setPanel] = useState("Phases");
  const editor = useRef<HTMLDivElement>(null);
  const [phaseIdx, setPhaseIdx] = useState(0);
  const [slotIdx, setSlotIdx] = useState(0);
  const [previewSlotTrigger, setPreviewSlotTrigger] = useState<{
    nonce: number;
    phaseIndex: number;
    slotIndex: number;
  } | null>(null);
  const [roster, setRoster] = useState<SavedBossConstruct[]>(() =>
    loadSavedBossConstructs(),
  );
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [specOpen, setSpecOpen] = useState(false);
  const [specText, setSpecText] = useState("");
  const [powerLibrary] = useState(() => createPowerLibraryStore());
  const savedPowers = useMemo(() => powerLibrary.listRecipes(), [powerLibrary]);
  const summary = useMemo(
    () => computeBossEncounterSummary(blueprint),
    [blueprint],
  );
  const validation = useMemo(
    () => validateBossConstruct(blueprint),
    [blueprint],
  );

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const isPreset = blueprint.id.startsWith("boss-preset-");
  const safePhaseIdx = Math.min(phaseIdx, blueprint.phases.length - 1);
  const activePhase = blueprint.phases[safePhaseIdx] ?? blueprint.phases[0];
  const safeSlotIdx = Math.min(
    slotIdx,
    Math.max(0, activePhase.attackSlots.length - 1),
  );
  const activeSlot = activePhase.attackSlots[safeSlotIdx];

  const second = blueprint.phases[1];
  let openingText =
    "This boss uses one set of moves for the whole fight. Add a phase to change them as HP drops.";
  if (second)
    openingText =
      second.transition === "rebirth-bar"
        ? "The boss uses these moves until it revives. Phase 2 starts with a fresh 60% health bar."
        : `The boss starts with these moves. At ${second.triggerHpPercent}% HP it switches to Phase 2’s movement and attacks.`;
  const bounds = phaseBounds(blueprint.phases, safePhaseIdx);
  const lastPhase = safePhaseIdx === blueprint.phases.length - 1;
  const rebirth = activePhase.transition === "rebirth-bar";
  /** Focus a phase and its opening attack in the editor and arena. */
  const selectPhase = (index: number) => {
    setPhaseIdx(index);
    setSlotIdx(0);
    setPanel("Phases");
    setSpecOpen(false);
    editor.current?.scrollTo(0, 0);
  };

  const loadBoss = (bp: BossConstructBlueprint) => {
    setBlueprint(cloneBossConstruct(bp));
    setSourceId(bp.id);
    selectPhase(0);
    setStatusNote(null);
  };

  const patch = (next: Partial<BossConstructBlueprint>) => {
    setStatusNote(null);
    setBlueprint((prev) => ({ ...prev, ...next }));
  };

  const patchStat = (key: keyof BossConstructStats, raw: string) => {
    const field = BOSS_STAT_FIELDS.find((f) => f.key === key);
    const val = Number(raw);
    if (!field || Number.isNaN(val)) return;
    const clamped = Math.min(field.max, Math.max(field.min, val));
    setBlueprint((prev) => ({
      ...prev,
      stats: { ...prev.stats, [key]: clamped },
    }));
  };

  const patchActivePhase = (next: Partial<BossPhaseConfig>) => {
    setStatusNote(null);
    setBlueprint((prev) => {
      const mapped = prev.phases.map((p, i) =>
        i === safePhaseIdx ? { ...p, ...next } : p,
      );
      return {
        ...prev,
        phases: [mapped[0] ?? prev.phases[0], ...mapped.slice(1)],
      };
    });
  };

  const updateActiveSlot = (
    updater: (cur: BossAttackSlot) => BossAttackSlot,
  ) => {
    setStatusNote(null);
    setBlueprint((prev) => {
      const mapped = prev.phases.map((p, i) => {
        if (i !== safePhaseIdx) return p;
        return {
          ...p,
          attackSlots: p.attackSlots.map((s, si) =>
            si === safeSlotIdx ? updater(s) : s,
          ),
        };
      });
      return {
        ...prev,
        phases: [mapped[0] ?? prev.phases[0], ...mapped.slice(1)],
      };
    });
  };

  /** Start a new phase with the preceding moves and a faster tempo. */
  const handleAddPhase = () => {
    const phases = appendPhase(blueprint.phases);
    if (phases === blueprint.phases) return;
    patch({ phases });
    selectPhase(phases.length - 1);
  };

  const handleRemovePhase = () => {
    if (blueprint.phases.length <= 1 || safePhaseIdx === 0) return;
    setBlueprint((prev) => {
      const filtered = prev.phases.filter((_, i) => i !== safePhaseIdx);
      return {
        ...prev,
        phases: [filtered[0] ?? prev.phases[0], ...filtered.slice(1)],
      };
    });
    selectPhase(safePhaseIdx - 1);
  };

  const handleAddAttackSlot = () => {
    if (activePhase.attackSlots.length >= 3) return;
    const added = createBossSignatureSlot("meteor-cataclysm");
    patchActivePhase({
      attackSlots: [...activePhase.attackSlots, added],
    });
    setSlotIdx(activePhase.attackSlots.length);
  };

  /** Move the selected attack one place and keep editing it. */
  const reorderMove = (offset: -1 | 1) => {
    if (!activeSlot) return;
    const attackSlots = [...activePhase.attackSlots];
    attackSlots.splice(safeSlotIdx, 1);
    attackSlots.splice(safeSlotIdx + offset, 0, activeSlot);
    patchActivePhase({ attackSlots });
    setSlotIdx(safeSlotIdx + offset);
  };

  const handleRemoveAttackSlot = () => {
    if (activePhase.attackSlots.length <= 1) return;
    patchActivePhase({
      attackSlots: activePhase.attackSlots.filter((_, i) => i !== safeSlotIdx),
    });
    setSlotIdx(0);
  };

  const toggleBossTrait = (id: BossExclusiveTraitId) => {
    setBlueprint((prev) => ({
      ...prev,
      bossTraits: prev.bossTraits.includes(id)
        ? prev.bossTraits.filter((t) => t !== id)
        : [...prev.bossTraits, id],
    }));
  };

  const toggleInteractionTrait = (id: EnemyInteractionTraitId) => {
    setBlueprint((prev) => ({
      ...prev,
      interactionTraits: prev.interactionTraits.includes(id)
        ? prev.interactionTraits.filter((t) => t !== id)
        : [...prev.interactionTraits, id],
    }));
  };

  const handleSave = (asCopy = false) => {
    const id = isPreset || asCopy ? `custom-boss-${Date.now()}` : blueprint.id;
    const name = asCopy ? `${blueprint.name} II` : blueprint.name;
    const toSave = { ...blueprint, id, name };
    setBlueprint(toSave);
    setSourceId(id);
    setRoster(saveBossConstruct(toSave));
    setStatusNote(`Saved “${name}”`);
  };

  const handleReset = () => {
    const source =
      BOSS_STARTER_PRESETS.find((p) => p.id === sourceId) ??
      roster.find((r) => r.blueprint.id === sourceId)?.blueprint;
    if (source) loadBoss(source);
  };

  const handleSpawnBoss = () => {
    if (previewOnly) return;
    const { facing, position } = stateRef.current;
    const point = resolveWorldPosition(
      { x: position.x + facing * 4.8, y: position.y },
      world,
    );
    gameplayRef.current = spawnBossConstruct(
      gameplayRef.current,
      blueprint,
      point,
    );
    onSyncNow();
    setStatusNote(`Summoned ${blueprint.name} in front of you!`);
  };

  const handleWorldAction = (action: "attack" | "next-phase") => {
    if (previewOnly) return;
    const res = triggerBossConstructAction(
      gameplayRef.current,
      stateRef.current.position,
      action,
    );
    gameplayRef.current = res.gameplay;
    onSyncNow();
    setStatusNote(
      res.triggeredCount > 0
        ? action === "next-phase"
          ? "Triggered next boss phase in world!"
          : "Boss fired its current rotation attack!"
        : "No eligible world boss. Summon one or check its current phase.",
    );
  };

  const handleClearBosses = () => {
    if (previewOnly) return;
    const before = gameplayRef.current.enemies.length;
    const kept = gameplayRef.current.enemies.filter(
      (e) => !e.bossConstruct && !e.id.startsWith("pylon-"),
    );
    gameplayRef.current = { ...gameplayRef.current, enemies: kept };
    onSyncNow();
    setStatusNote(`Cleared ${before - kept.length} spawned boss/pylon units`);
  };

  const handleToggleSpecDrawer = () => {
    editor.current?.scrollTo(0, 0);
    if (!specOpen) {
      setSpecText(JSON.stringify(bossConstructToSpec(blueprint), null, 2));
    }
    setSpecOpen((v) => !v);
  };

  const handleApplySpecJson = () => {
    try {
      const parsed = JSON.parse(specText) as BossSpec;
      if (
        !parsed ||
        typeof parsed.name !== "string" ||
        !Array.isArray(parsed.phases)
      ) {
        setStatusNote("Invalid BossSpec JSON: requires `name` and `phases[]`.");
        return;
      }
      const assembled = assembleBossFromSpec(parsed);
      setBlueprint(assembled);
      selectPhase(0);
      setSpecOpen(false);
      setStatusNote(`Assembled “${assembled.name}” from BossSpec JSON!`);
    } catch {
      setStatusNote("Could not parse JSON — check syntax and try again.");
    }
  };

  const handleCopySpecJson = () => {
    const json = JSON.stringify(bossConstructToSpec(blueprint), null, 2);
    setSpecText(json);
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(json);
      setStatusNote("Copied concise BossSpec JSON to clipboard!");
    }
  };

  const shapeMeta = getBossBodyShapeMeta(blueprint.bodyShape);
  const footerTags = [
    shapeMeta.label,
    `${summary.phaseCount} ${summary.phaseCount === 1 ? "phase" : "phases"}`,
    `${summary.effectiveHp} eHP`,
    `${blueprint.stats.attacksBeforeRecovery}-move cadence`,
    summary.tierBadge,
  ];

  return (
    <dialog
      aria-label="Boss Lab"
      className={styles.debugDrawer}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      ref={dialogRef}
    >
      <header className={styles.debugHeader}>
        <div className={styles.debugTitleRow}>
          <Crown aria-hidden="true" size={18} />
          <div>
            <strong>
              Boss Lab{previewOnly ? " · Online preview only" : ""}
            </strong>
            <small>
              Choose a boss, edit its phases, then summon it to play the full
              fight.
            </small>
          </div>
        </div>
        <div className={styles.debugQuickActions}>
          <button
            aria-pressed={specOpen}
            className={styles.debugMiniBtn}
            onClick={handleToggleSpecDrawer}
            title="View, copy, or paste a concise agent-friendly BossSpec JSON"
            type="button"
          >
            <Code2 aria-hidden="true" size={13} /> Spec JSON
          </button>
          <button
            className={styles.debugMiniBtn}
            disabled={previewOnly}
            onClick={handleClearBosses}
            title="Remove all spawned Boss Lab bosses and Ward Pylons from the world"
            type="button"
          >
            <Trash2 aria-hidden="true" size={13} /> Clear bosses
          </button>
          <button
            aria-label="Close Boss Lab"
            className={styles.debugCloseBtn}
            onClick={onClose}
            type="button"
          >
            <X aria-hidden="true" size={16} />
          </button>
        </div>
      </header>

      <div className={styles.workbench} data-rail={true}>
        {/* Left Roster Rail */}
        <nav
          aria-label="Boss roster"
          className={`${styles.branchNav} ${labStyles.rosterRail}`}
        >
          <strong>Starter bosses</strong>
          {BOSS_STARTER_PRESETS.map((preset) => (
            <button
              aria-pressed={sourceId === preset.id}
              key={preset.id}
              onClick={() => loadBoss(preset)}
              type="button"
            >
              <span
                className={labStyles.rosterDot}
                style={{ background: preset.accentColor }}
              />
              <span>
                {preset.name}
                <small>
                  {preset.phases.length} phases · {preset.subtitle}
                </small>
              </span>
            </button>
          ))}

          <div className={labStyles.rosterDivider}>
            <strong>Your bosses</strong>
            {roster.length === 0 ? (
              <p className={labStyles.rosterEmpty}>
                Saved custom bosses show up here.
              </p>
            ) : (
              roster.map((entry) => (
                <div className={labStyles.rosterRow} key={entry.blueprint.id}>
                  <button
                    aria-pressed={sourceId === entry.blueprint.id}
                    onClick={() => loadBoss(entry.blueprint)}
                    type="button"
                  >
                    <span
                      className={labStyles.rosterDot}
                      style={{ background: entry.blueprint.accentColor }}
                    />
                    <span>
                      {entry.blueprint.name}
                      <small>{entry.blueprint.phases.length} phases</small>
                    </span>
                  </button>
                  <button
                    aria-label={`Delete ${entry.blueprint.name}`}
                    className={labStyles.rosterDelete}
                    onClick={() =>
                      setRoster(deleteSavedBossConstruct(entry.blueprint.id))
                    }
                    title="Delete"
                    type="button"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))
            )}
          </div>
        </nav>

        {/* Middle Scrolling Editor */}
        <div
          className={`${styles.debugBody} ${bossStyles.editor}`}
          ref={editor}
        >
          <div className={labStyles.editorHeader}>
            <div className={labStyles.titleMeta}>
              <input
                aria-label="Boss name"
                className={labStyles.nameInput}
                onChange={(e) => patch({ name: e.target.value })}
                type="text"
                value={blueprint.name}
              />
            </div>
            <div className={styles.branchHeaderActions}>
              <button
                className={styles.debugMiniBtn}
                onClick={handleReset}
                title="Discard unsaved changes"
                type="button"
              >
                <RotateCcw aria-hidden="true" size={12} /> Reset
              </button>
              <button
                className={styles.debugMiniBtn}
                onClick={() => handleSave(true)}
                title="Save as a new boss copy"
                type="button"
              >
                <Copy aria-hidden="true" size={12} /> Duplicate
              </button>
            </div>
          </div>

          <div className={bossStyles.sticky}>
            <nav aria-label="Boss settings" className={bossStyles.tabs}>
              {["Phases", "Look & stats", "Rules & traits"].map((name) => (
                <button
                  aria-pressed={panel === name && !specOpen}
                  key={name}
                  onClick={() => {
                    setPanel(name);
                    setSpecOpen(false);
                    editor.current?.scrollTo(0, 0);
                  }}
                  type="button"
                >
                  {name}
                </button>
              ))}
            </nav>
            {panel === "Phases" && !specOpen && (
              <div className={bossStyles.timelineRow}>
                {blueprint.phases.map((ph, i) => (
                  <button
                    aria-pressed={safePhaseIdx === i}
                    className={bossStyles.phaseNode}
                    key={["opening", "middle", "final"][i]}
                    onClick={() => selectPhase(i)}
                    type="button"
                  >
                    <strong>Phase {i + 1}</strong>
                    <span>{ph.title.replace(/^Phase \d+ · /, "")}</span>
                    <small>{phaseRange(blueprint.phases, i)}</small>
                  </button>
                ))}
                {blueprint.phases.length < 3 &&
                  blueprint.phases.at(-1)?.transition !== "rebirth-bar" && (
                    <button
                      className={bossStyles.addPhaseTile}
                      onClick={handleAddPhase}
                      title="Copy the last phase and increase its tempo"
                      type="button"
                    >
                      <Plus size={14} />
                      Add phase
                    </button>
                  )}
              </div>
            )}
          </div>
          {validation.diagnostics.map((d) => (
            <div
              className={bossStyles.criticItem}
              data-severity={d.severity}
              key={d.code}
            >
              <AlertTriangle size={14} />
              {d.message}
            </div>
          ))}
          {specOpen ? (
            <div className={bossStyles.specPanel}>
              <div className={bossStyles.timelineHeader}>
                <span className={labStyles.subLabel}>
                  Import or export a boss
                </span>
                <div className={styles.branchHeaderActions}>
                  <button
                    className={styles.debugMiniBtn}
                    onClick={handleCopySpecJson}
                    type="button"
                  >
                    <Copy aria-hidden="true" size={12} /> Copy JSON
                  </button>
                  <button
                    className={bossStyles.testMoveBtn}
                    onClick={handleApplySpecJson}
                    type="button"
                  >
                    Apply Spec
                  </button>
                </div>
              </div>
              <textarea
                aria-label="BossSpec JSON"
                className={bossStyles.specTextarea}
                onChange={(e) => setSpecText(e.target.value)}
                value={specText}
              />
            </div>
          ) : null}

          {!specOpen && (
            <div className={labStyles.stepsStack}>
              {panel === "Look & stats" && (
                <section className={labStyles.stepBlock}>
                  <p className={styles.debugHint}>
                    Appearance, health and attack timing apply to every phase.
                  </p>
                  <div className={labStyles.groupBlock}>
                    <span className={labStyles.subLabel}>
                      Boss-exclusive colossal forms (12)
                    </span>
                    <div className={labStyles.cardGrid}>
                      {ALL_BOSS_COLOSSAL_SHAPES.map((shapeId) => {
                        const meta = BOSS_COLOSSAL_SHAPE_CATALOG[shapeId];
                        return (
                          <button
                            aria-pressed={blueprint.bodyShape === shapeId}
                            className={styles.debugPillBtn}
                            data-hint={meta.hint}
                            key={shapeId}
                            onClick={() => patch({ bodyShape: shapeId })}
                            type="button"
                          >
                            {meta.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <details className={labStyles.disclosure}>
                    <summary>
                      Or use any monster silhouette (24) · Current:{" "}
                      {shapeMeta.label}
                    </summary>
                    <div className={labStyles.cardGrid}>
                      {ALL_ENEMY_BODY_SHAPES.map((shapeId) => {
                        const meta = ENEMY_BODY_SHAPE_CATALOG[shapeId];
                        return (
                          <button
                            aria-pressed={blueprint.bodyShape === shapeId}
                            className={styles.debugPillBtn}
                            data-hint={meta.hint}
                            key={shapeId}
                            onClick={() =>
                              patch({ bodyShape: shapeId as BossBodyShape })
                            }
                            type="button"
                          >
                            {meta.label}
                          </button>
                        );
                      })}
                    </div>
                  </details>

                  <div className={labStyles.appearanceRow}>
                    <div className={labStyles.inlineControl}>
                      <span className={labStyles.subLabel}>Color</span>
                      {ACCENT_SWATCHES.map((hex) => (
                        <button
                          aria-label={`Color ${hex}`}
                          aria-pressed={blueprint.accentColor === hex}
                          className={labStyles.swatch}
                          key={hex}
                          onClick={() => patch({ accentColor: hex })}
                          style={{ background: hex }}
                          type="button"
                        />
                      ))}
                    </div>
                    <div className={labStyles.inlineControl}>
                      <span className={labStyles.subLabel}>Scale</span>
                      {BOSS_SIZE_PRESETS.map((sz) => (
                        <button
                          aria-pressed={
                            Math.abs(blueprint.scale - sz.scale) < 0.08
                          }
                          className={styles.debugPillBtn}
                          key={sz.label}
                          onClick={() => patch({ scale: sz.scale })}
                          type="button"
                        >
                          {sz.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className={labStyles.groupBlockSpaced}>
                    <span className={labStyles.subLabel}>
                      Boss encounter tiers (4)
                    </span>
                    <div className={labStyles.cardGrid}>
                      {ALL_BOSS_TIER_PROFILES.map((tierId) => {
                        const tier = BOSS_TIER_PROFILE_CATALOG[tierId];
                        const active =
                          blueprint.stats.maxHealth === tier.stats.maxHealth &&
                          blueprint.stats.attacksBeforeRecovery ===
                            tier.stats.attacksBeforeRecovery;
                        return (
                          <button
                            aria-pressed={active}
                            className={styles.debugPillBtn}
                            data-hint={tier.hint}
                            key={tierId}
                            onClick={() =>
                              patch({
                                scale: tier.scale,
                                stats: { ...tier.stats },
                              })
                            }
                            type="button"
                          >
                            {tier.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className={labStyles.groupBlock}>
                    <span className={labStyles.subLabel}>
                      Stats &amp; punish-window cadence
                    </span>
                    <div className={labStyles.statGrid}>
                      {BOSS_STAT_FIELDS.map((field) => (
                        <label className={styles.debugNumLabel} key={field.key}>
                          <span>{field.label}</span>
                          <input
                            max={field.max}
                            min={field.min}
                            onChange={(e) =>
                              patchStat(field.key, e.target.value)
                            }
                            step={field.step}
                            type="number"
                            value={blueprint.stats[field.key]}
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                </section>
              )}
              {panel === "Phases" && (
                <section className={labStyles.stepBlock}>
                  <div className={bossStyles.intro}>
                    <strong>
                      {safePhaseIdx === 0
                        ? "Start of fight"
                        : `Phase ${safePhaseIdx + 1}`}
                    </strong>
                    {safePhaseIdx > 0 && (
                      <button
                        className={styles.debugMiniBtn}
                        onClick={handleRemovePhase}
                        type="button"
                      >
                        <Trash2 size={12} />
                        Remove phase {safePhaseIdx + 1}
                      </button>
                    )}
                  </div>
                  <p className={bossStyles.explain}>
                    {safePhaseIdx === 0
                      ? openingText
                      : `Replaces Phase ${safePhaseIdx}’s movement and attacks. The entry effect happens once.`}
                  </p>
                  {safePhaseIdx > 0 && (
                    <div className={bossStyles.entry}>
                      {!rebirth && (
                        <label>
                          Start at{" "}
                          <b>
                            {activePhase.triggerHpPercent}% ·{" "}
                            {Math.floor(
                              (blueprint.stats.maxHealth *
                                activePhase.triggerHpPercent) /
                                100,
                            )}{" "}
                            HP
                          </b>
                          <input
                            aria-label="Start at HP percent"
                            max={bounds.max}
                            min={bounds.min}
                            onChange={(e) =>
                              patchActivePhase({
                                triggerHpPercent: e.target.valueAsNumber,
                              })
                            }
                            type="range"
                            value={activePhase.triggerHpPercent}
                          />
                        </label>
                      )}
                      <label>
                        One-time entry effect
                        <select
                          onChange={(e) => {
                            const choice = ALL_BOSS_PHASE_TRANSITIONS.find(
                              (t) => t === e.target.value,
                            );
                            if (choice)
                              patchActivePhase({
                                transition: choice,
                                triggerHpPercent: Math.min(
                                  bounds.max,
                                  Math.max(
                                    bounds.min,
                                    activePhase.triggerHpPercent,
                                  ),
                                ),
                              });
                          }}
                          value={activePhase.transition}
                        >
                          {ALL_BOSS_PHASE_TRANSITIONS.filter(
                            (t) => lastPhase || t !== "rebirth-bar",
                          ).map((t) => (
                            <option key={t} value={t}>
                              {BOSS_PHASE_TRANSITION_CATALOG[t].label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <p className={styles.debugHint}>
                        {rebirth
                          ? "At 4% HP, the boss refills to 60% for its final phase. Switch the entry effect to add another phase."
                          : BOSS_PHASE_TRANSITION_CATALOG[
                              activePhase.transition
                            ].hint}
                      </p>
                    </div>
                  )}
                  <div className={bossStyles.fields}>
                    <label>
                      Phase name
                      <input
                        onChange={(e) =>
                          patchActivePhase({ title: e.target.value })
                        }
                        type="text"
                        value={activePhase.title.replace(/^Phase \d+ · /, "")}
                      />
                    </label>
                    <label>
                      Movement
                      <select
                        onChange={(e) => {
                          const move = ALL_ENEMY_MOVEMENT_BEHAVIORS.find(
                            (m) => m === e.target.value,
                          );
                          if (move)
                            patchActivePhase({ movementBehavior: move });
                        }}
                        value={activePhase.movementBehavior}
                      >
                        {ALL_ENEMY_MOVEMENT_BEHAVIORS.map((m) => (
                          <option key={m} value={m}>
                            {ENEMY_MOVEMENT_CATALOG[m].label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Tempo · {activePhase.paceMultiplier.toFixed(2)}×
                      <input
                        max="1.5"
                        min="0.85"
                        onChange={(e) =>
                          patchActivePhase({
                            paceMultiplier: e.target.valueAsNumber,
                          })
                        }
                        step="0.01"
                        type="range"
                        value={activePhase.paceMultiplier}
                      />
                    </label>
                  </div>
                  <div className={bossStyles.intro}>
                    <strong>Attack order</strong>
                    <small>
                      Repeats in order · {blueprint.stats.recoveryWindowSeconds}
                      s opening every {blueprint.stats.attacksBeforeRecovery}{" "}
                      moves
                    </small>
                  </div>
                  <div className={labStyles.slotTabs}>
                    {activePhase.attackSlots.map((s, idx) => (
                      <button
                        aria-pressed={safeSlotIdx === idx}
                        className={styles.debugPillBtn}
                        key={["first", "second", "third"][idx]}
                        onClick={() => setSlotIdx(idx)}
                        type="button"
                      >
                        {idx + 1}. {s.label}
                      </button>
                    ))}
                    {activePhase.attackSlots.length < 3 ? (
                      <button
                        className={styles.debugMiniBtn}
                        onClick={handleAddAttackSlot}
                        type="button"
                      >
                        <Plus aria-hidden="true" size={12} /> Add move
                      </button>
                    ) : null}
                  </div>
                  <div className={labStyles.slotTabs}>
                    {safeSlotIdx > 0 && (
                      <button
                        className={styles.debugMiniBtn}
                        onClick={() => reorderMove(-1)}
                        type="button"
                      >
                        ← Earlier
                      </button>
                    )}
                    {safeSlotIdx < activePhase.attackSlots.length - 1 && (
                      <button
                        className={styles.debugMiniBtn}
                        onClick={() => reorderMove(1)}
                        type="button"
                      >
                        Later →
                      </button>
                    )}
                    {activePhase.attackSlots.length > 1 ? (
                      <button
                        className={styles.debugMiniBtn}
                        onClick={handleRemoveAttackSlot}
                        type="button"
                      >
                        <Trash2 aria-hidden="true" size={12} /> Remove move{" "}
                        {safeSlotIdx + 1}
                      </button>
                    ) : null}
                    <button
                      className={bossStyles.testMoveBtn}
                      onClick={() =>
                        setPreviewSlotTrigger({
                          nonce: Date.now(),
                          phaseIndex: safePhaseIdx,
                          slotIndex: safeSlotIdx,
                        })
                      }
                      title="Preview this move from its wind-up"
                      type="button"
                    >
                      <Zap aria-hidden="true" size={13} /> Test move{" "}
                      {safeSlotIdx + 1}
                    </button>
                  </div>

                  {activeSlot ? (
                    <>
                      <div className={labStyles.groupBlock}>
                        <label className={bossStyles.family}>
                          Move {safeSlotIdx + 1} · Attack type
                          <select
                            onChange={(event) => {
                              const fam = BOSS_ATTACK_FAMILIES.find(
                                (f) => f.id === event.target.value,
                              );
                              if (!fam) return;
                              if (fam.id === "boss-signature") {
                                updateActiveSlot(() =>
                                  createBossSignatureSlot(
                                    activeSlot.bossSignature ??
                                      "sweeping-lasers",
                                  ),
                                );
                              } else if (fam.id === "enemy-signature") {
                                updateActiveSlot(() =>
                                  createBossEnemySignatureSlot(
                                    activeSlot.enemySlot.signatureAttack ??
                                      "spiral-barrage",
                                  ),
                                );
                              } else {
                                const draft = {
                                  ...createDefaultSandboxDraft(),
                                  ...activeSlot.enemySlot.draft,
                                  abilityFamily: fam.id,
                                };
                                updateActiveSlot(() =>
                                  createBossDraftSlot(
                                    draft,
                                    getSandboxDraftSummary(draft).title,
                                  ),
                                );
                              }
                            }}
                            value={
                              BOSS_ATTACK_FAMILIES.find((fam) => {
                                let active = false;
                                if (fam.id === "boss-signature") {
                                  active = Boolean(activeSlot.bossSignature);
                                } else if (fam.id === "enemy-signature") {
                                  active =
                                    !activeSlot.bossSignature &&
                                    Boolean(
                                      activeSlot.enemySlot.signatureAttack,
                                    );
                                } else {
                                  active =
                                    !activeSlot.bossSignature &&
                                    !activeSlot.enemySlot.signatureAttack &&
                                    activeSlot.enemySlot.draft.abilityFamily ===
                                      fam.id;
                                }
                                return active;
                              })?.id ?? ""
                            }
                          >
                            {BOSS_ATTACK_FAMILIES.map((f) => (
                              <option key={f.id} value={f.id}>
                                {f.label} — {f.hint}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                      <div className={labStyles.attackDetailPanel}>
                        {activeSlot.bossSignature ? (
                          <>
                            {BOSS_SIGNATURE_GROUPS.map((grp) => (
                              <div
                                className={labStyles.groupBlock}
                                key={grp.id}
                              >
                                <span className={labStyles.subLabel}>
                                  {grp.label}
                                </span>
                                <div className={labStyles.cardGrid}>
                                  {grp.ids.map(
                                    (sigId: BossSignatureAttackId) => {
                                      const meta =
                                        BOSS_SIGNATURE_ATTACK_CATALOG[sigId];
                                      return (
                                        <button
                                          aria-pressed={
                                            activeSlot.bossSignature === sigId
                                          }
                                          className={styles.debugPillBtn}
                                          data-hint={meta.hint}
                                          key={sigId}
                                          onClick={() =>
                                            updateActiveSlot(() =>
                                              createBossSignatureSlot(sigId),
                                            )
                                          }
                                          type="button"
                                        >
                                          {meta.label}
                                        </button>
                                      );
                                    },
                                  )}
                                </div>
                              </div>
                            ))}
                            <div className={labStyles.selectedNote}>
                              <p>
                                <strong>
                                  {
                                    BOSS_SIGNATURE_ATTACK_CATALOG[
                                      activeSlot.bossSignature
                                    ].label
                                  }
                                  :
                                </strong>{" "}
                                {
                                  BOSS_SIGNATURE_ATTACK_CATALOG[
                                    activeSlot.bossSignature
                                  ].summary
                                }
                              </p>
                            </div>
                          </>
                        ) : activeSlot.enemySlot.signatureAttack ? (
                          <div className={labStyles.groupBlock}>
                            <span className={labStyles.subLabel}>
                              Enemy-only pattern
                            </span>
                            <div className={labStyles.cardGrid}>
                              {ALL_ENEMY_SIGNATURE_ATTACKS.map(
                                (sigId: EnemySignatureAttackId) => {
                                  const meta =
                                    ENEMY_SIGNATURE_ATTACK_CATALOG[sigId];
                                  return (
                                    <button
                                      aria-pressed={
                                        activeSlot.enemySlot.signatureAttack ===
                                        sigId
                                      }
                                      className={styles.debugPillBtn}
                                      data-hint={meta.hint}
                                      key={sigId}
                                      onClick={() =>
                                        updateActiveSlot(() =>
                                          createBossEnemySignatureSlot(sigId),
                                        )
                                      }
                                      type="button"
                                    >
                                      {meta.label}
                                    </button>
                                  );
                                },
                              )}
                            </div>
                          </div>
                        ) : (
                          <BossPowerLabDraftOptions
                            draft={activeSlot.enemySlot.draft}
                            onPatch={(patchDraft) => {
                              const nextDraft = {
                                ...activeSlot.enemySlot.draft,
                                ...patchDraft,
                              };
                              updateActiveSlot(() =>
                                createBossDraftSlot(
                                  nextDraft,
                                  getSandboxDraftSummary(nextDraft).title,
                                ),
                              );
                            }}
                          />
                        )}
                      </div>
                    </>
                  ) : null}

                  {savedPowers.length > 0 ? (
                    <details className={labStyles.disclosure}>
                      <summary>
                        <Sparkles
                          aria-hidden="true"
                          size={12}
                          style={{ verticalAlign: "-2px" }}
                        />{" "}
                        Import a saved Character Power · {savedPowers.length}
                      </summary>
                      <div className={styles.debugRowGroup}>
                        {savedPowers.map((entry) => (
                          <button
                            className={styles.debugPillBtn}
                            key={entry.id}
                            onClick={() => {
                              updateActiveSlot(() =>
                                createBossRecipeSlot(entry.recipe),
                              );
                              setStatusNote(
                                `Loaded “${entry.name}” into Phase ${safePhaseIdx + 1}`,
                              );
                            }}
                            type="button"
                          >
                            {entry.name}
                          </button>
                        ))}
                      </div>
                    </details>
                  ) : null}
                </section>
              )}
              {panel === "Rules & traits" && (
                <section className={labStyles.stepBlock}>
                  <p className={styles.debugHint}>
                    These rules apply to the entire fight. Select again to
                    remove one.
                  </p>
                  {BOSS_RULE_GROUPS.map((grp) => (
                    <div className={labStyles.groupBlock} key={grp.id}>
                      <span className={labStyles.subLabel}>{grp.label}</span>
                      <div className={labStyles.cardGrid}>
                        {grp.ids.map((traitId) => {
                          const meta = BOSS_EXCLUSIVE_TRAIT_CATALOG[traitId];
                          return (
                            <button
                              aria-pressed={blueprint.bossTraits.includes(
                                traitId,
                              )}
                              className={styles.debugPillBtn}
                              data-hint={meta.hint}
                              key={traitId}
                              onClick={() => toggleBossTrait(traitId)}
                              type="button"
                            >
                              {meta.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}

                  <div className={labStyles.groupBlockSpaced}>
                    <span className={labStyles.subLabel}>
                      Shared defensive &amp; arena traits
                    </span>
                    <div className={labStyles.cardGrid}>
                      {ALL_ENEMY_INTERACTION_TRAITS.map((traitId) => {
                        const meta = ENEMY_TRAIT_CATALOG[traitId];
                        return (
                          <button
                            aria-pressed={blueprint.interactionTraits.includes(
                              traitId,
                            )}
                            className={styles.debugPillBtn}
                            data-hint={meta.hint}
                            key={traitId}
                            onClick={() => toggleInteractionTrait(traitId)}
                            type="button"
                          >
                            {meta.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </section>
              )}
            </div>
          )}
        </div>

        {/* Right Live Boss Arena Preview */}
        <BossStudyCanvas
          blueprint={blueprint}
          onSelectPhase={selectPhase}
          phaseIndex={safePhaseIdx}
          previewSlotTrigger={previewSlotTrigger}
        />
      </div>

      {/* Sticky Footer */}
      <footer className={`${styles.debugFooter} ${labStyles.footerBar}`}>
        <div className={styles.debugSummaryRow}>
          <span
            className={styles.debugSummaryDot}
            style={{ background: blueprint.accentColor }}
          />
          <div className={styles.debugSummaryText}>
            <strong>{blueprint.name}</strong>
            <span>{footerTags.join(" · ")}</span>
          </div>
        </div>
        {statusNote ? (
          <div className={styles.debugStatusToast} role="status">
            {statusNote}
          </div>
        ) : null}
        <div className={labStyles.footerActions}>
          <button
            className={styles.debugMiniBtn}
            onClick={() => handleSave(false)}
            title={isPreset ? "Save as a new custom boss" : "Save changes"}
            type="button"
          >
            <Save aria-hidden="true" size={13} />
            {isPreset ? "Save as mine" : "Save"}
          </button>
          <fieldset className={styles.debugSlotGroup}>
            <legend>World boss</legend>
            <button
              className={styles.debugPrimaryBtn}
              disabled={previewOnly}
              onClick={handleSpawnBoss}
              type="button"
            >
              <strong>Summon</strong>
              <small>boss</small>
            </button>
          </fieldset>
          <span aria-hidden="true" className={labStyles.footerDivider} />
          <button
            className={styles.debugMiniBtn}
            disabled={previewOnly}
            onClick={() => handleWorldAction("attack")}
            title="Force spawned boss in the world to fire its next attack now"
            type="button"
          >
            <Zap aria-hidden="true" size={13} /> World attack
          </button>
          <button
            className={styles.debugMiniBtn}
            disabled={previewOnly}
            onClick={() => handleWorldAction("next-phase")}
            title="Advance spawned boss in the world to its next HP phase"
            type="button"
          >
            <FastForward aria-hidden="true" size={13} /> Advance world boss
          </button>
        </div>
      </footer>
    </dialog>
  );
}

function BossPowerLabDraftOptions({
  draft,
  onPatch,
}: {
  draft: SandboxDraft;
  onPatch: (next: Partial<SandboxDraft>) => void;
}) {
  if (draft.abilityFamily === "ranged") {
    return (
      <>
        <div className={labStyles.groupBlock}>
          <span className={labStyles.subLabel}>Projectile</span>
          <div className={labStyles.cardGrid}>
            {RANGED_WEAPON_ORDER.map((id) => (
              <button
                aria-pressed={draft.rangedWeapon === id}
                className={styles.debugPillBtn}
                data-hint={RANGED_WEAPON_CATALOG[id].hint}
                key={id}
                onClick={() => onPatch({ rangedWeapon: id })}
                type="button"
              >
                {RANGED_WEAPON_CATALOG[id].label}
              </button>
            ))}
          </div>
        </div>
        <div className={labStyles.groupBlock}>
          <span className={labStyles.subLabel}>Shot pattern</span>
          <div className={labStyles.cardGrid}>
            {BOSS_RANGED_KEYS.map((key) => (
              <button
                aria-pressed={draft.rangedKeys.includes(key)}
                className={styles.debugPillBtn}
                data-hint={RANGED_PRESET_LABELS[key].hint}
                key={key}
                onClick={() =>
                  onPatch({ rangedKeys: toggleDraftKey(draft.rangedKeys, key) })
                }
                type="button"
              >
                {RANGED_PRESET_LABELS[key].label}
              </button>
            ))}
          </div>
        </div>
      </>
    );
  }

  if (draft.abilityFamily === "melee") {
    return (
      <>
        <div className={labStyles.groupBlock}>
          <span className={labStyles.subLabel}>Weapon</span>
          <div className={labStyles.cardGrid}>
            {MELEE_WEAPON_ORDER.map((id) => (
              <button
                aria-pressed={draft.meleeWeapon === id}
                className={styles.debugPillBtn}
                data-hint={MELEE_WEAPON_CATALOG[id].hint}
                key={id}
                onClick={() => onPatch({ meleeWeapon: id })}
                type="button"
              >
                {MELEE_WEAPON_CATALOG[id].label}
              </button>
            ))}
          </div>
        </div>
        <div className={labStyles.groupBlock}>
          <span className={labStyles.subLabel}>Swing pattern</span>
          <div className={labStyles.cardGrid}>
            {BOSS_MELEE_KEYS.map((key) => (
              <button
                aria-pressed={draft.meleeKeys.includes(key)}
                className={styles.debugPillBtn}
                data-hint={MELEE_PRESET_LABELS[key].hint}
                key={key}
                onClick={() =>
                  onPatch({ meleeKeys: toggleDraftKey(draft.meleeKeys, key) })
                }
                type="button"
              >
                {MELEE_PRESET_LABELS[key].label}
              </button>
            ))}
          </div>
        </div>
      </>
    );
  }

  if (draft.abilityFamily === "beam") {
    const twin = draft.beamKeys.includes("multiCone");
    return (
      <div className={labStyles.groupBlock}>
        <span className={labStyles.subLabel}>Beam shape</span>
        <div className={labStyles.cardGrid}>
          <button
            aria-pressed={!twin}
            className={styles.debugPillBtn}
            data-hint="One straight piercing ray"
            onClick={() => onPatch({ beamKeys: [] })}
            type="button"
          >
            Single ray
          </button>
          <button
            aria-pressed={twin}
            className={styles.debugPillBtn}
            data-hint="Two rays in a V"
            onClick={() => onPatch({ beamKeys: ["multiCone"] })}
            type="button"
          >
            Twin rays
          </button>
        </div>
      </div>
    );
  }

  if (draft.abilityFamily === "burst-zone") {
    const zone = draft.burstZoneMode === "ground-zone";
    return (
      <div className={labStyles.groupBlock}>
        <span className={labStyles.subLabel}>Area effect</span>
        <div className={labStyles.cardGrid}>
          <button
            aria-pressed={!zone}
            className={styles.debugPillBtn}
            data-hint="Instant ground blast"
            onClick={() => onPatch({ burstZoneMode: "aoe-burst" })}
            type="button"
          >
            Blast
          </button>
          <button
            aria-pressed={zone && draft.groundZoneKind === "flame"}
            className={styles.debugPillBtn}
            data-hint="Leaves burning ground"
            onClick={() =>
              onPatch({ burstZoneMode: "ground-zone", groundZoneKind: "flame" })
            }
            type="button"
          >
            Fire patch
          </button>
          <button
            aria-pressed={zone && draft.groundZoneKind === "web"}
            className={styles.debugPillBtn}
            data-hint="Leaves a sticky web"
            onClick={() =>
              onPatch({ burstZoneMode: "ground-zone", groundZoneKind: "web" })
            }
            type="button"
          >
            Web patch
          </button>
        </div>
      </div>
    );
  }

  return (
    <p className={styles.debugHint}>
      {draft.abilityFamily === "defense"
        ? "Raises a temporary ward barrier on the boss."
        : "Unleashes a wide centered shockwave pulse around the boss."}
    </p>
  );
}
