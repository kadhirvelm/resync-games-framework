import { describe, expect, test } from "bun:test";
import {
  POWER_MAX_NODE_DEPTH,
  POWER_RECIPE_SCHEMA_VERSION,
  type PowerRecipe,
} from "@resync-game-framework/api";
import { Window } from "happy-dom";
import { act, createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  createDefaultPowerRegistry,
  DEMO_BOUNCE_WITHOUT_LAUNCH_RECIPE,
  DEMO_CONDUCT_RECIPE,
} from "../logic/powerLab";
import type {
  CompatibilityDiagnostic,
  EditorPanelProps,
} from "../logic/powerLab/types";
import { validateEffectivePowerRecipe } from "../logic/powerLab/validation";
import { FoundationsExplorer } from "../views/FoundationsExplorer";
import {
  addEffectNode,
  applyScopedReset,
  buildSubtreePreviewRecipe,
  clampParameterValue,
  countNodesInTree,
  DiagnosticBanner,
  duplicateEffectNode,
  EDITOR_NAV_GROUPS,
  EffectTreeEditor,
  getNavBreadcrumbs,
  mapFeatureIdToNavItem,
  ParameterControls,
  PowerRecipeEditorPanel,
  removeEffectNode,
  reorderEffectNode,
  resetNodeParameter,
  searchEditorCatalog,
  updateNodeParameter,
} from "../views/powerEditor";

async function withHappyDom<T>(
  fn: (
    win: Window,
    createRoot: typeof import("react-dom/client").createRoot,
  ) => Promise<T> | T,
): Promise<T> {
  const win = new Window();
  const keys = [
    "window",
    "document",
    "navigator",
    "HTMLElement",
    "IS_REACT_ACT_ENVIRONMENT",
  ] as const;
  const saved = new Map<string, PropertyDescriptor | undefined>();
  for (const key of keys) {
    saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
  }

  const define = (key: string, value: unknown) => {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      value,
      writable: true,
    });
  };

  define("window", win);
  define("document", win.document);
  define("navigator", win.navigator);
  define("HTMLElement", win.HTMLElement);
  define("IS_REACT_ACT_ENVIRONMENT", true);

  const restore = () => {
    for (const key of keys) {
      const desc = saved.get(key);
      if (desc) {
        Object.defineProperty(globalThis, key, desc);
      } else {
        delete (globalThis as Record<string, unknown>)[key];
      }
    }
    win.close();
  };

  try {
    const { createRoot } = await import("react-dom/client");
    return await fn(win, createRoot);
  } finally {
    restore();
  }
}

function makeOrbitConflictRecipe(): PowerRecipe {
  return {
    activation: { mode: "active-press" },
    costs: { cooldownSeconds: 1.5, manaCost: 12, maxCharges: 1 },
    delivery: "projectile",
    description: "Conflicted Orbit + Homing recipe for negative-control tests.",
    geometry: { count: 3, pattern: "orbit", radius: 0.4, range: 7 },
    id: "orbit-homing-conflict",
    name: "Orbit + Homing Conflict",
    nodes: [
      {
        category: "preset",
        featureId: "ranged-preset:orbitGuard",
        nodeId: "n-orbit",
        params: {},
        timing: "on-cast",
      },
      {
        category: "preset",
        featureId: "ranged-preset:homing",
        nodeId: "n-homing",
        params: {},
        timing: "on-cast",
      },
    ],
    presentation: { accentColor: "#ef4444", stageCues: ["cast"] },
    schemaVersion: POWER_RECIPE_SCHEMA_VERSION,
    source: "ability",
    tags: ["test"],
    targeting: { maxRange: 7, mode: "aim-direction" },
  };
}

