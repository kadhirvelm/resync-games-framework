/** @jsxRuntime automatic */
/** @jsxImportSource react */
"use client";

import {
  POWER_MAX_NODE_DEPTH,
  type PowerEffectNode,
  type PowerEffectTiming,
  type PowerParamScalar,
  type PowerRecipe,
} from "@resync-game-framework/api";
import { type KeyboardEvent, useMemo, useState } from "react";
import type { PowerNodeRegistry } from "../../logic/powerLab/registry";
import type {
  CompatibilityDiagnostic,
  PowerNodeDescriptor,
  PowerParameterSpec,
} from "../../logic/powerLab/types";
import type { PrerequisiteFixOption } from "../../logic/powerLab/validation";
import { DiagnosticBanner } from "./DiagnosticBanner";
import {
  addEffectNode,
  buildSubtreePreviewRecipe,
  duplicateEffectNode,
  EFFECT_TIMING_OPTIONS,
  getDiagnosticsForNode,
  ORIGIN_MODE_OPTIONS,
  removeEffectNode,
  reorderEffectNode,
  resetNodeParameter,
  STACKING_MODE_OPTIONS,
  TARGET_MODE_OPTIONS,
  updateEffectNode,
  updateNodeParameter,
} from "./editorModel";
import { ParameterControls } from "./ParameterControls";
import styles from "./PowerEditor.module.scss";

export interface EffectTreeEditorProps {
  /** Auto-fix safety metadata returned by C1 validation. */
  autoFixes?: readonly PrerequisiteFixOption[];
  /** Merged C1 + coordinator diagnostics. */
  diagnostics: readonly CompatibilityDiagnostic[];
  /** Currently focused node ID (optional deep-link highlight). */
  focusedNodeId?: string | null;
  /** Called when the user clicks a safe 1-click prerequisite fix button. */
  onApplyAutoFix?: (autoFixFeatureId: string) => void;
  /** Called when the user focuses/selects a node (updates breadcrumbs). */
  onFocusNode?: (nodeId: string | null) => void;
  /** Called when the user requests previewing an isolated subtree. */
  onPreviewSubtree?: (subtreeRecipe: PowerRecipe, rootNodeId: string) => void;
  /** Called whenever the effect tree changes immutably. */
  onRecipeChange: (next: PowerRecipe) => void;
  /** Active `PowerRecipe`. */
  recipe: PowerRecipe;
  /** Active `PowerNodeRegistry` supplying descriptors and parameters. */
  registry: PowerNodeRegistry;
}

interface TreeNodeItemProps {
  autoFixes: readonly PrerequisiteFixOption[];
  collapsedIds: ReadonlySet<string>;
  depth: number;
  diagnostics: readonly CompatibilityDiagnostic[];
  focusedNodeId?: string | null;
  index: number;
  node: PowerEffectNode;
  onApplyAutoFix?: (autoFixFeatureId: string) => void;
  onDuplicate: (nodeId: string) => void;
  onFocusNode?: (nodeId: string | null) => void;
  onPreviewSubtree?: (nodeId: string) => void;
  onRemove: (nodeId: string) => void;
  onReorder: (nodeId: string, direction: "down" | "up") => void;
  onResetParam: (nodeId: string, spec: PowerParameterSpec) => void;
  onSetAddChildParent: (nodeId: string | null) => void;
  onToggleCollapse: (nodeId: string) => void;
  onUpdateNode: (
    nodeId: string,
    updater: (n: PowerEffectNode) => PowerEffectNode,
  ) => void;
  onUpdateParam: (
    nodeId: string,
    spec: PowerParameterSpec,
    value: PowerParamScalar,
  ) => void;
  registry: PowerNodeRegistry;
  siblingCount: number;
  addChildParentId: string | null;
  availableDescriptors: readonly PowerNodeDescriptor[];
  childFeatureId: string;
  onAddChildConfirm: (parentNodeId: string, featureId: string) => void;
  onChildFeatureChange: (featureId: string) => void;
}

