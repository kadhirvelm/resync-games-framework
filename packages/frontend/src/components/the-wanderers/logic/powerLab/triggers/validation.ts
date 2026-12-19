import {
  type ConditionalTriggerRule,
  isValidTriggerEvent,
  MAX_SIBLINGS_PER_RULE,
  normalizeTriggerEvent,
  type TriggerRuleTemplate,
  validateTriggerPredicate,
} from "../../conditionalTriggers";
import type { TriggerValidationError, TriggerValidationResult } from "./types";

function detectGraphCycle(
  adjacency: ReadonlyMap<string, readonly string[]>,
): string[] | null {
  const color = new Map<string, 1 | 2>(); // 1 = visiting, 2 = visited
  const stack: string[] = [];

  const dfs = (node: string): string[] | null => {
    color.set(node, 1);
    stack.push(node);

    for (const next of adjacency.get(node) ?? []) {
      const state = color.get(next);
      if (state === 1) {
        const startIdx = stack.indexOf(next);
        return [...stack.slice(startIdx), next];
      }
      if (!state) {
        const found = dfs(next);
        if (found) return found;
      }
    }

    stack.pop();
    color.set(node, 2);
    return null;
  };

  for (const node of adjacency.keys()) {
    if (!color.has(node)) {
      const found = dfs(node);
      if (found) return found;
    }
  }
  return null;
}

/**
 * Resolves a reusable template chain into a merged effective template definition,
 * rejecting missing references and cycles.
 */
function resolveTemplateChain(
  templateId: string,
  templates: Readonly<Record<string, TriggerRuleTemplate>>,
  errors: TriggerValidationError[],
): TriggerRuleTemplate | null {
  const visited: string[] = [];
  let currentId: string | undefined = templateId;
  const chain: TriggerRuleTemplate[] = [];

  while (currentId) {
    if (visited.includes(currentId)) {
      const cycleStart = visited.indexOf(currentId);
      errors.push({
        code: "TEMPLATE_CYCLE",
        cyclePath: [...visited.slice(cycleStart), currentId],
        message: `Cyclic trigger template reference: ${[...visited.slice(cycleStart), currentId].join(" -> ")}.`,
        templateId: currentId,
      });
      return null;
    }
    const tpl: TriggerRuleTemplate | undefined = templates[currentId];
    if (!tpl) {
      errors.push({
        code: "MISSING_TEMPLATE",
        message: `Referenced trigger template '${currentId}' does not exist.`,
        templateId: currentId,
      });
      return null;
    }
    visited.push(currentId);
    chain.push(tpl);
    currentId = tpl.extendsTemplateId;
  }

  // Merge from base ancestor down to most-specific template
  let merged: TriggerRuleTemplate = { id: templateId };
  for (let i = chain.length - 1; i >= 0; i -= 1) {
    const layer = chain[i];
    if (!layer) continue;
    merged = {
      canChain: layer.canChain ?? merged.canChain,
      chance: layer.chance ?? merged.chance,
      cooldownSeconds: layer.cooldownSeconds ?? merged.cooldownSeconds,
      effects: layer.effects ?? merged.effects,
      id: templateId,
      originMode: layer.originMode ?? merged.originMode,
      predicate:
        merged.predicate && layer.predicate
          ? { kind: "and", predicates: [merged.predicate, layer.predicate] }
          : (layer.predicate ?? merged.predicate),
      targetMode: layer.targetMode ?? merged.targetMode,
    };
  }
  return merged;
}

/**
 * Expands any `templateId` references on `rules` using `templates`, returning
 * merged effective rules plus any missing/cyclic template validation errors.
 * @param rules - Authored trigger rules
 * @param templates - Reusable template catalog keyed by template ID
 * @returns Expanded rules and validation errors
 */
