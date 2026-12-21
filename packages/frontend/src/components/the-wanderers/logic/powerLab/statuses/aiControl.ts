import { findNearestEntity, normalizeDir } from "../../combatUtils";
import {
  type ActiveExtendedStatus,
  computeGravityStatusPull,
  computeStatusModifiers,
  type ExtendedStatusId,
} from "../../statusReactions";
import type { GridPoint } from "../../wandererSimulation";
import type { CombatTeam, SeededRng } from "../types";

/**
 * Deterministic control precedence order used when multiple control statuses
 * overlap on the same entity (highest index = lowest priority).
 */
export const STATUS_LANE_CONTROL_PRECEDENCE: readonly ExtendedStatusId[] = [
  "petrified",
  "freeze",
  "stun",
  "suspension",
  "charm",
  "fear",
  "taunt",
  "confusion",
  "root",
  "silence",
  "blind",
  "gravity",
];

/** Candidate unit descriptor consumed by AI control target selection. */
export interface ControlTargetCandidate {
  health: number;
  id: string;
  position: GridPoint;
  team: CombatTeam;
}

/** Input context for resolving one enemy/actor AI control tick. */
export interface EnemyControlInput {
  actorId: string;
  actorPosition: GridPoint;
  actorTeam: CombatTeam;
  allUnits: readonly ControlTargetCandidate[];
  defaultTargetId?: string | null;
  gravityCenter?: GridPoint | null;
  rng?: SeededRng;
  statuses: readonly ActiveExtendedStatus[];
  taunterId?: string | null;
}

/** High-level AI targeting behavior chosen by the control adapter. */
export type ControlTargetMode =
  | "ally-target"
  | "default"
  | "erratic"
  | "flee"
  | "nearest-enemy"
  | "none"
  | "taunter";

/** Concrete AI decision produced by `evaluateEnemyControlDecision`. */
export interface EnemyControlDecision {
  actionBlocked: boolean;
  activeControlIds: ExtendedStatusId[];
  airborneHeightHint: number;
  blocksMovementAsObstacle: boolean;
  canAttack: boolean;
  canCastSpecial: boolean;
  canMove: boolean;
  effectiveTeam: CombatTeam;
  fleeSpeedMultiplier: number;
  gravityDisplacement: GridPoint;
  missChance: number;
  moveDirection: GridPoint;
  priorityControl: ExtendedStatusId | null;
  selectedTargetId: string | null;
  targetMode: ControlTargetMode;
}

function normalizeOrZero(dx: number, dy: number): GridPoint {
  return normalizeDir({ x: dx, y: dy }, { x: 0, y: 0 });
}

function findNearestCandidate(
  origin: GridPoint,
  candidates: readonly ControlTargetCandidate[],
): ControlTargetCandidate | null {
  return findNearestEntity(origin, candidates)?.entity ?? null;
}

/**
 * Evaluates real AI targeting, movement, team allegiance, obstacle, suspension,
 * silence, root, and accuracy control outcomes for all 11 control statuses
 * (`fear`, `charm`, `confusion`, `taunt`, `blind`, `silence`, `root`, `freeze`,
 * `suspension`, `gravity`, `petrified`) plus `stun`.
 * @param input - Actor position, statuses, candidate units, and optional RNG
 * @returns Concrete AI decision ready for enemy steering and attack logic
 */