function handleTreeItemKeyDown(
  event: KeyboardEvent<HTMLDivElement>,
  nodeId: string,
  isCollapsed: boolean,
  onToggleCollapse: (id: string) => void,
) {
  if (event.target !== event.currentTarget) return;
  if (event.key === "ArrowRight" && isCollapsed) {
    event.preventDefault();
    onToggleCollapse(nodeId);
  } else if (event.key === "ArrowLeft" && !isCollapsed) {
    event.preventDefault();
    onToggleCollapse(nodeId);
  } else if (event.key === "ArrowDown") {
    event.preventDefault();
    const items = Array.from(
      event.currentTarget
        .closest('[role="tree"]')
        ?.querySelectorAll<HTMLElement>('[role="treeitem"]') ?? [],
    );
    const idx = items.indexOf(event.currentTarget);
    if (idx >= 0 && idx < items.length - 1) {
      items[idx + 1]?.focus();
    }
  } else if (event.key === "ArrowUp") {
    event.preventDefault();
    const items = Array.from(
      event.currentTarget
        .closest('[role="tree"]')
        ?.querySelectorAll<HTMLElement>('[role="treeitem"]') ?? [],
    );
    const idx = items.indexOf(event.currentTarget);
    if (idx > 0) {
      items[idx - 1]?.focus();
    }
  }
}