export function expandRuleTemplates(
  rules: readonly ConditionalTriggerRule[],
  templates: Readonly<Record<string, TriggerRuleTemplate>> = {},
): {
  errors: TriggerValidationError[];
  expandedRules: ConditionalTriggerRule[];
} {
  const errors: TriggerValidationError[] = [];
  const expandedRules: ConditionalTriggerRule[] = [];

  for (const rule of rules) {
    if (!rule.templateId) {
      expandedRules.push(rule);
      continue;
    }
    const tpl = resolveTemplateChain(rule.templateId, templates, errors);
    if (!tpl) {
      expandedRules.push(rule);
      continue;
    }
    expandedRules.push({
      ...rule,
      canChain: rule.canChain || Boolean(tpl.canChain),
      chance: rule.chance ?? tpl.chance,
      cooldownSeconds:
        rule.cooldownSeconds === undefined
          ? (tpl.cooldownSeconds ?? 0)
          : rule.cooldownSeconds,
      effects: rule.effects ?? tpl.effects,
      originMode: rule.originMode ?? tpl.originMode,
      predicate: tpl.predicate
        ? { kind: "and", predicates: [tpl.predicate, rule.predicate] }
        : rule.predicate,
      targetMode: rule.targetMode ?? tpl.targetMode,
    });
  }

  return { errors, expandedRules };
}

/**
 * Validates trigger rules and reusable templates at compile/import time.
 * Rejects duplicate IDs, invalid events, invalid predicates, invalid chance/cooldown/delay,
 * excessive sibling fan-out, missing templates, template cycles, and rule-to-rule
 * cycles (via `triggersRuleId` or `emitsEvent`).
 * @param rules - Authored conditional trigger rules
 * @param templates - Optional reusable template catalog
 * @returns Structured validation result with expanded rules when valid
 */