describe("D1-editor: navigation, breadcrumbs, and search", () => {
  test("groups Create (8), Modify (6), and Test (3) items accurately", () => {
    expect(EDITOR_NAV_GROUPS.map((g) => g.label)).toEqual([
      "Create",
      "Modify",
      "Test",
    ]);
    expect(EDITOR_NAV_GROUPS[0]?.items.map((i) => i.id)).toEqual([
      "melee",
      "ranged",
      "beam",
      "area",
      "movement",
      "defense",
      "summon",
      "construct",
    ]);
    expect(EDITOR_NAV_GROUPS[1]?.items.map((i) => i.id)).toEqual([
      "item",
      "passive",
      "aura",
      "status",
      "trigger",
      "resource",
    ]);
    expect(EDITOR_NAV_GROUPS[2]?.items.map((i) => i.id)).toEqual([
      "arena",
      "reactions",
      "loadout",
    ]);
  });

  test("builds breadcrumbs and deep-link nav mappings", () => {
    expect(getNavBreadcrumbs("ranged", "Wet").map((c) => c.label)).toEqual([
      "Create",
      "Ranged",
      "Wet",
    ]);
    expect(mapFeatureIdToNavItem("status:wet")).toBe("status");
    expect(mapFeatureIdToNavItem("melee-behavior:launch")).toBe("melee");
    expect(mapFeatureIdToNavItem("proj-behavior:sticky")).toBe("ranged");
    expect(mapFeatureIdToNavItem("field-combo:fire:projectile")).toBe(
      "construct",
    );
    expect(mapFeatureIdToNavItem("reaction:conduct")).toBe("reactions");
    expect(mapFeatureIdToNavItem("resource:shield-conversion")).toBe(
      "resource",
    );
    expect(mapFeatureIdToNavItem("companion-relation:mimic")).toBe("summon");
    expect(mapFeatureIdToNavItem("trigger:on-enemy-kill")).toBe("trigger");
  });

  test("searches effects, synonyms, triggers, and combinations", () => {
    const registry = createDefaultPowerRegistry();
    const comboHits = searchEditorCatalog(registry, "conduct wet shock");
    expect(comboHits.some((h) => h.featureId === "reaction:conduct")).toBe(
      true,
    );

    const synonymHits = searchEditorCatalog(registry, "uppercut");
    expect(
      synonymHits.some((h) => h.featureId === "melee-behavior:launch"),
    ).toBe(true);

    const triggerHits = searchEditorCatalog(registry, "on-enemy-kill");
    expect(
      triggerHits.some((h) => h.featureId === "trigger:on-enemy-kill"),
    ).toBe(true);
  });
});

