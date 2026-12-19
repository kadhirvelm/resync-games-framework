import {
  type ConditionalTriggerRule,
  evaluateTriggerPredicate,
  type LegacyTriggerEventKind,
  MAX_PENDING_DELAYED_TRIGGERS,
  MAX_SIBLINGS_PER_RULE,
  MAX_TRIGGER_HISTORY,
  normalizeTriggerEvent,
  PAYLOAD_HOOK_TO_TRIGGER_EVENT,
  type ProjectileHookEventAlias,
  resolveTriggerChildOrigin,
  rollTriggerChance,
  selectTriggerTargets,
  type TriggerEffectAction,
  type TriggerEventKind,
  type UnifiedTriggerEventKind,
} from "../../conditionalTriggers";
import { type DomainEventBuffer, emitDomainEvent } from "../dispatcher";
import type { TickActivationBudgets } from "../types";
import type {
  FiredTriggerActivation,
  PendingDelayedTrigger,
  PrimaryHitProtectionResult,
  TriggerRejectionReason,
  TriggerRejectionRecord,
  TriggerTraceBuffer,
  TriggerTraceEntry,
  UnifiedTriggerDispatchInput,
  UnifiedTriggerDispatchResult,
} from "./types";

/** Default maximum lifetime retained on a queued delayed trigger event. */
export const DEFAULT_DELAYED_MAX_LIFETIME_SECONDS = 10;

/**
 * Creates a bounded trigger trace buffer preventing unbounded history growth.
 * @param maxEntries - Maximum trace entries retained
 * @returns Initialized `TriggerTraceBuffer`
 */
export function createTriggerTraceBuffer(
  maxEntries: number = MAX_TRIGGER_HISTORY,
): TriggerTraceBuffer {
  return {
    entries: [],
    maxEntries: Math.max(1, Math.floor(maxEntries)),
    totalDropped: 0,
  };
}

/**
 * Appends one entry to a bounded `TriggerTraceBuffer`, dropping oldest entries when full.
 * @param buffer - Trace buffer to append to
 * @param entry - Fired, queued, or rejected trace entry
 */
export function appendTriggerTrace(
  buffer: TriggerTraceBuffer | undefined,
  entry: TriggerTraceEntry,
): void {
  if (!buffer) return;
  if (buffer.entries.length >= buffer.maxEntries) {
    buffer.entries.shift();
    buffer.totalDropped += 1;
  }
  buffer.entries.push(entry);
}

function recordRejection(
  rejections: TriggerRejectionRecord[],
  traceBuffer: TriggerTraceBuffer | undefined,
  eventBuffer: DomainEventBuffer | undefined,
  info: {
    actorId: string;
    castId: string;
    depth: number;
    event: UnifiedTriggerEventKind;
    origin: { x: number; y: number };
    parentEventId?: string;
    rejectedReason: TriggerRejectionReason;
    ruleId: string;
    team: "enemy" | "neutral" | "player";
    tick: number;
  },
): void {
  rejections.push({
    castId: info.castId,
    depth: info.depth,
    event: info.event,
    parentEventId: info.parentEventId,
    rejectedReason: info.rejectedReason,
    ruleId: info.ruleId,
  });
  appendTriggerTrace(traceBuffer, {
    castId: info.castId,
    depth: info.depth,
    event: info.event,
    outcome: "rejected",
    parentEventId: info.parentEventId,
    rejectedReason: info.rejectedReason,
    ruleId: info.ruleId,
    tick: info.tick,
  });
  if (
    eventBuffer &&
    (info.rejectedReason === "conditional-budget-exhausted" ||
      info.rejectedReason === "payload-budget-exhausted" ||
      info.rejectedReason === "max-depth-exceeded" ||
      info.rejectedReason === "live-entity-cap" ||
      info.rejectedReason === "pending-queue-full" ||
      info.rejectedReason === "fanout-cap-exceeded")
  ) {
    emitDomainEvent(eventBuffer, {
      actorId: info.actorId,
      castId: info.castId,
      depth: info.depth,
      kind: "budget-exhausted",
      nodeId: info.ruleId,
      origin: { ...info.origin },
      originEntityKind: "world",
      parentEventId: info.parentEventId,
      rejectedReason: info.rejectedReason,
      tags: ["trigger", `event:${info.event}`],
      team: info.team,
    });
  }
}

