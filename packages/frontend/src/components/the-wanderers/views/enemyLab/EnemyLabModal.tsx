"use client";

import {
  Copy,
  Plus,
  RotateCcw,
  Save,
  Skull,
  Sparkles,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import type { MutableRefObject } from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ALL_ENEMY_BODY_SHAPES,
  ALL_ENEMY_INTERACTION_TRAITS,
  ALL_ENEMY_MOVEMENT_BEHAVIORS,
  ALL_ENEMY_SIGNATURE_ATTACKS,
  ALL_ENEMY_STAT_PROFILES,
  ALL_ENEMY_TEMPERAMENTS,
  cloneEnemyConstruct,
  computeEnemyThreatSummary,
  createEnemyPowerSlotFromDraft,
  createEnemyPowerSlotFromRecipe,
  createEnemySignatureSlot,
  deleteSavedEnemyConstruct,
  ENEMY_BODY_SHAPE_CATALOG,
  ENEMY_MOVEMENT_CATALOG,
  ENEMY_ROLE_LABELS,
  ENEMY_SIGNATURE_ATTACK_CATALOG,
  ENEMY_STARTER_PRESETS,
  ENEMY_STAT_PROFILE_CATALOG,
  ENEMY_TEMPERAMENT_PRESETS,
  ENEMY_TRAIT_CATALOG,
  type EnemyConstructBlueprint,
  type EnemyConstructStats,
  type EnemyInteractionTraitId,
  type EnemyMovementTuning,
  type EnemyRole,
  type EnemySignatureAttackId,
  loadSavedEnemyConstructs,
  resolveEnemyBodyShape,
  resolveMovementTuning,
  type SavedEnemyConstruct,
  saveEnemyConstruct,
} from "../../logic/enemyLab";
import {
  type GameplayState,
  spawnEnemyConstruct,
  triggerEnemyConstructAttack,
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
import labStyles from "./EnemyLab.module.scss";
import { EnemyStudyCanvas } from "./EnemyStudyCanvas";

const ACCENT_SWATCHES = [
  "#b45309",
  "#15803d",
  "#1d4ed8",
  "#7e22ce",
  "#0e7490",
  "#dc2626",
  "#be185d",
  "#334155",
] as const;

const SIZE_PRESETS: ReadonlyArray<{ label: string; scale: number }> = [
  { label: "Small (75%)", scale: 0.75 },
  { label: "Normal (100%)", scale: 1.0 },
  { label: "Large (125%)", scale: 1.25 },
  { label: "Giant (145%)", scale: 1.45 },
];

type AttackFamilyChoice = SandboxAbilityFamily | "enemy-signature";

const ATTACK_FAMILIES: ReadonlyArray<{
  hint: string;
  id: AttackFamilyChoice;
  label: string;
}> = [
  {
    hint: "Spiral, +/×, mortar, summon",
    id: "enemy-signature",
    label: "Enemy-only",
  },
  { hint: "Fires projectiles", id: "ranged", label: "Ranged" },
  { hint: "Close-range swing", id: "melee", label: "Melee" },
  { hint: "Telegraphed ray", id: "beam", label: "Beam" },
  { hint: "Blast or lingering zone", id: "burst-zone", label: "Area" },
  { hint: "Shields itself", id: "defense", label: "Ward" },
  { hint: "Pulse around itself", id: "aura-cast", label: "Pulse" },
];

/** Ranged modifiers the enemy runtime understands. */
const ENEMY_RANGED_KEYS: readonly RangedPresetKey[] = [
  "coneTriple",
  "ringBurst",
  "staggeredBurst",
  "homing",
  "boomerang",
  "pierceTwo",
];

/** Melee modifiers the enemy runtime understands. */
const ENEMY_MELEE_KEYS: readonly MeleePresetKey[] = [
  "wideCleave",
  "crossSlash",
  "ringWhirlwind",
  "heavyKnockback",
];

const STAT_FIELDS: ReadonlyArray<{
  key: keyof EnemyConstructStats;
  label: string;
  max: number;
  min: number;
  step: number;
}> = [
  { key: "maxHealth", label: "Health", max: 400, min: 10, step: 2 },
  { key: "attackDamage", label: "Damage", max: 60, min: 1, step: 1 },
  { key: "moveSpeed", label: "Speed", max: 6, min: 0.5, step: 0.1 },
  { key: "attackRange", label: "Attack range", max: 10, min: 1, step: 0.2 },
  {
    key: "telegraphSeconds",
    label: "Wind-up (s)",
    max: 2,
    min: 0.2,
    step: 0.05,
  },
  {
    key: "attackCooldownSeconds",
    label: "Cooldown (s)",
    max: 6,
    min: 0.5,
    step: 0.1,
  },
  { key: "aggroRadius", label: "Spot range", max: 18, min: 2, step: 0.5 },
  { key: "leashRadius", label: "Chase limit", max: 28, min: 3, step: 1 },
];

interface EnemyLabModalProps {
  gameplayRef: MutableRefObject<GameplayState>;
  onClose: () => void;
  onSyncNow: () => void;
  previewOnly?: boolean;
  stateRef: MutableRefObject<WandererState>;
  world: WorldMapData;
}

/**
 * Enemy Lab modal (`F3`). Pick an enemy from the roster rail, tune it in one
 * numbered editor (body, movement, interactions, attacks), watch it in the live
 * preview, then save or spawn it from the sticky footer.
 * @param props - Live simulation refs, world map, and close/sync callbacks
 * @returns Enemy Lab dialog
 */
export function EnemyLabModal({
  gameplayRef,
  onClose,
  onSyncNow,
  previewOnly = false,
  stateRef,
  world,
}: EnemyLabModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [sourceId, setSourceId] = useState<string>(ENEMY_STARTER_PRESETS[0].id);
  const [blueprint, setBlueprint] = useState<EnemyConstructBlueprint>(() =>
    cloneEnemyConstruct(ENEMY_STARTER_PRESETS[0]),
  );
  const [slotIdx, setSlotIdx] = useState(0);
  const [roster, setRoster] = useState<SavedEnemyConstruct[]>(() =>
    loadSavedEnemyConstructs(),
  );
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [powerLibrary] = useState(() => createPowerLibraryStore());
  const savedPowers = useMemo(() => powerLibrary.listRecipes(), [powerLibrary]);
  const threat = useMemo(
    () => computeEnemyThreatSummary(blueprint),
    [blueprint],
  );

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const isPreset = blueprint.id.startsWith("preset-");
  const slot = blueprint.powerSlots[slotIdx] ?? blueprint.powerSlots[0];
  const movement = ENEMY_MOVEMENT_CATALOG[blueprint.movementBehavior];

  /** Load an enemy (preset or saved) into the editor. */
  const loadEnemy = (bp: EnemyConstructBlueprint) => {
    setBlueprint(cloneEnemyConstruct(bp));
    setSourceId(bp.id);
    setSlotIdx(0);
    setStatusNote(null);
  };

  /** Shallow-patch the blueprint. */
  const patch = (next: Partial<EnemyConstructBlueprint>) => {
    setStatusNote(null);
    setBlueprint((prev) => ({ ...prev, ...next }));
  };

  /** Patch a single stat, clamping to its allowed range. */
  const patchStat = (key: keyof EnemyConstructStats, raw: string) => {
    const field = STAT_FIELDS.find((f) => f.key === key);
    const value = Number(raw);
    if (!field || Number.isNaN(value)) return;
    const clamped = Math.min(field.max, Math.max(field.min, value));
    setBlueprint((prev) => ({
      ...prev,
      stats: { ...prev.stats, [key]: clamped },
    }));
  };

  /** Toggle an interaction trait on or off. */
  const toggleTrait = (id: EnemyInteractionTraitId) => {
    setBlueprint((prev) => ({
      ...prev,
      interactionTraits: prev.interactionTraits.includes(id)
        ? prev.interactionTraits.filter((t) => t !== id)
        : [...prev.interactionTraits, id],
    }));
  };

  /** Patch the active attack slot's Power Lab draft (clears any enemy-only signature override). */
  const patchDraft = (next: Partial<SandboxDraft>) => {
    setBlueprint((prev) => ({
      ...prev,
      powerSlots: prev.powerSlots.map((s, i) => {
        if (i !== slotIdx) return s;
        const draft = { ...s.draft, ...next };
        return { draft, label: getSandboxDraftSummary(draft).title };
      }),
    }));
  };

  /** Set the active attack slot to an enemy-only signature attack. */
  const selectSignatureAttack = (sigId: EnemySignatureAttackId) => {
    setBlueprint((prev) => ({
      ...prev,
      powerSlots: prev.powerSlots.map((s, i) =>
        i === slotIdx ? createEnemySignatureSlot(sigId) : s,
      ),
    }));
  };

  const addSecondAttack = () => {
    setBlueprint((prev) => ({
      ...prev,
      powerSlots: [
        ...prev.powerSlots.slice(0, 1),
        createEnemyPowerSlotFromDraft(
          {
            ...createDefaultSandboxDraft(),
            abilityFamily: "ranged",
            rangedKeys: ["ringBurst"],
          },
          "Radial volley",
        ),
      ],
    }));
    setSlotIdx(1);
  };

  const removeSecondAttack = () => {
    setBlueprint((prev) => ({
      ...prev,
      powerSlots: prev.powerSlots.slice(0, 1),
    }));
    setSlotIdx(0);
  };

  const handleSave = (asCopy = false) => {
    const id = isPreset || asCopy ? `custom-${Date.now()}` : blueprint.id;
    const name = asCopy ? `${blueprint.name} copy` : blueprint.name;
    const toSave = { ...blueprint, id, name };
    setBlueprint(toSave);
    setSourceId(id);
    setRoster(saveEnemyConstruct(toSave));
    setStatusNote(`Saved “${name}”`);
  };

  const handleReset = () => {
    const source =
      ENEMY_STARTER_PRESETS.find((p) => p.id === sourceId) ??
      roster.find((r) => r.blueprint.id === sourceId)?.blueprint;
    if (source) loadEnemy(source);
  };

  const handleSpawn = (count: 1 | 3) => {
    if (previewOnly) return;
    const { facing, position } = stateRef.current;
    const offsets =
      count === 1
        ? [{ x: facing * 3.8, y: 0 }]
        : [
            { x: facing * 3.8, y: -1.4 },
            { x: facing * 4.4, y: 0 },
            { x: facing * 3.8, y: 1.4 },
          ];
    let next = gameplayRef.current;
    for (const off of offsets) {
      const point = resolveWorldPosition(
        { x: position.x + off.x, y: position.y + off.y },
        world,
      );
      next = spawnEnemyConstruct(next, blueprint, point, 0);
    }
    gameplayRef.current = next;
    onSyncNow();
    setStatusNote(`Spawned ${count}× ${blueprint.name}`);
  };

  const handleClearSpawned = () => {
    if (previewOnly) return;
    const before = gameplayRef.current.enemies.length;
    const kept = gameplayRef.current.enemies.filter((e) => !e.construct);
    gameplayRef.current = { ...gameplayRef.current, enemies: kept };
    onSyncNow();
    setStatusNote(`Cleared ${before - kept.length} spawned enemies`);
  };

  const handleAttackNow = () => {
    if (previewOnly) return;
    const res = triggerEnemyConstructAttack(
      gameplayRef.current,
      stateRef.current.position,
      (pt) => resolveWorldPosition(pt, world),
    );
    if (res.triggeredCount <= 0) {
      setStatusNote("Spawn an enemy first, then click Attack now.");
      return;
    }
    gameplayRef.current = res.gameplay;
    onSyncNow();
    setStatusNote(
      `Triggered attack on ${res.triggeredCount} spawned ${res.triggeredCount === 1 ? "enemy" : "enemies"}`,
    );
  };

  const importPower = (recipeIdx: number) => {
    const entry = savedPowers[recipeIdx];
    if (!entry) return;
    const imported = createEnemyPowerSlotFromRecipe(entry.recipe);
    setBlueprint((prev) => ({
      ...prev,
      powerSlots: prev.powerSlots.map((s, i) => (i === slotIdx ? imported : s)),
    }));
    setStatusNote(`Attack ${slotIdx + 1} now uses “${entry.name}”`);
  };

  const footerTags = [
    ENEMY_ROLE_LABELS[blueprint.role],
    movement.label,
    ...blueprint.interactionTraits.map((t) => ENEMY_TRAIT_CATALOG[t].label),
    `Threat: ${threat.tierLabel}`,
  ];

  return (
    <dialog
      aria-label="Enemy Lab"
      className={styles.debugDrawer}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      ref={dialogRef}
    >
      <header className={styles.debugHeader}>
        <div className={styles.debugTitleRow}>
          <Skull aria-hidden="true" size={18} />
          <div>
            <strong>
              Enemy Lab{previewOnly ? " · Online preview only" : ""}
            </strong>
            <small>
              Pick an enemy, tune how it moves and fights, then spawn it.
            </small>
          </div>
        </div>
        <div className={styles.debugQuickActions}>
          <button
            className={styles.debugMiniBtn}
            disabled={previewOnly}
            onClick={handleClearSpawned}
            title="Remove every Enemy Lab enemy from the world"
            type="button"
          >
            <Trash2 aria-hidden="true" size={13} /> Clear spawned
          </button>
          <button
            aria-label="Close Enemy Lab"
            className={styles.debugCloseBtn}
            onClick={onClose}
            type="button"
          >
            <X aria-hidden="true" size={16} />
          </button>
        </div>
      </header>

      <div className={styles.workbench} data-rail={true}>
        {/* Roster rail */}
        <nav
          aria-label="Enemies"
          className={`${styles.branchNav} ${labStyles.rosterRail}`}
        >
          <strong>Starter enemies</strong>
          {ENEMY_STARTER_PRESETS.map((preset) => (
            <button
              aria-pressed={sourceId === preset.id}
              key={preset.id}
              onClick={() => loadEnemy(preset)}
              type="button"
            >
              <span
                className={labStyles.rosterDot}
                style={{ background: preset.accentColor }}
              />
              <span>
                {preset.name}
                <small>
                  {ENEMY_MOVEMENT_CATALOG[preset.movementBehavior].label}
                </small>
              </span>
            </button>
          ))}

          <div className={labStyles.rosterDivider}>
            <strong>Your enemies</strong>
            {roster.length === 0 ? (
              <p className={labStyles.rosterEmpty}>
                Saved enemies show up here.
              </p>
            ) : (
              roster.map((entry) => (
                <div className={labStyles.rosterRow} key={entry.blueprint.id}>
                  <button
                    aria-pressed={sourceId === entry.blueprint.id}
                    onClick={() => loadEnemy(entry.blueprint)}
                    type="button"
                  >
                    <span
                      className={labStyles.rosterDot}
                      style={{ background: entry.blueprint.accentColor }}
                    />
                    <span>
                      {entry.blueprint.name}
                      <small>
                        {
                          ENEMY_MOVEMENT_CATALOG[
                            entry.blueprint.movementBehavior
                          ].label
                        }
                      </small>
                    </span>
                  </button>
                  <button
                    aria-label={`Delete ${entry.blueprint.name}`}
                    className={labStyles.rosterDelete}
                    onClick={() =>
                      setRoster(deleteSavedEnemyConstruct(entry.blueprint.id))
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

        {/* Editor */}
        <div className={`${styles.debugBody} ${labStyles.editorBody}`}>
          <div className={labStyles.editorHeader}>
            <div className={labStyles.titleMeta}>
              <input
                aria-label="Enemy name"
                className={labStyles.nameInput}
                onChange={(e) => patch({ name: e.target.value })}
                type="text"
                value={blueprint.name}
              />
              <p className={styles.debugHint}>{blueprint.tagline}</p>
            </div>
            <div className={styles.branchHeaderActions}>
              <button
                className={styles.debugMiniBtn}
                onClick={handleReset}
                title="Discard changes"
                type="button"
              >
                <RotateCcw aria-hidden="true" size={12} /> Reset
              </button>
              <button
                className={styles.debugMiniBtn}
                onClick={() => handleSave(true)}
                title="Save as a new enemy"
                type="button"
              >
                <Copy aria-hidden="true" size={12} /> Duplicate
              </button>
            </div>
          </div>

          <div className={labStyles.stepsStack}>
            {/* 1 — Look & stats */}
            <section className={labStyles.stepBlock}>
              <div className={labStyles.stepHeader}>
                <strong className={labStyles.stepTitle}>
                  <span className={labStyles.stepBadge}>1</span>
                  Look &amp; stats
                </strong>
                <p className={styles.debugHint}>
                  Pick a silhouette, tint and size, then start from a stat
                  profile or tweak each number.
                </p>
              </div>
              <div className={labStyles.groupBlock}>
                <span className={labStyles.subLabel}>Body shape (24)</span>
                <div className={labStyles.cardGrid}>
                  {ALL_ENEMY_BODY_SHAPES.map((shapeId) => {
                    const meta = ENEMY_BODY_SHAPE_CATALOG[shapeId];
                    const activeShape = resolveEnemyBodyShape(blueprint);
                    return (
                      <button
                        aria-pressed={activeShape === shapeId}
                        className={styles.debugPillBtn}
                        data-hint={meta.hint}
                        key={shapeId}
                        onClick={() =>
                          patch({
                            baseKind: meta.defaultBaseKind,
                            bodyShape: shapeId,
                          })
                        }
                        type="button"
                      >
                        {meta.label}
                      </button>
                    );
                  })}
                </div>
              </div>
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
                  <span className={labStyles.subLabel}>Size</span>
                  {SIZE_PRESETS.map((sz) => (
                    <button
                      aria-pressed={Math.abs(blueprint.scale - sz.scale) < 0.08}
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
                  Quick stat profiles (10)
                </span>
                <div className={labStyles.cardGrid}>
                  {ALL_ENEMY_STAT_PROFILES.map((profileId) => {
                    const prof = ENEMY_STAT_PROFILE_CATALOG[profileId];
                    const active =
                      blueprint.stats.maxHealth === prof.stats.maxHealth &&
                      blueprint.stats.attackDamage ===
                        prof.stats.attackDamage &&
                      blueprint.stats.moveSpeed === prof.stats.moveSpeed;
                    return (
                      <button
                        aria-pressed={active}
                        className={styles.debugPillBtn}
                        data-hint={prof.hint}
                        key={profileId}
                        onClick={() =>
                          patch({
                            scale: prof.scale,
                            stats: { ...prof.stats },
                          })
                        }
                        type="button"
                      >
                        {prof.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className={labStyles.groupBlock}>
                <span className={labStyles.subLabel}>Tune numbers</span>
                <div className={labStyles.tuningGrid}>
                  {STAT_FIELDS.map((field) => (
                    <label className={labStyles.tuningField} key={field.key}>
                      <span>{field.label}</span>
                      <input
                        max={field.max}
                        min={field.min}
                        onChange={(e) => patchStat(field.key, e.target.value)}
                        step={field.step}
                        type="number"
                        value={blueprint.stats[field.key]}
                      />
                    </label>
                  ))}
                </div>
              </div>
              <details className={labStyles.disclosure}>
                <summary>Role · {ENEMY_ROLE_LABELS[blueprint.role]}</summary>
                <div className={styles.debugRowGroup}>
                  {(Object.keys(ENEMY_ROLE_LABELS) as EnemyRole[]).map(
                    (role) => (
                      <button
                        aria-pressed={blueprint.role === role}
                        className={styles.debugPillBtn}
                        key={role}
                        onClick={() => patch({ role })}
                        type="button"
                      >
                        {ENEMY_ROLE_LABELS[role]}
                      </button>
                    ),
                  )}
                </div>
              </details>
            </section>

            {/* 2 — Movement */}
            <section className={labStyles.stepBlock}>
              <div className={labStyles.stepHeader}>
                <strong className={labStyles.stepTitle}>
                  <span className={labStyles.stepBadge}>2</span>
                  How it moves
                </strong>
              </div>
              <div className={labStyles.cardGrid}>
                {ALL_ENEMY_MOVEMENT_BEHAVIORS.map((id) => {
                  const meta = ENEMY_MOVEMENT_CATALOG[id];
                  return (
                    <button
                      aria-pressed={blueprint.movementBehavior === id}
                      className={styles.debugPillBtn}
                      data-hint={meta.hint}
                      key={id}
                      onClick={() => patch({ movementBehavior: id })}
                      type="button"
                    >
                      {meta.label}
                    </button>
                  );
                })}
              </div>
              <div className={labStyles.selectedNote}>
                <p>
                  <strong>{movement.label}:</strong> {movement.summary}
                </p>
              </div>

              {(() => {
                const tuning = resolveMovementTuning(blueprint);
                const patchTuning = (next: Partial<EnemyMovementTuning>) =>
                  patch({
                    movementTuning: {
                      ...(blueprint.movementTuning ?? {}),
                      ...next,
                    },
                  });
                const hasSpecialMove =
                  blueprint.movementBehavior === "burrow" ||
                  blueprint.movementBehavior === "lunge-dash" ||
                  blueprint.movementBehavior === "leap-slam" ||
                  blueprint.movementBehavior === "teleport-ambush";
                return (
                  <div className={labStyles.attackDetailPanel}>
                    <div className={labStyles.groupBlock}>
                      <span className={labStyles.subLabel}>
                        Temperament &amp; pacing
                      </span>
                      <div className={labStyles.cardGrid}>
                        {ALL_ENEMY_TEMPERAMENTS.map((tempId) => {
                          const preset = ENEMY_TEMPERAMENT_PRESETS[tempId];
                          const active =
                            Math.abs(
                              tuning.chaseSpeedMult -
                                (preset.tuning.chaseSpeedMult ?? 1),
                            ) < 0.05 &&
                            tuning.moveWhileTelegraphing ===
                              Boolean(preset.tuning.moveWhileTelegraphing);
                          return (
                            <button
                              aria-pressed={active}
                              className={styles.debugPillBtn}
                              data-hint={preset.hint}
                              key={tempId}
                              onClick={() => patchTuning(preset.tuning)}
                              type="button"
                            >
                              {preset.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <div className={labStyles.tuningGrid}>
                      <label className={labStyles.tuningField}>
                        <span>
                          Chase speed ({tuning.chaseSpeedMult.toFixed(2)}×)
                        </span>
                        <input
                          max={1.8}
                          min={0.5}
                          onChange={(e) =>
                            patchTuning({
                              chaseSpeedMult: Number(e.target.value),
                            })
                          }
                          step={0.05}
                          type="range"
                          value={tuning.chaseSpeedMult}
                        />
                      </label>
                      <label className={labStyles.tuningField}>
                        <span>Keep distance (opt)</span>
                        <input
                          max={8}
                          min={0.6}
                          onChange={(e) =>
                            patchTuning({
                              preferredRange:
                                e.target.value === ""
                                  ? undefined
                                  : Number(e.target.value),
                            })
                          }
                          placeholder="auto"
                          step={0.2}
                          type="number"
                          value={tuning.preferredRange ?? ""}
                        />
                      </label>
                      <label className={labStyles.tuningField}>
                        <span>Punish pause (s)</span>
                        <input
                          max={1.5}
                          min={0.15}
                          onChange={(e) =>
                            patchTuning({
                              recoverySeconds: Number(e.target.value),
                            })
                          }
                          step={0.05}
                          type="number"
                          value={tuning.recoverySeconds}
                        />
                      </label>
                      <label className={labStyles.tuningField}>
                        <span>
                          Idle patrol (
                          {tuning.patrolSpeedMult === 0
                            ? "Guard"
                            : `${tuning.patrolSpeedMult.toFixed(2)}×`}
                          )
                        </span>
                        <input
                          max={1.2}
                          min={0}
                          onChange={(e) =>
                            patchTuning({
                              patrolSpeedMult: Number(e.target.value),
                            })
                          }
                          step={0.05}
                          type="range"
                          value={tuning.patrolSpeedMult}
                        />
                      </label>
                      <label className={labStyles.tuningField}>
                        <span>Give up after (s)</span>
                        <input
                          max={15}
                          min={0}
                          onChange={(e) =>
                            patchTuning({
                              pursuitMemorySeconds: Number(e.target.value),
                            })
                          }
                          step={0.5}
                          type="number"
                          value={tuning.pursuitMemorySeconds}
                        />
                      </label>
                      <label className={labStyles.tuningField}>
                        <span>Let-go range (opt)</span>
                        <input
                          max={28}
                          min={2}
                          onChange={(e) =>
                            patchTuning({
                              disengageRadius:
                                e.target.value === ""
                                  ? undefined
                                  : Number(e.target.value),
                            })
                          }
                          placeholder={`${(blueprint.stats.aggroRadius * 1.35).toFixed(1)} auto`}
                          step={0.5}
                          type="number"
                          value={tuning.disengageRadius ?? ""}
                        />
                      </label>
                      {hasSpecialMove ? (
                        <label className={labStyles.tuningField}>
                          <span>Move CD (s)</span>
                          <input
                            max={8}
                            min={1}
                            onChange={(e) =>
                              patchTuning({
                                abilityCooldownSeconds: Number(e.target.value),
                              })
                            }
                            step={0.2}
                            type="number"
                            value={tuning.abilityCooldownSeconds}
                          />
                        </label>
                      ) : null}
                      {blueprint.movementBehavior === "lunge-dash" ? (
                        <label className={labStyles.tuningField}>
                          <span>Dash distance</span>
                          <input
                            max={7.5}
                            min={2}
                            onChange={(e) =>
                              patchTuning({
                                dashDistance: Number(e.target.value),
                              })
                            }
                            step={0.25}
                            type="number"
                            value={tuning.dashDistance}
                          />
                        </label>
                      ) : null}
                    </div>
                    <div className={labStyles.toggleRow}>
                      <button
                        aria-pressed={tuning.moveWhileTelegraphing}
                        className={styles.debugPillBtn}
                        data-hint="Keeps closing in during attack wind-up instead of freezing"
                        onClick={() =>
                          patchTuning({
                            moveWhileTelegraphing:
                              !tuning.moveWhileTelegraphing,
                          })
                        }
                        type="button"
                      >
                        Move during wind-up
                      </button>
                      <button
                        aria-pressed={tuning.returnHomeOnDisengage}
                        className={styles.debugPillBtn}
                        data-hint="Walks back to its spawn point after dropping aggro"
                        onClick={() =>
                          patchTuning({
                            returnHomeOnDisengage:
                              !tuning.returnHomeOnDisengage,
                          })
                        }
                        type="button"
                      >
                        Return home on give-up
                      </button>
                    </div>
                  </div>
                );
              })()}
            </section>

            {/* 3 — Interactions */}
            <section className={labStyles.stepBlock}>
              <div className={labStyles.stepHeader}>
                <strong className={labStyles.stepTitle}>
                  <span className={labStyles.stepBadge}>3</span>
                  Special traits · {blueprint.interactionTraits.length}
                </strong>
                <p className={styles.debugHint}>
                  Pick any number. Each one changes how the player has to fight
                  it.
                </p>
              </div>
              <div className={labStyles.cardGrid}>
                {ALL_ENEMY_INTERACTION_TRAITS.map((id) => {
                  const meta = ENEMY_TRAIT_CATALOG[id];
                  return (
                    <button
                      aria-pressed={blueprint.interactionTraits.includes(id)}
                      className={styles.debugPillBtn}
                      data-hint={meta.hint}
                      key={id}
                      onClick={() => toggleTrait(id)}
                      type="button"
                    >
                      {meta.label}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* 4 — Attacks */}
            <section className={labStyles.stepBlock}>
              <div className={labStyles.stepHeader}>
                <strong className={labStyles.stepTitle}>
                  <span className={labStyles.stepBadge}>4</span>
                  Attacks
                </strong>
                <p className={styles.debugHint}>
                  Built from the same parts as Character Powers. With two
                  attacks, the enemy alternates between them.
                </p>
              </div>
              <div className={labStyles.slotTabs}>
                {blueprint.powerSlots.map((s, i) => (
                  <button
                    aria-pressed={slotIdx === i}
                    className={styles.debugPillBtn}
                    key={i === 0 ? "primary" : "secondary"}
                    onClick={() => setSlotIdx(i)}
                    type="button"
                  >
                    {i + 1}. {s.label}
                  </button>
                ))}
                {blueprint.powerSlots.length < 2 ? (
                  <button
                    className={styles.debugMiniBtn}
                    onClick={addSecondAttack}
                    type="button"
                  >
                    <Plus aria-hidden="true" size={12} /> Second attack
                  </button>
                ) : (
                  <button
                    className={styles.debugMiniBtn}
                    onClick={removeSecondAttack}
                    type="button"
                  >
                    <Trash2 aria-hidden="true" size={12} /> Remove attack 2
                  </button>
                )}
              </div>

              {slot ? (
                <>
                  <div className={labStyles.groupBlock}>
                    <span className={labStyles.subLabel}>Attack family</span>
                    <div className={labStyles.cardGrid}>
                      {ATTACK_FAMILIES.map((fam) => {
                        const active =
                          fam.id === "enemy-signature"
                            ? Boolean(slot.signatureAttack)
                            : !slot.signatureAttack &&
                              slot.draft.abilityFamily === fam.id;
                        return (
                          <button
                            aria-pressed={active}
                            className={styles.debugPillBtn}
                            data-hint={fam.hint}
                            key={fam.id}
                            onClick={() => {
                              if (fam.id === "enemy-signature") {
                                selectSignatureAttack(
                                  slot.signatureAttack ?? "spiral-barrage",
                                );
                              } else {
                                patchDraft({ abilityFamily: fam.id });
                              }
                            }}
                            type="button"
                          >
                            {fam.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div className={labStyles.attackDetailPanel}>
                    {slot.signatureAttack ? (
                      <>
                        <div className={labStyles.groupBlock}>
                          <span className={labStyles.subLabel}>
                            Enemy-only pattern
                          </span>
                          <div className={labStyles.cardGrid}>
                            {ALL_ENEMY_SIGNATURE_ATTACKS.map((sigId) => {
                              const meta =
                                ENEMY_SIGNATURE_ATTACK_CATALOG[sigId];
                              return (
                                <button
                                  aria-pressed={slot.signatureAttack === sigId}
                                  className={styles.debugPillBtn}
                                  data-hint={meta.hint}
                                  key={sigId}
                                  onClick={() => selectSignatureAttack(sigId)}
                                  type="button"
                                >
                                  {meta.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                        <div className={labStyles.selectedNote}>
                          <p>
                            <strong>
                              {
                                ENEMY_SIGNATURE_ATTACK_CATALOG[
                                  slot.signatureAttack
                                ].label
                              }
                              :
                            </strong>{" "}
                            {
                              ENEMY_SIGNATURE_ATTACK_CATALOG[
                                slot.signatureAttack
                              ].summary
                            }
                          </p>
                        </div>
                      </>
                    ) : (
                      <AttackOptions draft={slot.draft} onPatch={patchDraft} />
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
                    Use a saved Character Power · {savedPowers.length}
                  </summary>
                  <div className={styles.debugRowGroup}>
                    {savedPowers.map((entry, i) => (
                      <button
                        className={styles.debugPillBtn}
                        key={entry.id}
                        onClick={() => importPower(i)}
                        type="button"
                      >
                        {entry.name}
                      </button>
                    ))}
                  </div>
                </details>
              ) : null}
            </section>
          </div>
        </div>

        <EnemyStudyCanvas blueprint={blueprint} />
      </div>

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
            title={isPreset ? "Save as a new enemy" : "Save changes"}
            type="button"
          >
            <Save aria-hidden="true" size={13} />
            {isPreset ? "Save as mine" : "Save"}
          </button>
          <fieldset className={styles.debugSlotGroup}>
            <legend>Spawn in world</legend>
            <button
              className={styles.debugPrimaryBtn}
              disabled={previewOnly}
              onClick={() => handleSpawn(1)}
              type="button"
            >
              <strong>×1</strong>
              <small>single</small>
            </button>
            <button
              className={styles.debugPrimaryBtn}
              disabled={previewOnly}
              onClick={() => handleSpawn(3)}
              type="button"
            >
              <strong>×3</strong>
              <small>pack</small>
            </button>
          </fieldset>
          <span aria-hidden="true" className={labStyles.footerDivider} />
          <button
            className={styles.debugMiniBtn}
            disabled={previewOnly}
            onClick={handleAttackNow}
            title="Force every spawned enemy to fire its current attack pattern now"
            type="button"
          >
            <Zap aria-hidden="true" size={13} /> Attack now
          </button>
        </div>
      </footer>
    </dialog>
  );
}

/**
 * Family-specific attack options (weapon + modifiers) for one attack slot.
 * @param props - Current draft and patch callback
 * @returns Option card grids for the selected attack family
 */
function AttackOptions({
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
            {ENEMY_RANGED_KEYS.map((key) => (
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
            {ENEMY_MELEE_KEYS.map((key) => (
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
            data-hint="One straight ray"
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
            data-hint="One-off blast at your feet"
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
        ? "Instead of attacking, it gains a shield that absorbs your next hits."
        : "Pulses damage in a ring around itself."}
    </p>
  );
}