export function evaluateEnemyControlDecision(
  input: EnemyControlInput,
): EnemyControlDecision {
  const active = input.statuses.filter(
    (s) => s.remainingSeconds > 0 && s.stacks > 0,
  );
  const activeIds = new Set(active.map((s) => s.id));
  const mods = computeStatusModifiers(active);

  const activeControlIds = STATUS_LANE_CONTROL_PRECEDENCE.filter((id) =>
    activeIds.has(id),
  );
  const priorityControl = activeControlIds[0] ?? null;

  const gravityStatus = active.find((s) => s.id === "gravity");
  const gravityOrigin =
    input.gravityCenter ?? gravityStatus?.sourcePosition ?? null;
  const gravityDisplacement =
    gravityStatus && gravityOrigin
      ? computeGravityStatusPull(
          input.actorPosition,
          gravityOrigin,
          Math.max(0.1, gravityStatus.magnitude),
        )
      : { x: 0, y: 0 };

  const blocksMovementAsObstacle = mods.isPetrified;
  const airborneHeightHint = mods.isSuspended ? 1.15 : 0;
  const missChance = Math.max(0, Math.min(1, 1 - mods.accuracyMultiplier));
  const actionBlocked = !mods.canAttack;

  // Hard action locks prevent all targeting & self-propelled movement
  if (actionBlocked) {
    return {
      actionBlocked: true,
      activeControlIds,
      airborneHeightHint,
      blocksMovementAsObstacle,
      canAttack: false,
      canCastSpecial: false,
      canMove: false,
      effectiveTeam: mods.isCharmed
        ? input.actorTeam === "enemy"
          ? "player"
          : "enemy"
        : input.actorTeam,
      fleeSpeedMultiplier: 1,
      gravityDisplacement: mods.isPetrified
        ? { x: 0, y: 0 }
        : gravityDisplacement,
      missChance,
      moveDirection: { x: 0, y: 0 },
      priorityControl,
      selectedTargetId: null,
      targetMode: "none",
    };
  }

  const effectiveTeam: CombatTeam = mods.isCharmed
    ? input.actorTeam === "enemy"
      ? "player"
      : "enemy"
    : input.actorTeam;

  const aliveOthers = input.allUnits.filter(
    (u) => u.id !== input.actorId && u.health > 0,
  );
  const opposingUnits = aliveOthers.filter((u) => u.team !== effectiveTeam);
  const sameTeamUnits = aliveOthers.filter((u) => u.team === effectiveTeam);

  let targetMode: ControlTargetMode = "default";
  let selectedTargetId: string | null = input.defaultTargetId ?? null;
  let moveDirection: GridPoint = { x: 0, y: 0 };
  let fleeSpeedMultiplier = 1;

  if (mods.isCharmed) {
    // Charm flips allegiance: unit now pursues and attacks former allies
    const nearestHostile = findNearestCandidate(
      input.actorPosition,
      opposingUnits,
    );
    targetMode = "nearest-enemy";
    selectedTargetId = nearestHostile?.id ?? null;
    if (nearestHostile) {
      moveDirection = normalizeOrZero(
        nearestHostile.position.x - input.actorPosition.x,
        nearestHostile.position.y - input.actorPosition.y,
      );
    }
  } else if (mods.isFeared) {
    // Fear flees away from status source (or nearest opposing unit)
    const fearStatus = active.find((s) => s.id === "fear");
    const sourceUnit = fearStatus?.sourceActorId
      ? aliveOthers.find((u) => u.id === fearStatus.sourceActorId)
      : null;
    const threatPos =
      fearStatus?.sourcePosition ??
      sourceUnit?.position ??
      findNearestCandidate(input.actorPosition, opposingUnits)?.position ??
      null;
    targetMode = "flee";
    selectedTargetId = null;
    // Panic (bleed + fear) accelerates fleeing speed
    fleeSpeedMultiplier = activeIds.has("bleed") ? 1.35 : 1.15;
    if (threatPos) {
      moveDirection = normalizeOrZero(
        input.actorPosition.x - threatPos.x,
        input.actorPosition.y - threatPos.y,
      );
    } else {
      moveDirection = { x: 1, y: 0 };
    }
  } else if (mods.isTaunted) {
    // Taunt overrides normal target selection and locks onto the taunter
    const tauntStatus = active.find((s) => s.id === "taunt");
    const desiredTaunterId = input.taunterId ?? tauntStatus?.sourceActorId;
    const taunter = desiredTaunterId
      ? aliveOthers.find((u) => u.id === desiredTaunterId)
      : null;
    if (taunter) {
      targetMode = "taunter";
      selectedTargetId = taunter.id;
      moveDirection = normalizeOrZero(
        taunter.position.x - input.actorPosition.x,
        taunter.position.y - input.actorPosition.y,
      );
    } else {
      const fallback = findNearestCandidate(input.actorPosition, opposingUnits);
      targetMode = "nearest-enemy";
      selectedTargetId = fallback?.id ?? null;
      if (fallback) {
        moveDirection = normalizeOrZero(
          fallback.position.x - input.actorPosition.x,
          fallback.position.y - input.actorPosition.y,
        );
      }
    }
  } else if (mods.isConfused) {
    // Confusion targets a wrong unit (ally when available) or moves erratically
    const wrongTarget =
      sameTeamUnits.length > 0
        ? sameTeamUnits[
            Math.floor((input.rng ? input.rng() : 0) * sameTeamUnits.length)
          ]
        : null;
    if (wrongTarget) {
      targetMode = "ally-target";
      selectedTargetId = wrongTarget.id;
      moveDirection = normalizeOrZero(
        wrongTarget.position.x - input.actorPosition.x,
        wrongTarget.position.y - input.actorPosition.y,
      );
    } else {
      targetMode = "erratic";
      selectedTargetId = null;
      const angle = (input.rng ? input.rng() : 0.37) * Math.PI * 2;
      moveDirection = { x: Math.cos(angle), y: Math.sin(angle) };
    }
  } else {
    const preferred = selectedTargetId
      ? aliveOthers.find((u) => u.id === selectedTargetId)
      : null;
    const chosen =
      preferred ?? findNearestCandidate(input.actorPosition, opposingUnits);
    selectedTargetId = chosen?.id ?? null;
    targetMode = preferred ? "default" : chosen ? "nearest-enemy" : "none";
    if (chosen) {
      moveDirection = normalizeOrZero(
        chosen.position.x - input.actorPosition.x,
        chosen.position.y - input.actorPosition.y,
      );
    }
  }

  // Root immobilizes movement while preserving targeting and basic attack rights
  if (!mods.canMove) {
    moveDirection = { x: 0, y: 0 };
  }

  return {
    actionBlocked: false,
    activeControlIds,
    airborneHeightHint,
    blocksMovementAsObstacle,
    canAttack: mods.canAttack && !mods.isFeared,
    canCastSpecial: mods.canCastSpecial && !mods.isFeared,
    canMove: mods.canMove,
    effectiveTeam,
    fleeSpeedMultiplier,
    gravityDisplacement,
    missChance,
    moveDirection,
    priorityControl,
    selectedTargetId,
    targetMode,
  };
}

/**
 * Convenience helper returning only the selected target ID under control effects.
 * @param input - AI control input
 * @returns Selected target entity ID or `null`
 */
export function selectTargetWithControl(
  input: EnemyControlInput,
): string | null {
  return evaluateEnemyControlDecision(input).selectedTargetId;
}

/**
 * Determines deterministically whether an attack misses due to `blind`.
 * @param statuses - Active statuses on the attacker
 * @param rng - Seeded combat RNG in `[0, 1)`
 * @returns `true` if the attack misses because of blind
 */
export function rollBlindAttackMiss(
  statuses: readonly ActiveExtendedStatus[],
  rng: SeededRng,
): boolean {
  const mods = computeStatusModifiers(statuses);
  if (mods.accuracyMultiplier >= 1) return false;
  return rng() >= mods.accuracyMultiplier;
}