function resolveRuleActions(
  rule: ConditionalTriggerRule,
): TriggerEffectAction[] {
  if (rule.effects && rule.effects.length > 0) {
    return [...rule.effects];
  }
  return [
    {
      damageRatio: 1,
      effectId: rule.effectId,
      isPayload: false,
      originMode: rule.originMode ?? "caster",
      targetMode: rule.targetMode ?? "hit-target",
    },
  ];
}

/**
 * Evaluates a `when -> if -> then` trigger event against the shared coordinator
 * `TickActivationBudgets` (`maxDepth`, `conditionalRemaining`, `payloadRemaining`)
 * without replenishing budgets per projectile or cast.
 * @param input - Dispatch inputs including rules, context, budgets, RNG, and optional lineage
 * @param eventBuffer - Optional coordinator `DomainEventBuffer` for ordered domain events
 * @returns Fired activations, delayed queue updates, updated cooldowns, and logged rejections
 */
export function dispatchUnifiedTriggerEvent(
  input: UnifiedTriggerDispatchInput,
  eventBuffer?: DomainEventBuffer,
): UnifiedTriggerDispatchResult {
  const depth = input.depth ?? 0;
  const actorId = input.actorId ?? input.context.actorId ?? "player-1";
  const team = input.team ?? "player";
  const normEvent = normalizeTriggerEvent(input.event);
  const nextCooldowns: Record<string, number> = { ...input.cooldowns };
  const activations: FiredTriggerActivation[] = [];
  const rejections: TriggerRejectionRecord[] = [];
  const pendingDelayed: PendingDelayedTrigger[] = input.pendingDelayedQueue
    ? [...input.pendingDelayedQueue]
    : [];
  const fallbackOrigin = input.context.casterOrigin ??
    input.context.origin ?? { x: 0, y: 0 };

  const matchingRules = input.rules.filter(
    (rule) => normalizeTriggerEvent(rule.event) === normEvent,
  );

  if (depth >= input.budgets.maxDepth) {
    for (const rule of matchingRules) {
      recordRejection(rejections, input.traceBuffer, eventBuffer, {
        actorId,
        castId: input.castId,
        depth,
        event: normEvent,
        origin: fallbackOrigin,
        parentEventId: input.parentEventId,
        rejectedReason: "max-depth-exceeded",
        ruleId: rule.id,
        team,
        tick: input.tick,
      });
    }
    return {
      activations,
      cooldowns: nextCooldowns,
      nextDepth: depth + 1,
      pendingDelayed,
      rejections,
    };
  }

  for (const rule of matchingRules) {
    // 1. Source filter if rule specifies a surface and context provides one
    if (
      rule.sourceKind &&
      input.context.sourceKind &&
      rule.sourceKind !== input.context.sourceKind
    ) {
      continue;
    }

    // 2. Non-chaining default guard at depth > 0
    if (depth > 0 && !rule.canChain) {
      recordRejection(rejections, input.traceBuffer, eventBuffer, {
        actorId,
        castId: input.castId,
        depth,
        event: normEvent,
        origin: fallbackOrigin,
        parentEventId: input.parentEventId,
        rejectedReason: "non-chainable-rule",
        ruleId: rule.id,
        team,
        tick: input.tick,
      });
      continue;
    }

    // 3. Shared conditional activation budget check (never replenished per projectile)
    if (input.budgets.conditionalRemaining <= 0) {
      recordRejection(rejections, input.traceBuffer, eventBuffer, {
        actorId,
        castId: input.castId,
        depth,
        event: normEvent,
        origin: fallbackOrigin,
        parentEventId: input.parentEventId,
        rejectedReason: "conditional-budget-exhausted",
        ruleId: rule.id,
        team,
        tick: input.tick,
      });
      continue;
    }

    // 4. Internal per-rule cooldown check
    if ((nextCooldowns[rule.id] ?? 0) > 0) {
      recordRejection(rejections, input.traceBuffer, eventBuffer, {
        actorId,
        castId: input.castId,
        depth,
        event: normEvent,
        origin: fallbackOrigin,
        parentEventId: input.parentEventId,
        rejectedReason: "cooldown-active",
        ruleId: rule.id,
        team,
        tick: input.tick,
      });
      continue;
    }

    // 5. Optional live entity cap guard before spawning child entities
    if (
      input.liveEntityCount !== undefined &&
      input.liveEntityCount >= input.budgets.maxLiveProjectiles
    ) {
      recordRejection(rejections, input.traceBuffer, eventBuffer, {
        actorId,
        castId: input.castId,
        depth,
        event: normEvent,
        origin: fallbackOrigin,
        parentEventId: input.parentEventId,
        rejectedReason: "live-entity-cap",
        ruleId: rule.id,
        team,
        tick: input.tick,
      });
      continue;
    }

    // 6. Predicate check (missing context fails closed)
    if (!evaluateTriggerPredicate(rule.predicate, input.context)) {
      recordRejection(rejections, input.traceBuffer, eventBuffer, {
        actorId,
        castId: input.castId,
        depth,
        event: normEvent,
        origin: fallbackOrigin,
        parentEventId: input.parentEventId,
        rejectedReason: "predicate-failed",
        ruleId: rule.id,
        team,
        tick: input.tick,
      });
      continue;
    }

    // 7. Seeded chance check (0/1 short-circuit without consuming RNG)
    if (!rollTriggerChance(rule.chance, input.rng)) {
      recordRejection(rejections, input.traceBuffer, eventBuffer, {
        actorId,
        castId: input.castId,
        depth,
        event: normEvent,
        origin: fallbackOrigin,
        parentEventId: input.parentEventId,
        rejectedReason: "chance-missed",
        ruleId: rule.id,
        team,
        tick: input.tick,
      });
      continue;
    }

    // Consume conditional budget and start rule cooldown once per rule activation
    input.budgets.conditionalRemaining -= 1;
    nextCooldowns[rule.id] = Math.max(0, rule.cooldownSeconds);

    const actions = resolveRuleActions(rule);
    const fanOutCap = Math.min(
      MAX_SIBLINGS_PER_RULE,
      Math.max(1, rule.maxFanOut ?? MAX_SIBLINGS_PER_RULE),
    );

    for (let i = 0; i < actions.length; i += 1) {
      const action = actions[i];
      if (!action) continue;

      if (i >= fanOutCap) {
        recordRejection(rejections, input.traceBuffer, eventBuffer, {
          actorId,
          castId: input.castId,
          depth,
          event: normEvent,
          origin: fallbackOrigin,
          parentEventId: input.parentEventId,
          rejectedReason: "fanout-cap-exceeded",
          ruleId: rule.id,
          team,
          tick: input.tick,
        });
        break;
      }

      const originMode = action.originMode ?? rule.originMode ?? "caster";
      const targetMode = action.targetMode ?? rule.targetMode ?? "hit-target";
      const resolvedOrigin = resolveTriggerChildOrigin(originMode, {
        casterOrigin: input.context.casterOrigin,
        companionOrigin: input.context.companionOrigin,
        impactPoint: input.context.impactPoint,
        origin: input.context.origin,
        victimOrigin: input.context.victimOrigin,
      });
      const targetIds = selectTriggerTargets(
        targetMode,
        resolvedOrigin.origin,
        input.context,
        action.radius,
      );
      const isPayload = Boolean(action.isPayload);

      // Delayed sibling effect retains full lineage + depth (`depth + 1`)
      if (action.delaySeconds !== undefined && action.delaySeconds > 0) {
        if (pendingDelayed.length >= MAX_PENDING_DELAYED_TRIGGERS) {
          recordRejection(rejections, input.traceBuffer, eventBuffer, {
            actorId,
            castId: input.castId,
            depth,
            event: normEvent,
            origin: resolvedOrigin.origin,
            parentEventId: input.parentEventId,
            rejectedReason: "pending-queue-full",
            ruleId: rule.id,
            team,
            tick: input.tick,
          });
          continue;
        }
        pendingDelayed.push({
          actorId,
          canChain: rule.canChain,
          castId: input.castId,
          damageRatio: action.damageRatio ?? 1,
          depth: depth + 1,
          effectId: action.effectId,
          event: normEvent,
          isPayload,
          maxLifetimeSeconds: DEFAULT_DELAYED_MAX_LIFETIME_SECONDS,
          origin: resolvedOrigin.origin,
          originMode,
          parentEventId: input.parentEventId,
          radius: action.radius,
          remainingSeconds: action.delaySeconds,
          ruleId: rule.id,
          sourceKind: rule.sourceKind,
          targetIds,
          targetMode,
          team,
        });
        appendTriggerTrace(input.traceBuffer, {
          castId: input.castId,
          depth: depth + 1,
          effectId: action.effectId,
          event: normEvent,
          outcome: "queued-delayed",
          parentEventId: input.parentEventId,
          ruleId: rule.id,
          tick: input.tick,
        });
        continue;
      }

      // Payload actions consume the shared tick-level payload budget
      if (isPayload) {
        if (input.budgets.payloadRemaining <= 0) {
          recordRejection(rejections, input.traceBuffer, eventBuffer, {
            actorId,
            castId: input.castId,
            depth,
            event: normEvent,
            origin: resolvedOrigin.origin,
            parentEventId: input.parentEventId,
            rejectedReason: "payload-budget-exhausted",
            ruleId: rule.id,
            team,
            tick: input.tick,
          });
          continue;
        }
        input.budgets.payloadRemaining -= 1;
      }

      let emittedEventId = `trig-${input.tick}-${rule.id}-${i}`;
      if (eventBuffer) {
        const domainEv = emitDomainEvent(eventBuffer, {
          actorId,
          castId: input.castId,
          depth,
          kind: isPayload ? "payload-fired" : "trigger-fired",
          nodeId: rule.id,
          origin: resolvedOrigin.origin,
          originEntityKind:
            resolvedOrigin.resolvedFrom === "companion"
              ? "companion"
              : resolvedOrigin.resolvedFrom === "impact-point"
                ? "projectile"
                : "player",
          parentEventId: input.parentEventId,
          tags: [
            `event:${normEvent}`,
            `effect:${action.effectId}`,
            `origin:${originMode}`,
          ],
          targetId: targetIds[0],
          team,
        });
        emittedEventId = domainEv.eventId;
      }

      activations.push({
        actorId,
        castId: input.castId,
        damageRatio: action.damageRatio ?? 1,
        depth,
        effectId: action.effectId,
        event: normEvent,
        eventId: emittedEventId,
        fallbackOriginUsed: resolvedOrigin.fallbackUsed,
        isPayload,
        origin: resolvedOrigin.origin,
        originMode,
        parentEventId: input.parentEventId,
        radius: action.radius,
        resolvedOriginFrom: resolvedOrigin.resolvedFrom,
        ruleId: rule.id,
        sourceKind: rule.sourceKind,
        targetIds,
        targetMode,
        team,
      });

      appendTriggerTrace(input.traceBuffer, {
        castId: input.castId,
        depth,
        effectId: action.effectId,
        event: normEvent,
        outcome: "fired",
        parentEventId: input.parentEventId,
        ruleId: rule.id,
        tick: input.tick,
      });
    }
  }

  return {
    activations,
    cooldowns: nextCooldowns,
    nextDepth: depth + 1,
    pendingDelayed,
    rejections,
  };
}