describe("D1-editor: nested effect tree operations", () => {
  const registry = createDefaultPowerRegistry();

  test("adds, duplicates, reorders, updates/clamps/resets params, and removes nodes", () => {
    const wetDesc = registry.nodes.get("status:wet");
    const shockDesc = registry.nodes.get("status:shock");
    expect(wetDesc).toBeDefined();
    expect(shockDesc).toBeDefined();
    if (!wetDesc || !shockDesc) return;

    const base: PowerRecipe = { ...DEMO_CONDUCT_RECIPE, nodes: [] };
    const afterWet = addEffectNode(base, wetDesc);
    expect(afterWet.addedNodeId).toBeDefined();
    const wetId = afterWet.addedNodeId ?? "";

    const afterShock = addEffectNode(afterWet.recipe, shockDesc);
    const shockId = afterShock.addedNodeId ?? "";
    expect(afterShock.recipe.nodes.map((n) => n.featureId)).toEqual([
      "status:wet",
      "status:shock",
    ]);

    // Reorder Shock above Wet
    const reordered = reorderEffectNode(afterShock.recipe, shockId, "up");
    expect(reordered.nodes.map((n) => n.featureId)).toEqual([
      "status:shock",
      "status:wet",
    ]);

    // Duplicate generates unique nodeId
    const duplicated = duplicateEffectNode(reordered, wetId);
    expect(duplicated.nodes.length).toBe(3);
    const ids = new Set(duplicated.nodes.map((n) => n.nodeId));
    expect(ids.size).toBe(3);

    // Parameter clamping and reset
    const durSpec = wetDesc.parameters.find((p) => p.key === "durationSeconds");
    expect(durSpec).toBeDefined();
    if (!durSpec) return;
    expect(clampParameterValue(durSpec, 999)).toBe(durSpec.max ?? 999);
    expect(clampParameterValue(durSpec, -5)).toBe(durSpec.min ?? -5);

    const updated = updateNodeParameter(duplicated, wetId, durSpec, 9);
    expect(
      updated.nodes.find((n) => n.nodeId === wetId)?.params.durationSeconds,
    ).toBe(9);

    const reset = resetNodeParameter(updated, wetId, durSpec);
    expect(
      reset.nodes.find((n) => n.nodeId === wetId)?.params.durationSeconds,
    ).toBe(durSpec.defaultValue);

    // Remove always works
    const removed = removeEffectNode(reset, wetId);
    expect(removed.nodes.some((n) => n.nodeId === wetId)).toBe(false);
  });

  test("enforces POWER_MAX_NODE_DEPTH and builds isolated subtree previews", () => {
    const wetDesc = registry.nodes.get("status:wet");
    expect(wetDesc).toBeDefined();
    if (!wetDesc) return;

    let recipe: PowerRecipe = { ...DEMO_CONDUCT_RECIPE, nodes: [] };
    let parentId: string | undefined;
    for (let depth = 1; depth <= POWER_MAX_NODE_DEPTH; depth += 1) {
      const added = addEffectNode(recipe, wetDesc, parentId);
      expect(added.reason).toBeUndefined();
      recipe = added.recipe;
      parentId = added.addedNodeId;
    }
    expect(countNodesInTree(recipe.nodes)).toBe(POWER_MAX_NODE_DEPTH);

    const blocked = addEffectNode(recipe, wetDesc, parentId);
    expect(blocked.reason).toContain(
      `Max nesting depth (${POWER_MAX_NODE_DEPTH})`,
    );
    expect(countNodesInTree(blocked.recipe.nodes)).toBe(POWER_MAX_NODE_DEPTH);

    const rootId = recipe.nodes[0]?.nodeId ?? "";
    const subtree = buildSubtreePreviewRecipe(recipe, rootId);
    expect(subtree).not.toBeNull();
    expect(subtree?.tags).toContain("subtree-preview");
    expect(subtree?.nodes.length).toBe(1);
    expect(countNodesInTree(subtree?.nodes ?? [])).toBe(POWER_MAX_NODE_DEPTH);
  });

  test("applies scoped resets without wiping unrelated fields", () => {
    const modified: PowerRecipe = {
      ...DEMO_CONDUCT_RECIPE,
      costs: { cooldownSeconds: 9, manaCost: 77, maxCharges: 3 },
      delivery: "melee",
    };
    const resetCosts = applyScopedReset(modified, "costs", DEMO_CONDUCT_RECIPE);
    expect(resetCosts.costs).toEqual(DEMO_CONDUCT_RECIPE.costs);
    expect(resetCosts.delivery).toBe("melee");
    expect(resetCosts.nodes.length).toBe(DEMO_CONDUCT_RECIPE.nodes.length);

    const resetNodes = applyScopedReset(modified, "nodes", DEMO_CONDUCT_RECIPE);
    expect(resetNodes.costs.manaCost).toBe(77);
    expect(resetNodes.nodes).toEqual(DEMO_CONDUCT_RECIPE.nodes);
  });
});

function asBtn(el: unknown): { click: () => void } | null {
  return el as { click: () => void } | null;
}

describe("D1-editor: FoundationsExplorer deep links & backward compatibility", () => {
  test("renders read-only without onSelectFeature prop", () => {
    const html = renderToStaticMarkup(createElement(FoundationsExplorer));
    expect(html).toContain("Mechanics catalog");
    expect(html).toContain("data-feature-id=");
    expect(html).not.toContain("open in Power Editor");
  });

  test("fires onSelectFeature with canonical featureId across sections including 7x3 field combos", async () => {
    const selected: string[] = [];
    await withHappyDom(async (win, createRoot) => {
      const container = win.document.createElement("div");
      win.document.body.appendChild(container);
      const root = createRoot(container as unknown as Element);

      await act(async () => {
        root.render(
          createElement(FoundationsExplorer, {
            onSelectFeature: (id: string) => selected.push(id),
          }),
        );
      });

      const firstRanged = asBtn(
        container.querySelector('button[data-feature-id^="proj-behavior:"]'),
      );
      expect(firstRanged).not.toBeNull();
      await act(async () => {
        firstRanged?.click();
      });
      expect(selected[0]?.startsWith("proj-behavior:")).toBe(true);

      // Switch to Spatial section and verify field-combo deep links
      const spatialTab = asBtn(
        container.querySelector('button[data-section-id="spatial"]'),
      );
      expect(spatialTab).not.toBeNull();
      await act(async () => {
        spatialTab?.click();
      });

      const comboBtn = asBtn(
        container.querySelector(
          'button[data-feature-id="field-combo:fire:projectile"]',
        ),
      );
      expect(comboBtn).not.toBeNull();
      await act(async () => {
        comboBtn?.click();
      });
      expect(selected).toContain("field-combo:fire:projectile");

      await act(async () => {
        root.unmount();
      });
    });
  });
});

