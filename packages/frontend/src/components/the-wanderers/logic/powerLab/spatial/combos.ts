import {
  applyGravityPull,
  type ComboActionKind,
  type ComboFieldElement,
  createSpatialEntity,
  evaluateFieldCombo,
  type FieldComboOutcome,
  type SpatialEntity,
} from "../../spatialFields";
import type { GridPoint } from "../../wandererSimulation";
import type { PowerVisualCue, WanderersDomainEventKind } from "../types";

/** Target entity snapshot consumed by combo field execution. */
export interface ComboTargetSnapshot {
  id: string;
  position: GridPoint;
  team?: "enemy" | "neutral" | "player";
}

/** Ally snapshot consumed by healing combo field execution. */
export interface ComboAllySnapshot {
  hp: number;
  id: string;
  maxHp: number;
  position: GridPoint;
}

/** Concrete input payload for executing one of the 21 field combo interactions. */
export interface FieldComboExecutionInput {
  actorId: string;
  allies?: readonly ComboAllySnapshot[];
  baseDamage?: number;
  chainRadius?: number;
  direction?: GridPoint;
  dtSeconds?: number;
  position: GridPoint;
  projectilePierce?: number;
  pullRadius?: number;
  pullSpeed?: number;
  targets?: readonly ComboTargetSnapshot[];
}

/** Concrete chained secondary target struck by lightning combo outcomes. */
export interface FieldComboChainHit {
  damage: number;
  targetId: string;
}

/** Concrete pulled target position produced by gravity combo outcomes. */
export interface FieldComboPullEffect {
  from: GridPoint;
  targetId: string;
  to: GridPoint;
}

/** Concrete gameplay execution result for one of the 7x3 = 21 combo field pairs. */
export interface FieldComboExecutionResult {
  action: ComboActionKind;
  appliedStatus?: string;
  chainHits: FieldComboChainHit[];
  comboId: string;
  damageBonusRatio: number;
  element: ComboFieldElement;
  eventSummary: string;
  events: Array<{
    kind: WanderersDomainEventKind;
    tags: string[];
    targetId?: string;
  }>;
  grantsHoming: boolean;
  grantsStealth: boolean;
  healApplied: number;
  healedTargetIds: string[];
  modifiedDamage: number;
  outcome: FieldComboOutcome;
  pierceBonus: number;
  pulledTargets: FieldComboPullEffect[];
  spawnedTrail?: SpatialEntity;
  statusTargetIds: string[];
  stealthDurationSeconds: number;
  visualCues: Array<Omit<PowerVisualCue, "id">>;
}

const ELEMENT_COLORS: Record<ComboFieldElement, string> = {
  fire: "#f97316",
  frost: "#38bdf8",
  gravity: "#6366f1",
  healing: "#22c55e",
  lightning: "#facc15",
  poison: "#84cc16",
  shadow: "#6b21a8",
};

const DEFAULT_STEALTH_SECONDS = 1.5;
const DEFAULT_CHAIN_RADIUS = 4.2;
const DEFAULT_CHAIN_DAMAGE_RATIO = 0.65;
const DEFAULT_PULL_RADIUS = 4.5;
const DEFAULT_PULL_SPEED = 4.5;
const DEFAULT_TRAIL_DURATION = 2.5;
const DEFAULT_TRAIL_RADIUS = 1.3;

/**
 * Executes the concrete gameplay outcome for any `(ComboFieldElement, ComboActionKind)`
 * pair in the 7x3 = 21 combo matrix, returning tangible stat modifications, status
 * applications, heals, stealth duration, homing flags, pierce bonuses, pulls, chain arcs,
 * spawned dodge trails, visual cues, and domain event payloads.
 * @param element - Elemental field kind
 * @param action - Action interacting with the field (`dodge`, `melee`, `projectile`)
 * @param input - Spatial context, actor, base damage, allies, and nearby targets
 * @returns Concrete gameplay outcome ready for runtime application
 */