function TreeNodeItem({
  addChildParentId,
  autoFixes,
  availableDescriptors,
  childFeatureId,
  collapsedIds,
  depth,
  diagnostics,
  focusedNodeId,
  index,
  node,
  onAddChildConfirm,
  onApplyAutoFix,
  onChildFeatureChange,
  onDuplicate,
  onFocusNode,
  onPreviewSubtree,
  onRemove,
  onReorder,
  onResetParam,
  onSetAddChildParent,
  onToggleCollapse,
  onUpdateNode,
  onUpdateParam,
  registry,
  siblingCount,
}: TreeNodeItemProps) {
  const descriptor = registry.nodes.get(node.featureId);
  const label = descriptor?.label ?? node.featureId;
  const isCollapsed = collapsedIds.has(node.nodeId);
  const isFocused = focusedNodeId === node.nodeId;
  const nodeDiagnostics = getDiagnosticsForNode(diagnostics, node);
  const canAddChild = depth < POWER_MAX_NODE_DEPTH;
  const durationKind = node.duration?.kind ?? "none";

  return (
    <div
      aria-expanded={!isCollapsed}
      aria-level={depth}
      className={`${styles.treeItem} ${isFocused ? styles.treeItemFocused : ""}`}
      data-node-id={node.nodeId}
      onClick={(e) => {
        e.stopPropagation();
        onFocusNode?.(node.nodeId);
      }}
      onKeyDown={(e) =>
        handleTreeItemKeyDown(e, node.nodeId, isCollapsed, onToggleCollapse)
      }
      role="treeitem"
      tabIndex={0}
    >
      <div className={styles.treeHeader}>
        <div className={styles.treeTitleRow}>
          <button
            aria-label={isCollapsed ? `Expand ${label}` : `Collapse ${label}`}
            className={styles.iconBtn}
            onClick={() => onToggleCollapse(node.nodeId)}
            type="button"
          >
            {isCollapsed ? "▸" : "▾"}
          </button>
          <span className={styles.treeNodeTitle}>{label}</span>
          <span className={styles.treeBadge}>{node.category}</span>
          <span className={styles.treeBadge}>{node.timing}</span>
        </div>

        <div className={styles.treeActions}>
          <button
            aria-label={`Move ${label} up`}
            className={styles.iconBtn}
            disabled={index === 0}
            onClick={() => onReorder(node.nodeId, "up")}
            type="button"
          >
            ↑
          </button>
          <button
            aria-label={`Move ${label} down`}
            className={styles.iconBtn}
            disabled={index >= siblingCount - 1}
            onClick={() => onReorder(node.nodeId, "down")}
            type="button"
          >
            ↓
          </button>
          <button
            aria-label={`Duplicate ${label}`}
            className={styles.iconBtn}
            onClick={() => onDuplicate(node.nodeId)}
            type="button"
          >
            Duplicate
          </button>
          {canAddChild ? (
            <button
              aria-label={`Add child node under ${label}`}
              className={styles.iconBtn}
              onClick={() =>
                onSetAddChildParent(
                  addChildParentId === node.nodeId ? null : node.nodeId,
                )
              }
              type="button"
            >
              + Child
            </button>
          ) : null}
          {onPreviewSubtree ? (
            <button
              aria-label={`Preview subtree ${label}`}
              className={styles.iconBtn}
              onClick={() => onPreviewSubtree(node.nodeId)}
              type="button"
            >
              Preview
            </button>
          ) : null}
          <button
            aria-label={`Remove ${label}`}
            className={`${styles.iconBtn} ${styles.dangerBtn}`}
            onClick={() => onRemove(node.nodeId)}
            type="button"
          >
            Remove
          </button>
        </div>
      </div>

      {/* Inline diagnostics stay visible even when collapsed */}
      {nodeDiagnostics.length > 0 ? (
        <DiagnosticBanner
          autoFixes={autoFixes}
          diagnostics={nodeDiagnostics}
          onApplyAutoFix={onApplyAutoFix}
        />
      ) : null}

      {!isCollapsed ? (
        <>
          {descriptor?.explanation ? (
            <div className={styles.paramMeta}>{descriptor.explanation}</div>
          ) : null}

          <div className={styles.nodeControlsGrid}>
            <div className={styles.field}>
              <label
                className={styles.fieldLabel}
                htmlFor={`pe-timing-${node.nodeId}`}
              >
                Timing
              </label>
              <select
                className={styles.select}
                id={`pe-timing-${node.nodeId}`}
                onChange={(e) =>
                  onUpdateNode(node.nodeId, (prev) => ({
                    ...prev,
                    timing: e.target.value as PowerEffectTiming,
                  }))
                }
                value={node.timing}
              >
                {EFFECT_TIMING_OPTIONS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div className={styles.field}>
              <label
                className={styles.fieldLabel}
                htmlFor={`pe-origin-${node.nodeId}`}
              >
                Origin
              </label>
              <select
                className={styles.select}
                id={`pe-origin-${node.nodeId}`}
                onChange={(e) =>
                  onUpdateNode(node.nodeId, (prev) => ({
                    ...prev,
                    originMode:
                      (e.target.value as PowerEffectNode["originMode"]) ||
                      undefined,
                  }))
                }
                value={node.originMode ?? "caster"}
              >
                {ORIGIN_MODE_OPTIONS.map((origin) => (
                  <option key={origin} value={origin}>
                    {origin}
                  </option>
                ))}
              </select>
            </div>

            <div className={styles.field}>
              <label
                className={styles.fieldLabel}
                htmlFor={`pe-target-${node.nodeId}`}
              >
                Target
              </label>
              <select
                className={styles.select}
                id={`pe-target-${node.nodeId}`}
                onChange={(e) =>
                  onUpdateNode(node.nodeId, (prev) => ({
                    ...prev,
                    targetMode:
                      (e.target.value as PowerEffectNode["targetMode"]) ||
                      undefined,
                  }))
                }
                value={node.targetMode ?? "hit-target"}
              >
                {TARGET_MODE_OPTIONS.map((target) => (
                  <option key={target} value={target}>
                    {target}
                  </option>
                ))}
              </select>
            </div>

            <div className={styles.field}>
              <label
                className={styles.fieldLabel}
                htmlFor={`pe-stack-${node.nodeId}`}
              >
                Stacking
              </label>
              <select
                className={styles.select}
                id={`pe-stack-${node.nodeId}`}
                onChange={(e) =>
                  onUpdateNode(node.nodeId, (prev) => ({
                    ...prev,
                    stackingMode:
                      (e.target.value as PowerEffectNode["stackingMode"]) ||
                      undefined,
                  }))
                }
                value={node.stackingMode ?? ""}
              >
                <option value="">Default</option>
                {STACKING_MODE_OPTIONS.map((mode) => (
                  <option key={mode} value={mode}>
                    {mode}
                  </option>
                ))}
              </select>
            </div>

            <div className={styles.field}>
              <label
                className={styles.fieldLabel}
                htmlFor={`pe-dur-${node.nodeId}`}
              >
                Duration
              </label>
              <select
                className={styles.select}
                id={`pe-dur-${node.nodeId}`}
                onChange={(e) => {
                  const nextKind = e.target.value;
                  onUpdateNode(node.nodeId, (prev) => {
                    if (nextKind === "none") {
                      return { ...prev, duration: undefined };
                    }
                    if (nextKind === "instant") {
                      return { ...prev, duration: { kind: "instant" } };
                    }
                    if (nextKind === "persistent") {
                      return { ...prev, duration: { kind: "persistent" } };
                    }
                    return {
                      ...prev,
                      duration: {
                        kind: "seconds",
                        seconds:
                          prev.duration?.kind === "seconds"
                            ? prev.duration.seconds
                            : 3,
                      },
                    };
                  });
                }}
                value={durationKind}
              >
                <option value="none">Auto</option>
                <option value="instant">Instant</option>
                <option value="seconds">Seconds</option>
                <option value="persistent">Persistent</option>
              </select>
            </div>

            {node.duration?.kind === "seconds" ? (
              <div className={styles.field}>
                <label
                  className={styles.fieldLabel}
                  htmlFor={`pe-dur-sec-${node.nodeId}`}
                >
                  Duration (s)
                </label>
                <input
                  className={styles.input}
                  id={`pe-dur-sec-${node.nodeId}`}
                  max={60}
                  min={0.1}
                  onChange={(e) => {
                    const sec = Number(e.target.value);
                    if (Number.isFinite(sec) && sec > 0) {
                      onUpdateNode(node.nodeId, (prev) => ({
                        ...prev,
                        duration: { kind: "seconds", seconds: sec },
                      }));
                    }
                  }}
                  step={0.25}
                  type="number"
                  value={node.duration.seconds}
                />
              </div>
            ) : null}
          </div>

          <ParameterControls
            nodeId={node.nodeId}
            onChange={(spec, val) => onUpdateParam(node.nodeId, spec, val)}
            onReset={(spec) => onResetParam(node.nodeId, spec)}
            parameters={descriptor?.parameters ?? []}
            values={node.params}
          />

          {addChildParentId === node.nodeId ? (
            <div className={styles.addPicker}>
              <div className={`${styles.field} ${styles.addPickerField}`}>
                <label
                  className={styles.fieldLabel}
                  htmlFor={`pe-child-pick-${node.nodeId}`}
                >
                  Add child effect under {label} (depth {depth + 1}/
                  {POWER_MAX_NODE_DEPTH})
                </label>
                <select
                  className={styles.select}
                  id={`pe-child-pick-${node.nodeId}`}
                  onChange={(e) => onChildFeatureChange(e.target.value)}
                  value={childFeatureId}
                >
                  {availableDescriptors.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.label} ({d.category})
                    </option>
                  ))}
                </select>
              </div>
              <button
                className={`${styles.actionBtn} ${styles.primaryBtn}`}
                onClick={() => onAddChildConfirm(node.nodeId, childFeatureId)}
                type="button"
              >
                Insert child
              </button>
              <button
                className={styles.actionBtn}
                onClick={() => onSetAddChildParent(null)}
                type="button"
              >
                Cancel
              </button>
            </div>
          ) : null}

          {node.children && node.children.length > 0 ? (
            <div className={styles.treeChildren}>
              {node.children.map((child, childIdx) => (
                <TreeNodeItem
                  addChildParentId={addChildParentId}
                  autoFixes={autoFixes}
                  availableDescriptors={availableDescriptors}
                  childFeatureId={childFeatureId}
                  collapsedIds={collapsedIds}
                  depth={depth + 1}
                  diagnostics={diagnostics}
                  focusedNodeId={focusedNodeId}
                  index={childIdx}
                  key={child.nodeId}
                  node={child}
                  onAddChildConfirm={onAddChildConfirm}
                  onApplyAutoFix={onApplyAutoFix}
                  onChildFeatureChange={onChildFeatureChange}
                  onDuplicate={onDuplicate}
                  onFocusNode={onFocusNode}
                  onPreviewSubtree={onPreviewSubtree}
                  onRemove={onRemove}
                  onReorder={onReorder}
                  onResetParam={onResetParam}
                  onSetAddChildParent={onSetAddChildParent}
                  onToggleCollapse={onToggleCollapse}
                  onUpdateNode={onUpdateNode}
                  onUpdateParam={onUpdateParam}
                  registry={registry}
                  siblingCount={node.children?.length ?? 0}
                />
              ))}
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

/**
 * Nested effect tree editor with add, duplicate, reorder up/down, remove,
 * collapse/expand, timing/origin/target/stacking selectors, typed parameter
 * controls, inline C1 diagnostics, preview-subtree action, and keyboard navigation.
 * @param props - Active recipe, registry, diagnostics, and mutation callbacks
 * @returns Accessible effect tree editor
 */
export function EffectTreeEditor({
  autoFixes = [],
  diagnostics,
  focusedNodeId,
  onApplyAutoFix,
  onFocusNode,
  onPreviewSubtree,
  onRecipeChange,
  recipe,
  registry,
}: EffectTreeEditorProps) {
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(
    () => new Set(),
  );
  const availableDescriptors = useMemo(
    () =>
      Array.from(registry.nodes.values()).sort((a, b) =>
        a.label.localeCompare(b.label),
      ),
    [registry],
  );
  const [rootFeatureId, setRootFeatureId] = useState<string>(
    () => availableDescriptors[0]?.id ?? "status:wet",
  );
  const [childFeatureId, setChildFeatureId] = useState<string>(
    () => availableDescriptors[0]?.id ?? "status:wet",
  );
  const [addChildParentId, setAddChildParentId] = useState<string | null>(null);
  const [treeError, setTreeError] = useState<string | null>(null);

  const toggleCollapse = (nodeId: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(nodeId)) {
        next.delete(nodeId);
      } else {
        next.add(nodeId);
      }
      return next;
    });
  };

  const handleAddRoot = () => {
    const desc = registry.nodes.get(rootFeatureId);
    if (!desc) return;
    const result = addEffectNode(recipe, desc);
    if (result.reason) {
      setTreeError(result.reason);
      return;
    }
    setTreeError(null);
    onRecipeChange(result.recipe);
    if (result.addedNodeId) {
      onFocusNode?.(result.addedNodeId);
    }
  };

  const handleAddChildConfirm = (parentNodeId: string, featureId: string) => {
    const desc = registry.nodes.get(featureId);
    if (!desc) return;
    const result = addEffectNode(recipe, desc, parentNodeId);
    if (result.reason) {
      setTreeError(result.reason);
      return;
    }
    setTreeError(null);
    setAddChildParentId(null);
    onRecipeChange(result.recipe);
    if (result.addedNodeId) {
      onFocusNode?.(result.addedNodeId);
    }
  };

  const handlePreviewSubtree = (nodeId: string) => {
    if (!onPreviewSubtree) return;
    const sub = buildSubtreePreviewRecipe(recipe, nodeId);
    if (sub) {
      onPreviewSubtree(sub, nodeId);
    }
  };

  return (
    <div className={styles.sectionCard}>
      <div className={styles.sectionHeader}>
        <div>
          <h3 className={styles.sectionTitle}>Effect Tree</h3>
          <span className={styles.sectionSub}>
            Order matters (e.g. apply Wet before Shock). Max depth{" "}
            {POWER_MAX_NODE_DEPTH}. Arrow keys navigate nodes; Left/Right
            collapse/expand.
          </span>
        </div>
      </div>

      <div className={styles.addPicker}>
        <div className={`${styles.field} ${styles.addPickerField}`}>
          <label className={styles.fieldLabel} htmlFor="pe-add-root-select">
            Add effect node
          </label>
          <select
            className={styles.select}
            id="pe-add-root-select"
            onChange={(e) => setRootFeatureId(e.target.value)}
            value={rootFeatureId}
          >
            {availableDescriptors.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label} ({d.category})
              </option>
            ))}
          </select>
        </div>
        <button
          className={`${styles.actionBtn} ${styles.primaryBtn}`}
          onClick={handleAddRoot}
          type="button"
        >
          + Add node
        </button>
      </div>

      {treeError ? (
        <div className={`${styles.feedbackBanner} ${styles.feedbackErr}`}>
          {treeError}
        </div>
      ) : null}

      {recipe.nodes.length === 0 ? (
        <div className={styles.emptyState}>
          No effect nodes yet. Pick a mechanic above or click a deep link from
          Foundations Lab.
        </div>
      ) : (
        <div aria-label="Power effect tree" className={styles.tree} role="tree">
          {recipe.nodes.map((node, idx) => (
            <TreeNodeItem
              addChildParentId={addChildParentId}
              autoFixes={autoFixes}
              availableDescriptors={availableDescriptors}
              childFeatureId={childFeatureId}
              collapsedIds={collapsedIds}
              depth={1}
              diagnostics={diagnostics}
              focusedNodeId={focusedNodeId}
              index={idx}
              key={node.nodeId}
              node={node}
              onAddChildConfirm={handleAddChildConfirm}
              onApplyAutoFix={onApplyAutoFix}
              onChildFeatureChange={setChildFeatureId}
              onDuplicate={(id) =>
                onRecipeChange(duplicateEffectNode(recipe, id))
              }
              onFocusNode={onFocusNode}
              onPreviewSubtree={
                onPreviewSubtree ? handlePreviewSubtree : undefined
              }
              onRemove={(id) => onRecipeChange(removeEffectNode(recipe, id))}
              onReorder={(id, dir) =>
                onRecipeChange(reorderEffectNode(recipe, id, dir))
              }
              onResetParam={(id, spec) =>
                onRecipeChange(resetNodeParameter(recipe, id, spec))
              }
              onSetAddChildParent={setAddChildParentId}
              onToggleCollapse={toggleCollapse}
              onUpdateNode={(id, updater) =>
                onRecipeChange(updateEffectNode(recipe, id, updater))
              }
              onUpdateParam={(id, spec, val) =>
                onRecipeChange(updateNodeParameter(recipe, id, spec, val))
              }
              registry={registry}
              siblingCount={recipe.nodes.length}
            />
          ))}
        </div>
      )}
    </div>
  );
}