/**
 * Dispatches one of the 5 distinct projectile lifecycle hooks through the
 * unified trigger engine while preserving distinct event semantics.
 * @param hook - Projectile hook (`on-spawn`, `on-impact`, `on-expire`, `on-return`, `on-bounce`)
 * @param input - Shared dispatch inputs excluding `event`
 * @param eventBuffer - Optional coordinator `DomainEventBuffer`
 * @returns Unified trigger dispatch result
 */
export function dispatchProjectileHook(
  hook: ProjectileHookEventAlias,
  input: Omit<UnifiedTriggerDispatchInput, "event">,
  eventBuffer?: DomainEventBuffer,
): UnifiedTriggerDispatchResult {
  const canonical: TriggerEventKind = PAYLOAD_HOOK_TO_TRIGGER_EVENT[hook];
  return dispatchUnifiedTriggerEvent(
    { ...input, event: canonical },
    eventBuffer,
  );
}

/**
 * Maps a legacy passive trigger or cooldown refund hook into the unified
 * dispatcher exactly once (never double-firing aliases like `on-kill` + `on-enemy-kill`).
 * @param legacyEvent - Legacy `TriggerCondition` or `CooldownRefundEvent`
 * @param input - Shared dispatch inputs excluding `event`
 * @param eventBuffer - Optional coordinator `DomainEventBuffer`
 * @returns Unified trigger dispatch result
 */
