/** @jsxRuntime automatic */
/** @jsxImportSource react */
"use client";

import type {
  PowerDeliveryKind,
  PowerRecipe,
  PowerSourceKind,
} from "@resync-game-framework/api";
import { useEffect, useMemo, useState } from "react";
import {
  createDefaultPowerRegistry,
  type PowerNodeRegistry,
} from "../../logic/powerLab/registry";
import type { EditorPanelProps } from "../../logic/powerLab/types";
import {
  applyPrerequisiteFix,
  checkNodeCompatibility,
  computeEffectiveStatBreakdown,
  createEmptyGearContext,
  type StatBreakdownGameplayContext,
  type ValidationGearContext,
  validateEffectivePowerRecipe,
} from "../../logic/powerLab/validation";
import { DiagnosticBanner } from "./DiagnosticBanner";
import { EffectTreeEditor } from "./EffectTreeEditor";
import {
  addEffectNode,
  applyScopedReset,
  DELIVERY_OPTIONS,
  EDITOR_NAV_GROUPS,
  type EditorNavItemId,
  type EditorResetScope,
  findEffectNode,
  findNavItemById,
  getDescriptorsForNavItem,
  getNavBreadcrumbs,
  inferNavItemFromRecipe,
  mapFeatureIdToNavItem,
  mergeDiagnostics,
  removeEffectNode,
  SOURCE_OPTIONS,
  searchEditorCatalog,
} from "./editorModel";
import styles from "./PowerEditor.module.scss";

export interface PowerRecipeEditorPanelProps extends EditorPanelProps {
  /** Optional status banner for live Equip / Cast results (errors never swallowed). */
  actionFeedback?: { kind: "error" | "ok"; message: string } | null;
  /** Controlled active navigation section ID. */
  activeNavItemId?: EditorNavItemId;
  /** Whether the redo callback can currently execute. */
  canRedo?: boolean;
  /** Whether the undo callback can currently execute. */
  canUndo?: boolean;
  /** Baseline recipe used for scoped reset actions. */
  defaultRecipe?: PowerRecipe;
  /** Optional deep-linked feature ID (e.g. from `FoundationsExplorer`). */
  focusFeatureId?: string | null;
  /** Name of the custom movement ability currently occupying the Space dodge slot. */
  equippedMovementName?: string;
  /** Active gear/companion/aura loadout context for C1 validation. */
  gear?: ValidationGearContext;
  /** Called when equipping a movement recipe to the dedicated Space dodge slot. */
  onEquipMovement?: () => void;
  /** Called when the user requests previewing a single effect subtree. */
  onPreviewSubtree?: (subtreeRecipe: PowerRecipe, rootNodeId: string) => void;
  /** Optional redo history callback. */
  onRedo?: () => void;
  /** Optional callback when the user switches navigation items. */
  onSelectNavItem?: (navItemId: EditorNavItemId) => void;
  /** Optional undo history callback. */
  onUndo?: () => void;
  /** Optional feature registry override (defaults to canonical registry). */
  registry?: PowerNodeRegistry;
  /** Names of abilities currently occupying live slots 0..3 (`LMB`, `RMB`, `Q`, `E`) for replacement clarity. */
  slotOccupancy?: Partial<Record<0 | 1 | 2 | 3, string>>;
  /** Optional character stat & gear context for C1 effective stat breakdown. */
  statContext?: StatBreakdownGameplayContext;
}

const SLOT_INDICES: readonly (0 | 1 | 2 | 3)[] = [0, 1, 2, 3];
const SLOT_LABELS: Record<0 | 1 | 2 | 3, string> = {
  0: "LMB",
  1: "RMB",
  2: "Q",
  3: "E",
};

/**
 * D1 Power Lab recipe inspector and nested effect tree editor.
 * Consumes `EditorPanelProps` and C1 centralized validation while providing
 * grouped Create / Modify / Test navigation, breadcrumbs, search deep links,
 * undo/redo callbacks, scoped resets, typed parameter controls, nested effect
 * tree editing, and inline non-hover-only diagnostics.
 * @param props - `EditorPanelProps` plus optional coordinator integration callbacks
 * @returns Accessible Power Lab editor panel
 */
