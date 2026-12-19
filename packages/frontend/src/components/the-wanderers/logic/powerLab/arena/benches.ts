import {
  type ComboActionKind,
  type ComboFieldElement,
  evaluateFieldCombo,
  FIELD_COMBO_MATRIX,
  SPATIAL_ENTITY_CATALOG,
} from "../../spatialFields";
import {
  type ActiveExtendedStatus,
  applyExtendedStatus,
  ELEMENTAL_REACTIONS,
  type ElementalReactionId,
  type ExtendedStatusId,
  type ReactionTriggerEvent,
  STATUS_CATALOG,
} from "../../statusReactions";
import { executeFieldComboOutcome } from "../spatial/combos";
import {
  ELEMENTAL_REACTION_SPECS,
  resolveReactionGameplayOutcomes,
} from "../statuses/reactions";
import type {
  FieldComboBenchRequest,
  FieldComboBenchResult,
  ReactionBenchInput,
  ReactionBenchOrder,
  ReactionBenchRequest,
  ReactionBenchRequirement,
  ReactionBenchResult,
  ReactionBenchStepTrace,
  ReactionBenchTargetGroup,
  ReactionBenchTargetInput,
  ReactionBenchTargetResult,
} from "./types";

/** All 7 canonical combo field elements in stable matrix order. */
export const FIELD_COMBO_ELEMENTS: readonly ComboFieldElement[] = [
  "fire",
  "frost",
  "gravity",
  "healing",
  "lightning",
  "poison",
  "shadow",
];

/** All 3 canonical combo actions in stable matrix order. */
export const FIELD_COMBO_ACTIONS: readonly ComboActionKind[] = [
  "projectile",
  "melee",
  "dodge",
];

const REACTION_EVENTS = new Set<string>([
  "crit",
  "heavy-melee",
  "knockback",
  "projectile",
]);

function isStatusId(value: ReactionBenchInput): value is ExtendedStatusId {
  return value in STATUS_CATALOG;
}

function isReactionEvent(
  value: ReactionBenchInput,
): value is ReactionTriggerEvent {
  return REACTION_EVENTS.has(value);
}

function resolveTargetGroup(
  group: ReactionBenchTargetGroup,
  customTargets?: readonly ReactionBenchTargetInput[],
): ReactionBenchTargetInput[] {
  if (group === "custom" && customTargets && customTargets.length > 0) {
    return customTargets.map((t) => ({
      ...t,
      immuneStatuses: t.immuneStatuses ? [...t.immuneStatuses] : undefined,
      initialStatuses: t.initialStatuses ? [...t.initialStatuses] : undefined,
      position: { ...t.position },
    }));
  }
  switch (group) {
    case "pair":
      return [
        { hp: 160, id: "bench-target-1", position: { x: 0, y: 0 } },
        {
          hp: 160,
          id: "bench-target-2",
          initialStatuses: ["wet"],
          position: { x: 2.2, y: 0 },
        },
      ];
    case "triad":
      return [
        { hp: 160, id: "bench-target-1", position: { x: 0, y: 0 } },
        {
          hp: 160,
          id: "bench-target-2",
          initialStatuses: ["wet"],
          position: { x: 2.1, y: 1.1 },
        },
        {
          hp: 160,
          id: "bench-target-3",
          initialStatuses: ["wet"],
          position: { x: 2.1, y: -1.1 },
        },
      ];
    case "mixed-control":
      return [
        { hp: 160, id: "bench-target-1", position: { x: 0, y: 0 } },
        {
          hp: 160,
          id: "bench-target-2",
          initialStatuses: ["wet"],
          position: { x: 2.2, y: 0.9 },
        },
        {
          hp: 160,
          id: "bench-dry-control",
          position: { x: 2.2, y: -0.9 },
        },
        {
          hp: 160,
          id: "bench-immune-control",
          immuneStatuses: ["wet", "shock", "burn", "chill", "freeze", "stun"],
          position: { x: 1.5, y: 2.1 },
        },
      ];
    default:
      return [{ hp: 160, id: "bench-target-1", position: { x: 0, y: 0 } }];
  }
}