export function dispatchLegacyTriggerEvent(
  legacyEvent: LegacyTriggerEventKind,
  input: Omit<UnifiedTriggerDispatchInput, "event">,
  eventBuffer?: DomainEventBuffer,
): UnifiedTriggerDispatchResult {
  const canonical = normalizeTriggerEvent(legacyEvent);
  return dispatchUnifiedTriggerEvent(
    { ...input, event: canonical },
    eventBuffer,
  );
}

/**
 * Advances pending delayed triggers by `dtSeconds`, expires entries past
 * `maxLifetimeSeconds`, and fires ready entries under the CURRENT tick's shared
 * `TickActivationBudgets` while preserving carried lineage and `depth`.
 * @param pendingQueue - Currently queued delayed triggers
 * @param dtSeconds - Elapsed simulation step in seconds
 * @param budgets - Current tick's shared activation budgets
 * @param tick - Current simulation tick number
 * @param traceBuffer - Optional bounded trace buffer
 * @param eventBuffer - Optional coordinator `DomainEventBuffer`
 * @returns Fired activations, remaining queued items, expired count, and rejections
 */
export function stepDelayedTriggers(
  pendingQueue: readonly PendingDelayedTrigger[],
  dtSeconds: number,
  budgets: TickActivationBudgets,
  tick: number,
  traceBuffer?: TriggerTraceBuffer,
  eventBuffer?: DomainEventBuffer,
): {
  activations: FiredTriggerActivation[];
  expiredCount: number;
  pendingDelayed: PendingDelayedTrigger[];
  rejections: TriggerRejectionRecord[];
} {
  const dt = Number.isFinite(dtSeconds) ? Math.max(0, dtSeconds) : 0;
  const activations: FiredTriggerActivation[] = [];
  const pendingDelayed: PendingDelayedTrigger[] = [];
  const rejections: TriggerRejectionRecord[] = [];
  let expiredCount = 0;

  for (const item of pendingQueue) {
    const nextLifetime = item.maxLifetimeSeconds - dt;
    if (nextLifetime <= 0) {
      expiredCount += 1;
      continue;
    }
    const nextRemaining = item.remainingSeconds - dt;
    if (nextRemaining > 0) {
      pendingDelayed.push({
        ...item,
        maxLifetimeSeconds: nextLifetime,
        remainingSeconds: nextRemaining,
      });
      continue;
    }

    // Ready to fire: enforce carried depth and shared tick budgets
    if (item.depth >= budgets.maxDepth) {
      recordRejection(rejections, traceBuffer, eventBuffer, {
        actorId: item.actorId,
        castId: item.castId,
        depth: item.depth,
        event: item.event,
        origin: item.origin,
        parentEventId: item.parentEventId,
        rejectedReason: "max-depth-exceeded",
        ruleId: item.ruleId,
        team: item.team,
        tick,
      });
      continue;
    }
    if (item.isPayload) {
      if (budgets.payloadRemaining <= 0) {
        recordRejection(rejections, traceBuffer, eventBuffer, {
          actorId: item.actorId,
          castId: item.castId,
          depth: item.depth,
          event: item.event,
          origin: item.origin,
          parentEventId: item.parentEventId,
          rejectedReason: "payload-budget-exhausted",
          ruleId: item.ruleId,
          team: item.team,
          tick,
        });
        continue;
      }
      budgets.payloadRemaining -= 1;
    } else {
      if (budgets.conditionalRemaining <= 0) {
        recordRejection(rejections, traceBuffer, eventBuffer, {
          actorId: item.actorId,
          castId: item.castId,
          depth: item.depth,
          event: item.event,
          origin: item.origin,
          parentEventId: item.parentEventId,
          rejectedReason: "conditional-budget-exhausted",
          ruleId: item.ruleId,
          team: item.team,
          tick,
        });
        continue;
      }
      budgets.conditionalRemaining -= 1;
    }

    let eventId = `delayed-${tick}-${item.ruleId}-${activations.length}`;
    if (eventBuffer) {
      const domainEv = emitDomainEvent(eventBuffer, {
        actorId: item.actorId,
        castId: item.castId,
        depth: item.depth,
        kind: item.isPayload ? "payload-fired" : "trigger-fired",
        nodeId: item.ruleId,
        origin: { ...item.origin },
        originEntityKind:
          item.originMode === "companion"
            ? "companion"
            : item.originMode === "impact-point"
              ? "projectile"
              : "player",
        parentEventId: item.parentEventId,
        tags: [
          "delayed",
          `event:${item.event}`,
          `effect:${item.effectId}`,
          `origin:${item.originMode}`,
        ],
        targetId: item.targetIds[0],
        team: item.team,
      });
      eventId = domainEv.eventId;
    }

    activations.push({
      actorId: item.actorId,
      castId: item.castId,
      damageRatio: item.damageRatio,
      depth: item.depth,
      effectId: item.effectId,
      event: item.event,
      eventId,
      fallbackOriginUsed: false,
      isPayload: item.isPayload,
      origin: { ...item.origin },
      originMode: item.originMode,
      parentEventId: item.parentEventId,
      radius: item.radius,
      resolvedOriginFrom: item.originMode,
      ruleId: item.ruleId,
      sourceKind: item.sourceKind,
      targetIds: [...item.targetIds],
      targetMode: item.targetMode,
      team: item.team,
    });

    appendTriggerTrace(traceBuffer, {
      castId: item.castId,
      depth: item.depth,
      effectId: item.effectId,
      event: item.event,
      outcome: "fired",
      parentEventId: item.parentEventId,
      ruleId: item.ruleId,
      tick,
    });
  }

  return { activations, expiredCount, pendingDelayed, rejections };
}