export function executeFieldComboOutcome(
  element: ComboFieldElement,
  action: ComboActionKind,
  input: FieldComboExecutionInput,
): FieldComboExecutionResult {
  const outcome = evaluateFieldCombo(element, action);
  const color = ELEMENT_COLORS[element];
  const baseDamage = Math.max(0, input.baseDamage ?? 20);
  const damageBonusRatio = outcome.damageBonusRatio ?? 0;
  const modifiedDamage = Math.round(baseDamage * (1 + damageBonusRatio));
  const pierceBonus = outcome.pierceBonus ?? 0;
  const targets = input.targets ?? [];
  const allies = input.allies ?? [];
  const enemyTargets = targets.filter((t) => t.team !== "player");
  const events: FieldComboExecutionResult["events"] = [
    {
      kind: "field-combo",
      tags: ["field-combo", `field-combo:${element}:${action}`, outcome.id],
      targetId: input.actorId,
    },
  ];
  const visualCues: Array<Omit<PowerVisualCue, "id">> = [
    {
      color,
      durationSeconds: 0.4,
      kind: "reaction-pop",
      label: outcome.label,
      layer: "hit",
      origin: { ...input.position },
      radius: 0.9,
      remainingSeconds: 0.4,
    },
  ];

  // Status application
  const appliedStatus = outcome.statusKind;
  const statusTargetIds =
    appliedStatus && enemyTargets.length > 0
      ? enemyTargets.map((t) => t.id)
      : [];
  if (appliedStatus) {
    for (const targetId of statusTargetIds) {
      events.push({
        kind: "status-applied",
        tags: [appliedStatus, outcome.id],
        targetId,
      });
    }
  }

  // Dodge trails (fire, frost, gravity, lightning, poison)
  let spawnedTrail: SpatialEntity | undefined;
  if (outcome.leavesTrail) {
    spawnedTrail = createSpatialEntity(
      "elemental-field",
      `trail-${outcome.id}-${input.actorId}`,
      { ...input.position },
      {
        color,
        damage: Math.max(1, Math.round(modifiedDamage * 0.35)),
        durationSeconds: DEFAULT_TRAIL_DURATION,
        fieldElement: element,
        radius: DEFAULT_TRAIL_RADIUS,
        team: "player",
      },
    );
    visualCues.push({
      color,
      durationSeconds: DEFAULT_TRAIL_DURATION,
      kind: "trail-segment",
      label: outcome.label,
      layer: "trail",
      origin: { ...input.position },
      radius: DEFAULT_TRAIL_RADIUS,
      remainingSeconds: DEFAULT_TRAIL_DURATION,
    });
  }

  // Gravity pulls (dodge vacuum wake, melee pulling strike, projectile homing pull)
  const pulledTargets: FieldComboPullEffect[] = [];
  const grantsHoming = Boolean(outcome.pullsTargets && action === "projectile");
  if (outcome.pullsTargets) {
    const pullRadius = input.pullRadius ?? DEFAULT_PULL_RADIUS;
    const pullSpeed = input.pullSpeed ?? DEFAULT_PULL_SPEED;
    const pullDt = Math.max(0.05, input.dtSeconds ?? 0.25);
    for (const target of enemyTargets) {
      const nextPos = applyGravityPull(
        target.position,
        input.position,
        pullRadius,
        pullSpeed,
        pullDt,
      );
      if (nextPos.x !== target.position.x || nextPos.y !== target.position.y) {
        pulledTargets.push({
          from: { ...target.position },
          targetId: target.id,
          to: nextPos,
        });
      }
    }
  }

  // Healing outcomes (healing + dodge/melee/projectile)
  let healApplied = 0;
  const healedTargetIds: string[] = [];
  if (outcome.healAmount && outcome.healAmount > 0) {
    if (action === "melee") {
      healApplied = outcome.healAmount;
      healedTargetIds.push(input.actorId);
    } else if (allies.length > 0) {
      for (const ally of allies) {
        if (ally.hp < ally.maxHp) {
          healedTargetIds.push(ally.id);
        }
      }
      if (healedTargetIds.length === 0) {
        healedTargetIds.push(allies[0]?.id ?? input.actorId);
      }
      healApplied = outcome.healAmount * healedTargetIds.length;
    } else {
      healApplied = outcome.healAmount;
      healedTargetIds.push(input.actorId);
    }
    events.push({
      kind: "actor-healed",
      tags: ["heal", outcome.id],
      targetId: healedTargetIds[0],
    });
  }

  // Lightning chain outcomes (lightning + melee/projectile)
  const chainHits: FieldComboChainHit[] = [];
  if (outcome.chains && enemyTargets.length > 0) {
    const chainRadius = input.chainRadius ?? DEFAULT_CHAIN_RADIUS;
    const chainDamage = Math.max(
      1,
      Math.round(modifiedDamage * DEFAULT_CHAIN_DAMAGE_RATIO),
    );
    for (const target of enemyTargets) {
      const dist = Math.hypot(
        target.position.x - input.position.x,
        target.position.y - input.position.y,
      );
      if (dist <= chainRadius) {
        chainHits.push({ damage: chainDamage, targetId: target.id });
        visualCues.push({
          color,
          durationSeconds: 0.25,
          kind: "conduct-arc",
          label: outcome.label,
          layer: "hit",
          origin: { ...input.position },
          remainingSeconds: 0.25,
          target: { ...target.position },
        });
      }
    }
  }

  // Shadow stealth outcome (shadow + dodge)
  const grantsStealth = Boolean(outcome.grantsStealth);
  const stealthDurationSeconds = grantsStealth ? DEFAULT_STEALTH_SECONDS : 0;
  if (grantsStealth) {
    events.push({
      kind: "status-applied",
      tags: ["stealth", outcome.id],
      targetId: input.actorId,
    });
  }

  return {
    action,
    appliedStatus,
    chainHits,
    comboId: outcome.id,
    damageBonusRatio,
    element,
    eventSummary: outcome.effectSummary,
    events,
    grantsHoming,
    grantsStealth,
    healApplied,
    healedTargetIds,
    modifiedDamage,
    outcome,
    pierceBonus,
    pulledTargets,
    spawnedTrail,
    statusTargetIds,
    stealthDurationSeconds,
    visualCues,
  };
}