function resolveAppliedSequence(
  first: ReactionBenchInput,
  firstStacks: number,
  second: ReactionBenchInput | undefined,
  secondStacks: number,
  order: ReactionBenchOrder,
  mode: NonNullable<ReactionBenchRequest["mode"]>,
): Array<{ input: ReactionBenchInput; stacks: number }> {
  const entryA = { input: first, stacks: firstStacks };
  const pair: Array<{ input: ReactionBenchInput; stacks: number }> =
    second === undefined
      ? [entryA]
      : order === "b-then-a"
        ? [{ input: second, stacks: secondStacks }, entryA]
        : [entryA, { input: second, stacks: secondStacks }];

  const firstEntry = pair[0] ?? entryA;
  if (mode === "step-first") return [firstEntry];
  if (mode === "step-second") return [pair[1] ?? firstEntry];
  return pair;
}

function buildReactionRequirements(
  inputs: readonly ReactionBenchInput[],
  triggeredIds: ReadonlySet<ElementalReactionId>,
): ReactionBenchRequirement[] {
  const inputSet = new Set<string>(inputs);
  const requirements: ReactionBenchRequirement[] = [];

  for (const def of ELEMENTAL_REACTIONS) {
    const spec = ELEMENTAL_REACTION_SPECS[def.id];
    const hasPrimary = inputSet.has(def.primary);
    const hasSecondary = inputSet.has(def.secondary);
    if (!hasPrimary && !hasSecondary) continue;

    let missingRequirement: string | undefined;
    if (!triggeredIds.has(def.id)) {
      if (!hasPrimary) {
        missingRequirement = `Requires ${def.primary}`;
      } else if (!hasSecondary) {
        missingRequirement = def.requiresEvent
          ? `Requires event '${def.requiresEvent}'`
          : `Requires ${def.secondary}`;
      } else if (!def.symmetric) {
        missingRequirement = `Apply ${def.primary} before ${def.secondary}`;
      }
    }

    requirements.push({
      consumePrimary: spec.consumePrimary,
      consumeSecondary: spec.consumeSecondary,
      effectSummary: def.effectSummary,
      id: def.id,
      label: def.label,
      missingRequirement,
      primary: def.primary,
      requiresEvent: def.requiresEvent,
      satisfied: triggeredIds.has(def.id),
      secondary: def.secondary,
      symmetric: def.symmetric,
    });
  }

  return requirements.sort((a, b) => Number(b.satisfied) - Number(a.satisfied));
}

/**
 * Interactive Reaction Bench: tests any pair of statuses, `"mark"`, or combat
 * events (`heavy-melee`, `crit`, `knockback`, `projectile`), respecting authored
 * application order, stack counts, target group, resistance, and status immunity.
 * Reuses `resolveReactionGameplayOutcomes` directly so math matches live combat.
 *
 * @param request - Reaction bench configuration
 * @returns Full trace of requirements, consumption, immunities, remaining statuses, and damage
 */