export function validateTriggerRulesAndTemplates(
  rules: readonly ConditionalTriggerRule[],
  templates: Readonly<Record<string, TriggerRuleTemplate>> = {},
): TriggerValidationResult {
  const { errors, expandedRules } = expandRuleTemplates(rules, templates);

  // Also validate standalone template definitions for cycles / invalid predicates
  const tplAdj = new Map<string, string[]>();
  for (const [id, tpl] of Object.entries(templates)) {
    tplAdj.set(id, tpl.extendsTemplateId ? [tpl.extendsTemplateId] : []);
    if (tpl.predicate) {
      const predErrors = validateTriggerPredicate(tpl.predicate);
      for (const msg of predErrors) {
        errors.push({
          code: "INVALID_PREDICATE",
          message: `Template '${id}': ${msg}`,
          templateId: id,
        });
      }
    }
    if (
      tpl.chance !== undefined &&
      (!Number.isFinite(tpl.chance) || tpl.chance < 0 || tpl.chance > 1)
    ) {
      errors.push({
        code: "INVALID_CHANCE",
        message: `Template '${id}' chance must be finite in [0, 1].`,
        templateId: id,
      });
    }
    if (
      tpl.cooldownSeconds !== undefined &&
      (!Number.isFinite(tpl.cooldownSeconds) || tpl.cooldownSeconds < 0)
    ) {
      errors.push({
        code: "INVALID_COOLDOWN",
        message: `Template '${id}' cooldownSeconds must be finite >= 0.`,
        templateId: id,
      });
    }
  }
  const tplCycle = detectGraphCycle(tplAdj);
  if (tplCycle && !errors.some((e) => e.code === "TEMPLATE_CYCLE")) {
    errors.push({
      code: "TEMPLATE_CYCLE",
      cyclePath: tplCycle,
      message: `Cyclic trigger template inheritance: ${tplCycle.join(" -> ")}.`,
    });
  }

  const seenIds = new Set<string>();
  const rulesByEvent = new Map<string, string[]>();

  for (const rule of expandedRules) {
    if (seenIds.has(rule.id)) {
      errors.push({
        code: "DUPLICATE_RULE_ID",
        message: `Duplicate trigger rule ID '${rule.id}'.`,
        ruleId: rule.id,
      });
    } else {
      seenIds.add(rule.id);
    }

    if (!isValidTriggerEvent(rule.event)) {
      errors.push({
        code: "INVALID_EVENT",
        message: `Rule '${rule.id}' references invalid trigger event '${String(rule.event)}'.`,
        ruleId: rule.id,
      });
    }

    const normEvent = normalizeTriggerEvent(rule.event);
    const list = rulesByEvent.get(normEvent) ?? [];
    list.push(rule.id);
    rulesByEvent.set(normEvent, list);

    if (
      rule.emitsEvent !== undefined &&
      !isValidTriggerEvent(rule.emitsEvent)
    ) {
      errors.push({
        code: "INVALID_EVENT",
        message: `Rule '${rule.id}' emits invalid event '${String(rule.emitsEvent)}'.`,
        ruleId: rule.id,
      });
    }

    const predErrors = validateTriggerPredicate(rule.predicate);
    for (const msg of predErrors) {
      errors.push({
        code: "INVALID_PREDICATE",
        message: `Rule '${rule.id}': ${msg}`,
        ruleId: rule.id,
      });
    }

    if (
      rule.chance !== undefined &&
      (!Number.isFinite(rule.chance) || rule.chance < 0 || rule.chance > 1)
    ) {
      errors.push({
        code: "INVALID_CHANCE",
        message: `Rule '${rule.id}' chance must be finite in [0, 1].`,
        ruleId: rule.id,
      });
    }

    if (!Number.isFinite(rule.cooldownSeconds) || rule.cooldownSeconds < 0) {
      errors.push({
        code: "INVALID_COOLDOWN",
        message: `Rule '${rule.id}' cooldownSeconds must be finite >= 0.`,
        ruleId: rule.id,
      });
    }

    if (rule.effects) {
      const cap = Math.min(
        MAX_SIBLINGS_PER_RULE,
        Math.max(1, rule.maxFanOut ?? MAX_SIBLINGS_PER_RULE),
      );
      if (rule.effects.length > cap) {
        errors.push({
          code: "MAX_FANOUT_EXCEEDED",
          message: `Rule '${rule.id}' has ${rule.effects.length} sibling effects, exceeding cap of ${cap}.`,
          ruleId: rule.id,
        });
      }
      for (const action of rule.effects) {
        if (
          action.delaySeconds !== undefined &&
          (!Number.isFinite(action.delaySeconds) || action.delaySeconds < 0)
        ) {
          errors.push({
            code: "INVALID_DELAY",
            message: `Rule '${rule.id}' effect '${action.effectId}' delaySeconds must be finite >= 0.`,
            ruleId: rule.id,
          });
        }
      }
    }
  }

  // Build rule-to-rule dependency graph and reject cycles (including self-recursive on-hit)
  const ruleAdj = new Map<string, string[]>();
  for (const rule of expandedRules) {
    const edges = new Set<string>();
    if (rule.triggersRuleId) {
      edges.add(rule.triggersRuleId);
    }
    if (rule.emitsEvent && isValidTriggerEvent(rule.emitsEvent)) {
      const emittedNorm = normalizeTriggerEvent(rule.emitsEvent);
      for (const targetRuleId of rulesByEvent.get(emittedNorm) ?? []) {
        edges.add(targetRuleId);
      }
    }
    ruleAdj.set(rule.id, [...edges]);
  }

  const ruleCycle = detectGraphCycle(ruleAdj);
  if (ruleCycle) {
    errors.push({
      code: "CYCLE_DETECTED",
      cyclePath: ruleCycle,
      message: `Cyclic trigger rule chain detected: ${ruleCycle.join(" -> ")}.`,
      ruleId: ruleCycle[0],
    });
  }

  if (errors.length > 0) {
    return { errors, expandedRules, ok: false };
  }
  return { errors: [], expandedRules, ok: true };
}