/**
 * Guarantees primary hit delivery even when secondary conditional, payload,
 * or visual-cue budgets are completely exhausted.
 * @param applyPrimaryHit - Synchronous pure function resolving the primary hit
 * @param secondaryInput - Trigger dispatch input for secondary reactions/procs
 * @param currentVisualCueCount - Current number of active visual cues
 * @param eventBuffer - Optional coordinator `DomainEventBuffer`
 * @returns Primary hit value marked `primaryHitApplied: true` plus secondary dispatch result
 */
export function dispatchPrimaryHitWithSecondaries<TPrimaryHit>(
  applyPrimaryHit: () => TPrimaryHit,
  secondaryInput: UnifiedTriggerDispatchInput,
  currentVisualCueCount: number,
  eventBuffer?: DomainEventBuffer,
): PrimaryHitProtectionResult<TPrimaryHit> {
  // Primary hit ALWAYS runs first and is NEVER gated by secondary/cue budgets
  const primaryHit = applyPrimaryHit();
  const secondaryDispatch = dispatchUnifiedTriggerEvent(
    secondaryInput,
    eventBuffer,
  );
  const visualCueSkippedReason =
    currentVisualCueCount >= secondaryInput.budgets.maxVisualCues
      ? "visual-cue-budget-exhausted"
      : undefined;

  return {
    primaryHit,
    primaryHitApplied: true,
    secondaryDispatch,
    visualCueSkippedReason,
  };
}