export function runReactionBench(
  request: ReactionBenchRequest,
): ReactionBenchResult {
  const order: ReactionBenchOrder = request.order ?? "a-then-b";
  const mode = request.mode ?? "play-chain";
  const baseAttack = Math.max(1, request.baseAttack ?? 24);
  const firstStacks = Math.max(1, Math.floor(request.firstStacks ?? 1));
  const secondStacks = Math.max(1, Math.floor(request.secondStacks ?? 1));
  const targetDefs = resolveTargetGroup(
    request.targetGroup ?? "single",
    request.customTargets,
  );

  // Build mutable working target state (pure/local to this call)
  const workingTargets = targetDefs.map((t) => {
    let statuses: ActiveExtendedStatus[] = [];
    for (const s of t.initialStatuses ?? []) {
      if (!(t.immuneStatuses ?? []).includes(s)) {
        statuses = applyExtendedStatus(statuses, s);
      }
    }
    const initialHp = Math.max(1, t.hp ?? 160);
    return {
      blockedStatuses: [] as ExtendedStatusId[],
      consumedStatuses: [] as ExtendedStatusId[],
      damageResistance: Math.max(-1, Math.min(1, t.damageResistance ?? 0)),
      hasMarks: Boolean(t.hasMarks),
      hp: initialHp,
      id: t.id,
      immuneStatuses: new Set<ExtendedStatusId>(t.immuneStatuses ?? []),
      initialHp,
      position: { ...t.position },
      statuses,
      totalDamage: 0,
    };
  });

  const sequence = resolveAppliedSequence(
    request.first,
    firstStacks,
    request.second,
    secondStacks,
    order,
    mode,
  );

  const steps: ReactionBenchStepTrace[] = [];
  const immunityBlocks: Array<{
    statusId: ExtendedStatusId;
    targetId: string;
  }> = [];
  const triggeredIds = new Set<ElementalReactionId>();
  const globalConsumed = new Set<ExtendedStatusId>();
  let totalDamage = 0;

  const primaryTarget = workingTargets[0];
  if (primaryTarget) {
    sequence.forEach((entry, stepIndex) => {
      const incoming = entry.input;

      // Check status immunity on primary target
      if (isStatusId(incoming) && primaryTarget.immuneStatuses.has(incoming)) {
        primaryTarget.blockedStatuses.push(incoming);
        immunityBlocks.push({
          statusId: incoming,
          targetId: primaryTarget.id,
        });
        steps.push({
          appliedInput: incoming,
          blockedByImmunity: true,
          consumedIds: [],
          damageDealt: 0,
          remainingStatuses: primaryTarget.statuses.map((s) => ({ ...s })),
          stepIndex,
          targetId: primaryTarget.id,
          triggeredReactions: [],
        });
        return;
      }

      // If input is "mark", arm marks directly before checking reaction
      if (incoming === "mark") {
        primaryTarget.hasMarks = true;
      }

      const nearbyPeers = workingTargets.slice(1).map((peer) => ({
        health: peer.hp,
        id: peer.id,
        position: { ...peer.position },
        statuses: peer.statuses,
      }));

      const reactionOutcome = resolveReactionGameplayOutcomes({
        baseAttack,
        incoming,
        marks: primaryTarget.hasMarks
          ? [
              {
                damageScalePerStack: 0.5,
                kind: "ink-mark",
                maxStacks: 5,
                remainingSeconds: 6,
                stacks: entry.stacks,
              },
            ]
          : [],
        nearbyPeers,
        origin: primaryTarget.position,
        statuses: primaryTarget.statuses,
        targetId: primaryTarget.id,
      });

      const stepConsumed: ExtendedStatusId[] = [];
      let stepDamage = 0;
      let grantedStatus: ExtendedStatusId | undefined;

      // Update primary statuses: start with remaining after consumption
      let nextStatuses = reactionOutcome.remainingStatuses.map((s) => ({
        ...s,
      }));
      const consumedSet = new Set<ExtendedStatusId>();

      for (const eff of reactionOutcome.effects) {
        triggeredIds.add(eff.reactionId);
        for (const cid of eff.consumedIds) {
          consumedSet.add(cid);
          stepConsumed.push(cid);
          globalConsumed.add(cid);
          primaryTarget.consumedStatuses.push(cid);
        }
        if (eff.consumedMarkStacks > 0) {
          primaryTarget.hasMarks = false;
        }
        if (eff.grantStatus) {
          if (primaryTarget.immuneStatuses.has(eff.grantStatus)) {
            primaryTarget.blockedStatuses.push(eff.grantStatus);
            immunityBlocks.push({
              statusId: eff.grantStatus,
              targetId: primaryTarget.id,
            });
          } else {
            grantedStatus = eff.grantStatus;
            nextStatuses = applyExtendedStatus(nextStatuses, eff.grantStatus, {
              durationSeconds: eff.grantStatusDurationSeconds,
            });
          }
        }
        const effectivePrimaryDmg = Math.max(
          0,
          Math.round(eff.burstDamage * (1 - primaryTarget.damageResistance)),
        );
        stepDamage += effectivePrimaryDmg;
        primaryTarget.totalDamage += effectivePrimaryDmg;
        primaryTarget.hp = Math.max(0, primaryTarget.hp - effectivePrimaryDmg);

        // Apply secondary/chain/splash damage to nearby peers
        for (const chainHit of eff.chainTargets) {
          const peer = workingTargets.find((t) => t.id === chainHit.enemyId);
          if (!peer) continue;
          const peerDmg = Math.max(
            0,
            Math.round(chainHit.damage * (1 - peer.damageResistance)),
          );
          stepDamage += peerDmg;
          peer.totalDamage += peerDmg;
          peer.hp = Math.max(0, peer.hp - peerDmg);
        }

        // Apply spread status (e.g. ignite -> burn, steam -> blind, wildfire -> burn)
        for (const spread of eff.spreadTargets) {
          const peer = workingTargets.find((t) => t.id === spread.enemyId);
          if (!peer) continue;
          if (peer.immuneStatuses.has(spread.statusId)) {
            peer.blockedStatuses.push(spread.statusId);
            immunityBlocks.push({
              statusId: spread.statusId,
              targetId: peer.id,
            });
            continue;
          }
          peer.statuses = applyExtendedStatus(peer.statuses, spread.statusId, {
            durationSeconds: spread.durationSeconds,
          });
        }
      }

      // Apply the incoming status itself unless it was immediately consumed by a reaction
      if (isStatusId(incoming) && !consumedSet.has(incoming)) {
        nextStatuses = applyExtendedStatus(nextStatuses, incoming, {
          stacks: entry.stacks,
        });
      }

      // Ignore reaction events if they're pure events (already handled above)
      if (isReactionEvent(incoming) && reactionOutcome.effects.length === 0) {
        // Event fired with no matching prerequisite reaction
      }

      primaryTarget.statuses = nextStatuses;
      totalDamage += stepDamage;

      steps.push({
        appliedInput: incoming,
        blockedByImmunity: false,
        consumedIds: stepConsumed,
        damageDealt: stepDamage,
        grantedStatus,
        remainingStatuses: nextStatuses.map((s) => ({ ...s })),
        stepIndex,
        targetId: primaryTarget.id,
        triggeredReactions: reactionOutcome.effects,
      });
    });
  }

  const allInputs = sequence.map((s) => s.input);
  const requirements = buildReactionRequirements(
    request.second !== undefined
      ? [request.first, request.second]
      : [request.first],
    triggeredIds,
  );

  const targets: ReactionBenchTargetResult[] = workingTargets.map((t) => ({
    blockedStatuses: [...t.blockedStatuses],
    consumedStatuses: [...t.consumedStatuses],
    damageResistance: t.damageResistance,
    finalHp: t.hp,
    initialHp: t.initialHp,
    remainingStatuses: t.statuses.map((s) => ({ ...s })),
    targetId: t.id,
    totalDamage: t.totalDamage,
  }));

  return {
    appliedOrder: allInputs,
    consumedStatuses: Array.from(globalConsumed),
    immunityBlocks,
    mode,
    requirements,
    steps,
    targets,
    totalDamage,
    triggeredReactionIds: Array.from(triggeredIds),
  };
}