describe("D1-editor: UI rendering, C1 diagnostics, rejection & interactions", () => {
  const registry = createDefaultPowerRegistry();

  test("DiagnosticBanner renders all 5 diagnostic kinds inline with safe auto-fix button", () => {
    const allDiags: CompatibilityDiagnostic[] = [
      {
        featureId: "demo",
        kind: "compatible",
        message: "Everything works together.",
      },
      {
        featureId: "reaction:conduct",
        kind: "synergy",
        message: "Wet + Shock triggers Conduct.",
      },
      {
        autoFixFeatureId: "melee-behavior:launch",
        featureId: "melee-behavior:ground-bounce",
        kind: "requires",
        message: "Ground Bounce needs Launch.",
      },
      {
        featureId: "resource:shield-conversion",
        kind: "situational",
        message: "Can rely on ally shields in team play.",
      },
      {
        featureId: "ranged-preset:orbitGuard",
        kind: "incompatible",
        message: "Orbit excludes Homing.",
      },
    ];

    const html = renderToStaticMarkup(
      createElement(DiagnosticBanner, {
        autoFixes: [
          {
            autoFixFeatureId: "melee-behavior:launch",
            label: "Add Launch",
            reason: "Ground Bounce needs Launch.",
            safe: true,
            targetFeatureId: "melee-behavior:ground-bounce",
          },
        ],
        diagnostics: allDiags,
        onApplyAutoFix: () => {},
      }),
    );

    expect(html).toContain('data-diag-kind="compatible"');
    expect(html).toContain('data-diag-kind="synergy"');
    expect(html).toContain('data-diag-kind="requires"');
    expect(html).toContain('data-diag-kind="situational"');
    expect(html).toContain('data-diag-kind="incompatible"');
    expect(html).toContain('data-autofix-id="melee-behavior:launch"');
    expect(html).toContain("Add Launch");
    expect(html).toContain("ally shields");
  });

  test("ParameterControls renders units, bounds, effective value, and reset state", () => {
    const wetDesc = registry.nodes.get("status:wet");
    expect(wetDesc).toBeDefined();
    if (!wetDesc) return;

    const html = renderToStaticMarkup(
      createElement(ParameterControls, {
        nodeId: "n-wet",
        onChange: () => {},
        onReset: () => {},
        parameters: wetDesc.parameters,
        values: { durationSeconds: 6.5 },
      }),
    );

    expect(html).toContain("Effective: 6.50 s");
    expect(html).toContain("Reset Duration to default (4)");
    expect(html).toContain(
      'aria-label="Reset Magnitude to default (1)" disabled=""',
    );
  });

  test("PowerRecipeEditorPanel satisfies plain EditorPanelProps contract and disables Equip on conflict", () => {
    const conflict = makeOrbitConflictRecipe();
    const report = validateEffectivePowerRecipe(conflict);
    const props: EditorPanelProps = {
      diagnostics: report.diagnostics,
      onEquipSlot: () => {},
      onRecipeChange: () => {},
      onTestCastInRun: () => {},
      recipe: conflict,
    };

    const html = renderToStaticMarkup(
      createElement(PowerRecipeEditorPanel, props),
    );
    expect(html).toContain('data-validation-status="blocked"');
    expect(html).toContain("Incompatible");
    expect(html).toContain("disabled");
    expect(html).toContain("Cast in run");
    expect(html).toContain("Equip LMB");
    expect(html).toContain('role="tree"');
    expect(html).toContain('role="treeitem"');
  });

  test("supports 1-click auto-fix, always-allowed deselection, undo/redo, slot warnings, and keyboard tree collapse", async () => {
    let current = DEMO_BOUNCE_WITHOUT_LAUNCH_RECIPE;
    const undoCalls: number[] = [];
    const redoCalls: number[] = [];
    const previewSubtrees: PowerRecipe[] = [];

    await withHappyDom(async (win, createRoot) => {
      const container = win.document.createElement("div");
      win.document.body.appendChild(container);
      const root = createRoot(container as unknown as Element);

      const render = () =>
        root.render(
          createElement(PowerRecipeEditorPanel, {
            canRedo: true,
            canUndo: true,
            diagnostics: validateEffectivePowerRecipe(current).diagnostics,
            onEquipSlot: () => {},
            onPreviewSubtree: (sub) => previewSubtrees.push(sub),
            onRecipeChange: (next) => {
              current = next;
            },
            onRedo: () => redoCalls.push(1),
            onTestCastInRun: () => {},
            onUndo: () => undoCalls.push(1),
            recipe: current,
            slotOccupancy: { 0: "Ink Nova" },
          }),
        );

      await act(async () => {
        render();
      });

      // Slot replacement consequence is explicit
      expect(container.textContent).toContain("Replaces: Ink Nova");

      // Undo / Redo callbacks fire
      const undoBtn = asBtn(
        container.querySelector('button[aria-label="Undo last recipe edit"]'),
      );
      const redoBtn = asBtn(
        container.querySelector('button[aria-label="Redo recipe edit"]'),
      );
      await act(async () => {
        undoBtn?.click();
        redoBtn?.click();
      });
      expect(undoCalls.length).toBe(1);
      expect(redoCalls.length).toBe(1);

      // 1-click prerequisite auto-fix inserts Launch
      const fixBtn = asBtn(
        container.querySelector(
          'button[data-autofix-id="melee-behavior:launch"]',
        ),
      );
      expect(fixBtn).not.toBeNull();
      await act(async () => {
        fixBtn?.click();
      });
      expect(
        current.nodes.some((n) => n.featureId === "melee-behavior:launch"),
      ).toBe(true);

      await act(async () => {
        render();
      });

      // Preview subtree fires cleanly
      const previewBtn = asBtn(
        container.querySelector('button[aria-label^="Preview subtree"]'),
      );
      expect(previewBtn).not.toBeNull();
      await act(async () => {
        previewBtn?.click();
      });
      expect(previewSubtrees.length).toBe(1);

      // Keyboard ArrowLeft collapses treeitem, ArrowRight expands it
      const firstTreeItem = container.querySelector('[role="treeitem"]') as {
        dispatchEvent: (e: unknown) => boolean;
        getAttribute: (name: string) => string | null;
      } | null;
      expect(firstTreeItem?.getAttribute("aria-expanded")).toBe("true");
      await act(async () => {
        firstTreeItem?.dispatchEvent(
          new win.KeyboardEvent("keydown", {
            bubbles: true,
            key: "ArrowLeft",
          }),
        );
      });
      expect(firstTreeItem?.getAttribute("aria-expanded")).toBe("false");
      await act(async () => {
        firstTreeItem?.dispatchEvent(
          new win.KeyboardEvent("keydown", {
            bubbles: true,
            key: "ArrowRight",
          }),
        );
      });
      expect(firstTreeItem?.getAttribute("aria-expanded")).toBe("true");

      // Deselection (Remove) is always allowed
      const removeBtn = asBtn(
        container.querySelector('button[aria-label^="Remove "]'),
      );
      const countBefore = current.nodes.length;
      await act(async () => {
        removeBtn?.click();
      });
      expect(current.nodes.length).toBe(countBefore - 1);

      await act(async () => {
        root.unmount();
      });
    });
  });

  test("EffectTreeEditor renders nested tree items with aria-level", () => {
    const wetDesc = registry.nodes.get("status:wet");
    expect(wetDesc).toBeDefined();
    if (!wetDesc) return;
    const nested = addEffectNode(
      DEMO_CONDUCT_RECIPE,
      wetDesc,
      DEMO_CONDUCT_RECIPE.nodes[0]?.nodeId,
    ).recipe;

    const html = renderToStaticMarkup(
      createElement(EffectTreeEditor, {
        diagnostics: [],
        onRecipeChange: () => {},
        recipe: nested,
        registry,
      }),
    );
    expect(html).toContain('aria-level="1"');
    expect(html).toContain('aria-level="2"');
  });
});