export function PowerRecipeEditorPanel({
  actionFeedback = null,
  activeNavItemId,
  canRedo = false,
  canUndo = false,
  defaultRecipe,
  diagnostics,
  equippedMovementName,
  focusFeatureId = null,
  gear,
  onApplyAutoFix,
  onEquipMovement,
  onEquipSlot,
  onPreviewSubtree,
  onRecipeChange,
  onRedo,
  onSelectNavItem,
  onTestCastInRun,
  onUndo,
  recipe,
  registry: registryOverride,
  slotOccupancy,
  statContext,
}: PowerRecipeEditorPanelProps) {
  const registry = useMemo(
    () => registryOverride ?? createDefaultPowerRegistry(),
    [registryOverride],
  );
  const effectiveGear = useMemo(() => gear ?? createEmptyGearContext(), [gear]);

  const [internalNavItemId, setInternalNavItemId] = useState<EditorNavItemId>(
    () => inferNavItemFromRecipe(recipe),
  );
  const currentNavItemId = activeNavItemId ?? internalNavItemId;
  const [searchQuery, setSearchQuery] = useState("");
  const [focusedNodeId, setFocusedNodeId] = useState<string | null>(null);

  const selectNavItem = (id: EditorNavItemId) => {
    const item = findNavItemById(id);
    if (
      item?.group === "create" &&
      item.delivery &&
      item.delivery !== recipe.delivery
    ) {
      onRecipeChange({
        ...recipe,
        delivery: item.delivery,
        source: item.source ?? recipe.source,
      });
    }
    setInternalNavItemId(id);
    onSelectNavItem?.(id);
  };

  // Sync deep link from FoundationsExplorer when `focusFeatureId` changes
  useEffect(() => {
    if (!focusFeatureId) return;
    const targetNav = mapFeatureIdToNavItem(focusFeatureId);
    setInternalNavItemId(targetNav);
    onSelectNavItem?.(targetNav);
    const matchingNode = recipe.nodes.find(
      (node) => node.featureId === focusFeatureId,
    );
    if (matchingNode) {
      setFocusedNodeId(matchingNode.nodeId);
    }
  }, [focusFeatureId, onSelectNavItem, recipe.nodes]);

  const validationReport = useMemo(
    () =>
      validateEffectivePowerRecipe(recipe, effectiveGear, {
        entryPath: "ui",
        registry,
      }),
    [effectiveGear, recipe, registry],
  );

  const mergedDiagnostics = useMemo(
    () => mergeDiagnostics(validationReport.diagnostics, diagnostics),
    [diagnostics, validationReport.diagnostics],
  );

  const statBreakdown = useMemo(
    () =>
      statContext
        ? computeEffectiveStatBreakdown(recipe, statContext, registry)
        : null,
    [recipe, registry, statContext],
  );

  const activeNavItem = findNavItemById(currentNavItemId);
  const focusedNode = focusedNodeId
    ? findEffectNode(recipe.nodes, focusedNodeId)
    : undefined;
  const focusedLabel = focusedNode
    ? (registry.nodes.get(focusedNode.featureId)?.label ??
      focusedNode.featureId)
    : undefined;
  const breadcrumbs = getNavBreadcrumbs(currentNavItemId, focusedLabel);

  const searchHits = useMemo(
    () => searchEditorCatalog(registry, searchQuery, 16),
    [registry, searchQuery],
  );

  const sectionDescriptors = useMemo(
    () => getDescriptorsForNavItem(registry, currentNavItemId),
    [currentNavItemId, registry],
  );

  const handleAutoFix = (autoFixFeatureId: string) => {
    if (onApplyAutoFix) {
      onApplyAutoFix(autoFixFeatureId);
      return;
    }
    const fixed = applyPrerequisiteFix(
      recipe,
      autoFixFeatureId,
      effectiveGear,
      registry,
    );
    if (fixed !== recipe) {
      onRecipeChange(fixed);
    }
  };

  const handleScopedReset = (scope: EditorResetScope) => {
    onRecipeChange(applyScopedReset(recipe, scope, defaultRecipe));
  };

  const handleToggleCatalogFeature = (featureId: string) => {
    const existing = recipe.nodes.find((n) => n.featureId === featureId);
    if (existing) {
      // Deselection is ALWAYS permitted
      onRecipeChange(removeEffectNode(recipe, existing.nodeId));
      if (focusedNodeId === existing.nodeId) {
        setFocusedNodeId(null);
      }
      return;
    }
    const descriptor = registry.nodes.get(featureId);
    if (!descriptor) return;
    const result = addEffectNode(recipe, descriptor);
    onRecipeChange(result.recipe);
    if (result.addedNodeId) {
      setFocusedNodeId(result.addedNodeId);
    }
  };

  const handleSelectSearchHit = (hit: {
    featureId?: string;
    navItemId: EditorNavItemId;
  }) => {
    selectNavItem(hit.navItemId);
    setSearchQuery("");
    if (hit.featureId) {
      const existing = recipe.nodes.find((n) => n.featureId === hit.featureId);
      if (existing) {
        setFocusedNodeId(existing.nodeId);
        return;
      }
      const desc = registry.nodes.get(hit.featureId);
      if (desc) {
        const result = addEffectNode(recipe, desc);
        onRecipeChange(result.recipe);
        if (result.addedNodeId) {
          setFocusedNodeId(result.addedNodeId);
        }
      }
    }
  };

  return (
    <section
      aria-label="Power Recipe Editor"
      className={styles.panel}
      data-validation-status={validationReport.status}
    >
      <header className={styles.topBar}>
        <nav aria-label="Editor breadcrumbs" className={styles.breadcrumbs}>
          {breadcrumbs.map((crumb, idx) => (
            <span key={crumb.id}>
              {idx > 0 ? (
                <span className={styles.breadcrumbSep}> / </span>
              ) : null}
              {crumb.targetNavItemId ? (
                <button
                  className={styles.breadcrumbBtn}
                  onClick={() => {
                    if (crumb.targetNavItemId) {
                      selectNavItem(crumb.targetNavItemId);
                    }
                    setFocusedNodeId(null);
                  }}
                  type="button"
                >
                  {crumb.label}
                </button>
              ) : (
                <span>{crumb.label}</span>
              )}
            </span>
          ))}
        </nav>

        <div className={styles.topActions}>
          <button
            aria-label="Undo last recipe edit"
            className={styles.actionBtn}
            disabled={!onUndo || !canUndo}
            onClick={onUndo}
            type="button"
          >
            Undo
          </button>
          <button
            aria-label="Redo recipe edit"
            className={styles.actionBtn}
            disabled={!onRedo || !canRedo}
            onClick={onRedo}
            type="button"
          >
            Redo
          </button>
          <button
            className={`${styles.actionBtn} ${styles.primaryBtn}`}
            disabled={!validationReport.canEquip}
            onClick={onTestCastInRun}
            type="button"
          >
            Cast in run
          </button>
        </div>
      </header>

      <div className={styles.layout}>
        <aside aria-label="Power editor navigation" className={styles.rail}>
          <div className={styles.searchWrap}>
            <label className={styles.searchLabel} htmlFor="pe-catalog-search">
              Search effects & combos
            </label>
            <input
              aria-label="Search effects, synonyms, triggers, and combinations"
              className={styles.searchInput}
              id="pe-catalog-search"
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="e.g. wet shock, homing, launch…"
              type="search"
              value={searchQuery}
            />
          </div>

          {searchQuery.trim().length > 0 ? (
            <section
              aria-label="Search results"
              className={styles.searchResults}
            >
              {searchHits.length === 0 ? (
                <div className={styles.paramMeta}>
                  No matches for &ldquo;{searchQuery}&rdquo;.
                </div>
              ) : (
                searchHits.map((hit) => (
                  <button
                    className={styles.searchResultBtn}
                    data-search-hit={hit.id}
                    key={hit.id}
                    onClick={() => handleSelectSearchHit(hit)}
                    type="button"
                  >
                    <span className={styles.searchResultTitle}>
                      {hit.label}
                    </span>
                    <span className={styles.searchResultDesc}>
                      {hit.description}
                    </span>
                  </button>
                ))
              )}
            </section>
          ) : null}

          {EDITOR_NAV_GROUPS.map((group) => (
            <div className={styles.navGroup} key={group.id}>
              <h2 className={styles.navGroupTitle}>{group.label}</h2>
              <ul className={styles.navList}>
                {group.items.map((item) => {
                  const isActive = item.id === currentNavItemId;
                  return (
                    <li key={item.id}>
                      <button
                        aria-current={isActive ? "page" : undefined}
                        className={`${styles.navItemBtn} ${isActive ? styles.navItemActive : ""}`}
                        data-nav-item={item.id}
                        onClick={() => selectNavItem(item.id)}
                        type="button"
                      >
                        <span>{item.label}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </aside>

        <div className={styles.main}>
          {actionFeedback ? (
            <div
              className={`${styles.feedbackBanner} ${
                actionFeedback.kind === "ok"
                  ? styles.feedbackOk
                  : styles.feedbackErr
              }`}
              role={actionFeedback.kind === "error" ? "alert" : "status"}
            >
              {actionFeedback.message}
            </div>
          ) : null}

          <div className={styles.sectionCard}>
            <div className={styles.sectionHeader}>
              <div>
                <h2 className={styles.sectionTitle}>{activeNavItem.label}</h2>
                <span className={styles.sectionSub}>
                  {activeNavItem.description}
                </span>
              </div>
              <div className={styles.resetRow}>
                <button
                  className={styles.iconBtn}
                  onClick={() => handleScopedReset("delivery")}
                  type="button"
                >
                  Reset delivery
                </button>
                <button
                  className={styles.iconBtn}
                  onClick={() => handleScopedReset("costs")}
                  type="button"
                >
                  Reset costs
                </button>
                <button
                  className={styles.iconBtn}
                  onClick={() => handleScopedReset("nodes")}
                  type="button"
                >
                  Reset effects
                </button>
                <button
                  className={`${styles.iconBtn} ${styles.dangerBtn}`}
                  onClick={() => handleScopedReset("all")}
                  type="button"
                >
                  Reset all
                </button>
              </div>
            </div>

            <div className={styles.fieldGrid}>
              <div className={styles.field}>
                <label className={styles.fieldLabel} htmlFor="pe-recipe-name">
                  Recipe name
                </label>
                <input
                  className={styles.input}
                  id="pe-recipe-name"
                  onChange={(e) =>
                    onRecipeChange({ ...recipe, name: e.target.value })
                  }
                  type="text"
                  value={recipe.name}
                />
              </div>

              <div className={styles.field}>
                <label className={styles.fieldLabel} htmlFor="pe-recipe-source">
                  Source
                </label>
                <select
                  className={styles.select}
                  id="pe-recipe-source"
                  onChange={(e) =>
                    onRecipeChange({
                      ...recipe,
                      source: e.target.value as PowerSourceKind,
                    })
                  }
                  value={recipe.source}
                >
                  {SOURCE_OPTIONS.map((source) => (
                    <option key={source} value={source}>
                      {source}
                    </option>
                  ))}
                </select>
              </div>

              <div className={styles.field}>
                <label
                  className={styles.fieldLabel}
                  htmlFor="pe-recipe-delivery"
                >
                  Delivery
                </label>
                <select
                  className={styles.select}
                  id="pe-recipe-delivery"
                  onChange={(e) =>
                    onRecipeChange({
                      ...recipe,
                      delivery: e.target.value as PowerDeliveryKind,
                    })
                  }
                  value={recipe.delivery}
                >
                  {DELIVERY_OPTIONS.map((delivery) => (
                    <option key={delivery} value={delivery}>
                      {delivery}
                    </option>
                  ))}
                </select>
              </div>

              <div className={styles.field}>
                <label className={styles.fieldLabel} htmlFor="pe-recipe-mana">
                  Mana cost
                </label>
                <input
                  className={styles.input}
                  id="pe-recipe-mana"
                  max={200}
                  min={0}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (Number.isFinite(val)) {
                      onRecipeChange({
                        ...recipe,
                        costs: { ...recipe.costs, manaCost: Math.max(0, val) },
                      });
                    }
                  }}
                  step={1}
                  type="number"
                  value={recipe.costs.manaCost}
                />
              </div>

              <div className={styles.field}>
                <label className={styles.fieldLabel} htmlFor="pe-recipe-cd">
                  Cooldown (s)
                </label>
                <input
                  className={styles.input}
                  id="pe-recipe-cd"
                  max={60}
                  min={0}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (Number.isFinite(val)) {
                      onRecipeChange({
                        ...recipe,
                        costs: {
                          ...recipe.costs,
                          cooldownSeconds: Math.max(0, val),
                        },
                      });
                    }
                  }}
                  step={0.1}
                  type="number"
                  value={recipe.costs.cooldownSeconds}
                />
              </div>

              <div className={styles.field}>
                <label className={styles.fieldLabel} htmlFor="pe-recipe-range">
                  Range (u)
                </label>
                <input
                  className={styles.input}
                  id="pe-recipe-range"
                  max={24}
                  min={0.5}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (Number.isFinite(val)) {
                      onRecipeChange({
                        ...recipe,
                        geometry: {
                          ...recipe.geometry,
                          range: Math.max(0.5, val),
                        },
                        targeting: {
                          ...recipe.targeting,
                          maxRange: Math.max(0.5, val),
                        },
                      });
                    }
                  }}
                  step={0.25}
                  type="number"
                  value={recipe.geometry.range}
                />
              </div>

              <div className={styles.field}>
                <label className={styles.fieldLabel} htmlFor="pe-recipe-count">
                  Count
                </label>
                <input
                  className={styles.input}
                  id="pe-recipe-count"
                  max={16}
                  min={1}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (Number.isFinite(val)) {
                      onRecipeChange({
                        ...recipe,
                        geometry: {
                          ...recipe.geometry,
                          count: Math.max(1, Math.round(val)),
                        },
                      });
                    }
                  }}
                  step={1}
                  type="number"
                  value={recipe.geometry.count}
                />
              </div>
            </div>

            <div className={styles.statsRow}>
              <span className={styles.statChip}>
                Delivery: {recipe.delivery}
              </span>
              <span className={styles.statChip}>
                Shots:{" "}
                {statBreakdown?.effective.shotCount ?? recipe.geometry.count}
              </span>
              <span className={styles.statChip}>
                Range:{" "}
                {(
                  statBreakdown?.effective.effectiveRange ??
                  recipe.geometry.range
                ).toFixed(1)}
                u
              </span>
              <span className={styles.statChip}>
                Mana:{" "}
                {statBreakdown?.effective.manaCost ?? recipe.costs.manaCost}
              </span>
              <span className={styles.statChip}>
                Cooldown:{" "}
                {(
                  statBreakdown?.effective.cooldownSeconds ??
                  recipe.costs.cooldownSeconds
                ).toFixed(1)}
                s
              </span>
              {statBreakdown ? (
                <span className={styles.statChip}>
                  Effective DMG: {statBreakdown.effective.damage}
                </span>
              ) : null}
            </div>

            <DiagnosticBanner
              autoFixes={validationReport.autoFixes}
              diagnostics={mergedDiagnostics}
              emptyMessage="Compatible: all recipe nodes and gear work together."
              onApplyAutoFix={handleAutoFix}
            />
          </div>

          <EffectTreeEditor
            autoFixes={validationReport.autoFixes}
            diagnostics={mergedDiagnostics}
            focusedNodeId={focusedNodeId}
            onApplyAutoFix={handleAutoFix}
            onFocusNode={setFocusedNodeId}
            onPreviewSubtree={onPreviewSubtree}
            onRecipeChange={onRecipeChange}
            recipe={recipe}
            registry={registry}
          />

          <div className={styles.sectionCard}>
            <div className={styles.sectionHeader}>
              <div>
                <h3 className={styles.sectionTitle}>
                  Quick-add ({activeNavItem.label})
                </h3>
                <span className={styles.sectionSub}>
                  Inline compatibility shown on every option. Deselection is
                  always allowed.
                </span>
              </div>
            </div>

            <div className={styles.catalogGrid}>
              {sectionDescriptors.map((desc) => {
                const isSelected = recipe.nodes.some(
                  (n) => n.featureId === desc.id,
                );
                const check = checkNodeCompatibility(
                  recipe,
                  desc.id,
                  effectiveGear,
                  registry,
                );

                return (
                  <div
                    className={styles.catalogCard}
                    data-catalog-feature={desc.id}
                    data-compat-kind={check.kind}
                    key={desc.id}
                  >
                    <div className={styles.catalogCardTitle}>{desc.label}</div>
                    <div className={styles.catalogCardDesc}>
                      {desc.explanation}
                    </div>
                    <div className={styles.catalogCardDesc}>
                      <strong>{check.kind}:</strong> {check.reason}
                    </div>
                    <div className={styles.treeActions}>
                      <button
                        aria-pressed={isSelected}
                        className={`${styles.iconBtn} ${
                          isSelected ? styles.dangerBtn : ""
                        }`}
                        onClick={() => handleToggleCatalogFeature(desc.id)}
                        type="button"
                      >
                        {isSelected ? "Remove" : "+ Add"}
                      </button>
                      {!isSelected &&
                      check.kind === "requires" &&
                      check.autoFix?.safe ? (
                        <button
                          className={styles.iconBtn}
                          onClick={() =>
                            handleAutoFix(check.autoFix?.autoFixFeatureId ?? "")
                          }
                          type="button"
                        >
                          {check.autoFix.label}
                        </button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className={styles.sectionCard}>
            <div className={styles.sectionHeader}>
              <div>
                <h3 className={styles.sectionTitle}>
                  Active slots & live commit
                </h3>
                <span className={styles.sectionSub}>
                  Editing stays local until you explicitly equip a slot or cast
                  in run.
                </span>
              </div>
            </div>

            <div className={styles.slotGrid}>
              {recipe.delivery === "movement" && onEquipMovement
                ? (() => {
                    const movementCount = recipe.nodes.filter((n) =>
                      n.featureId.startsWith("movement:"),
                    ).length;
                    const tooManyMovements = movementCount > 1;
                    let movementNote = "Replaces default Dodge dash";
                    if (tooManyMovements) {
                      movementNote =
                        "Only one movement mechanic is allowed — remove extra movement nodes.";
                    } else if (equippedMovementName) {
                      movementNote = `Replaces: ${equippedMovementName}`;
                    }
                    return (
                      <div className={styles.slotCard} key="movement-space">
                        <div className={styles.slotCardTitle}>
                          Space (Dodge)
                        </div>
                        <div className={styles.slotCardNote}>
                          {movementNote}
                        </div>
                        <button
                          className={`${styles.actionBtn} ${styles.primaryBtn}`}
                          disabled={
                            !validationReport.canEquip || tooManyMovements
                          }
                          onClick={onEquipMovement}
                          type="button"
                        >
                          {equippedMovementName
                            ? "Replace Space"
                            : "Equip Space"}
                        </button>
                      </div>
                    );
                  })()
                : SLOT_INDICES.map((slotIndex) => {
                    const occupying = slotOccupancy?.[slotIndex];
                    return (
                      <div className={styles.slotCard} key={slotIndex}>
                        <div className={styles.slotCardTitle}>
                          {SLOT_LABELS[slotIndex]}
                        </div>
                        <div className={styles.slotCardNote}>
                          {occupying
                            ? `Replaces: ${occupying}`
                            : "Empty slot — ready to equip"}
                        </div>
                        <button
                          className={`${styles.actionBtn} ${styles.primaryBtn}`}
                          disabled={!validationReport.canEquip}
                          onClick={() => onEquipSlot(slotIndex)}
                          type="button"
                        >
                          {occupying
                            ? `Replace ${SLOT_LABELS[slotIndex]}`
                            : `Equip ${SLOT_LABELS[slotIndex]}`}
                        </button>
                      </div>
                    );
                  })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