/**
 * Interactive Field Combo Bench: executes one `(element, action)` pair from
 * the full 7 × 3 = 21 combo matrix using the real `executeFieldComboOutcome`
 * engine (fire/frost/gravity/healing/lightning/poison/shadow × projectile/melee/dodge).
 *
 * @param request - Field element, action, optional targets, allies, and base damage
 * @returns Full concrete combo outcome plus matrix metadata
 */
export function runFieldComboBench(
  request: FieldComboBenchRequest,
): FieldComboBenchResult {
  const position = request.position ?? { x: 0, y: 0 };
  const targets = request.targets ?? [
    { id: "field-target-1", position: { x: 1.8, y: 0 }, team: "enemy" },
    { id: "field-target-2", position: { x: 2.6, y: 1.1 }, team: "enemy" },
  ];
  const allies = request.allies ?? [
    { hp: 65, id: "field-ally-1", maxHp: 100, position: { x: -1.0, y: 0.6 } },
  ];
  const actorId = request.actorId ?? "player";
  const result = executeFieldComboOutcome(request.element, request.action, {
    actorId,
    allies,
    baseDamage: request.baseDamage ?? 24,
    position,
    targets,
  });
  const matrixOutcome = evaluateFieldCombo(request.element, request.action);
  const fieldMeta = SPATIAL_ENTITY_CATALOG["elemental-field"];
  return {
    ...result,
    fieldLabel: `${request.element} ${fieldMeta.label}`,
    matrixOutcome,
  };
}

/**
 * Returns all 21 (7 elements × 3 actions) evaluated Field Combo Bench results
 * for interactive matrix rendering and verification.
 *
 * @param baseDamage - Optional base damage scalar for matrix preview
 * @returns Array of 21 `FieldComboBenchResult` entries
 */
export function runFullFieldComboMatrix(
  baseDamage = 24,
): FieldComboBenchResult[] {
  const results: FieldComboBenchResult[] = [];
  for (const element of FIELD_COMBO_ELEMENTS) {
    for (const action of FIELD_COMBO_ACTIONS) {
      results.push(runFieldComboBench({ action, baseDamage, element }));
    }
  }
  return results;
}

/**
 * Reads the canonical matrix label/summary for one `(element, action)` cell.
 * @param element - Field element
 * @param action - Action kind
 * @returns Outcome metadata from `FIELD_COMBO_MATRIX`
 */
export function getFieldComboCell(
  element: ComboFieldElement,
  action: ComboActionKind,
) {
  return FIELD_COMBO_MATRIX[element][action];
}
