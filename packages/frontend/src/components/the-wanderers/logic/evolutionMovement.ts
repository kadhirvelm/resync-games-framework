import type { ActiveAbilityDefinition } from "./abilities";
import {
  getSkillAffinity,
  queueEvolutionSteps,
  setPendingMovementArrival,
} from "./evolutionRuntime";
import {
  EVOLUTION_SKILLS,
  type EvolutionMovementSkill,
  type EvolutionSkillKey,
  type EvolutionSkillPair,
  evolutionPotency,
  findEvolutionSkillByAbilityId,
} from "./evolutionSkills";
import type { GameplayState } from "./gameplayTypes";
import { pickMovementTarget } from "./movementAim";
import type {
  ActiveMovementEffect,
  MovementMechanicKind,
} from "./movementMechanics";
import type { PowerLabRuntimeState, PowerRecipe } from "./powerLab/types";
import { DEFAULT_WANDERER_CONFIG, type GridPoint } from "./wandererSimulation";

/** Mechanics that only work with an enemy nearby. */
const NEEDS_ENEMY: ReadonlySet<MovementMechanicKind> = new Set([
  "flicker-strike",
  "position-swap",
  "shadow-step",
]);

/** Moves that leave the ground or the world, and are safe until they end. */
const UNTOUCHABLE_WHILE_MOVING: ReadonlySet<MovementMechanicKind> = new Set([
  "burrow",
  "leap",
  "phase",
]);

/** Blink distance used when a targeted movement has nobody to reach. */
const FALLBACK_BLINK_DISTANCE = 4;

/**
 * Returns whether a movement cast should follow the Wanderer's running
 * direction instead of aiming toward the mouse cursor.
 * Only hold-to-charge movement evolutions (which aim toward the cursor while
 * held) follow the cursor; default dodge and all other movement abilities
 * follow the Wanderer's direction.
 * @param abilityId - Equipped movement ability ID, or `undefined` for default dodge
 * @returns `true` when the cast should follow the Wanderer's running direction
 */
export function usesMovementDirectionForCast(
  abilityId: string | undefined,
): boolean {
  const skill = findEvolutionSkillByAbilityId(abilityId);
  if (!skill) return true;
  return !skill.pair.movement.params.holdToCharge;
}

/**
 * Gets an evolution movement ready to cast: sets trail damage from current
 * Attack, and swaps targeted moves for a plain blink when no enemy is in range
 * so Space always works as an escape.
 * @param gameplay - Current state
 * @param ability - Equipped movement ability
 * @param recipe - Its compiled recipe, including any socketed gems
 * @param origin - Player position
 * @param aim - Current cast direction for aimed swaps and shadow steps
 * @returns Skill key and recipe to cast, or `undefined` for other movements
 */
export function prepareEvolutionMovement(
  gameplay: GameplayState,
  ability: ActiveAbilityDefinition,
  recipe: PowerRecipe,
  origin: GridPoint,
  aim?: GridPoint,
): { key: EvolutionSkillKey; recipe: PowerRecipe } | undefined {
  const skill = findEvolutionSkillByAbilityId(ability.id);
  if (!skill) return undefined;
  const { movement } = skill.pair;
  const hasPrey =
    aim && movement.mechanic !== "flicker-strike"
      ? Boolean(
          pickMovementTarget(origin, aim, movement.range, gameplay.enemies),
        )
      : gameplay.enemies.some(
          (enemy) =>
            enemy.health > 0 &&
            Math.hypot(
              enemy.position.x - origin.x,
              enemy.position.y - origin.y,
            ) <= movement.range,
        );
  const mechanic =
    NEEDS_ENEMY.has(movement.mechanic) && !hasPrey
      ? "blink"
      : movement.mechanic;
  const trailDamage =
    movement.trail === undefined
      ? undefined
      : Math.max(
          1,
          Math.round(
            gameplay.stats.attackDamage *
              movement.trail *
              evolutionPotency(gameplay.level),
          ),
        );
  const params: Record<string, number | string> = {
    color: ability.color,
    ...movement.params,
  };
  if (mechanic !== movement.mechanic) params.distance = FALLBACK_BLINK_DISTANCE;
  if (trailDamage !== undefined) params.damagePerTick = trailDamage;

  // Only the class movement node changes. Socketed gem nodes stay as they are.
  let replaced = false;
  const nodes = recipe.nodes.map((node) => {
    if (replaced || !node.featureId.startsWith("movement:")) return node;
    replaced = true;
    return { ...node, featureId: `movement:${mechanic}`, params };
  });
  return { key: skill.key, recipe: { ...recipe, nodes } };
}

/**
 * Raises the damage ratio of whatever movement a cast just started.
 * @param effect - Live movement effect
 * @param potency - Level-based skill potency
 * @returns Effect with its damage ratio scaled
 */
function empowerEffect(
  effect: ActiveMovementEffect,
  potency: number,
): ActiveMovementEffect {
  if (effect.kind === "ramming-roll") {
    return {
      ...effect,
      ...(effect.baseDamageRatio !== undefined
        ? { baseDamageRatio: effect.baseDamageRatio * potency }
        : {}),
      damageRatio: effect.damageRatio * potency,
      ...(effect.maxDamageRatio !== undefined
        ? { maxDamageRatio: effect.maxDamageRatio * potency }
        : {}),
    };
  }
  return { ...effect, damageRatio: effect.damageRatio * potency };
}

/**
 * Applies level potency to the leap, burrow, decoy or effect a cast created,
 * leaving anything already in flight alone.
 * @param before - Runtime before the cast
 * @param after - Runtime after the cast
 * @param level - Character level
 * @returns Runtime with only the new movement scaled
 */
export function empowerEvolutionMovement(
  before: PowerLabRuntimeState,
  after: PowerLabRuntimeState,
  level: number,
): PowerLabRuntimeState {
  const potency = evolutionPotency(level);
  if (potency === 1) return after;
  const oldEffects = new Set(
    (before.activeMovementEffects ?? []).map((effect) => effect.id),
  );
  const oldClones = new Set((before.dashClones ?? []).map((clone) => clone.id));
  const leap = after.activeLeap;
  const burrow = after.activeBurrow;
  return {
    ...after,
    activeBurrow:
      burrow && burrow !== before.activeBurrow
        ? {
            ...burrow,
            eruptDamageRatio: burrow.eruptDamageRatio * potency,
            passDamageRatio: burrow.passDamageRatio * potency,
          }
        : burrow,
    activeLeap:
      leap && leap !== before.activeLeap
        ? {
            ...leap,
            ...(leap.baseSlamDamageRatio !== undefined
              ? { baseSlamDamageRatio: leap.baseSlamDamageRatio * potency }
              : {}),
            ...(leap.maxSlamDamageRatio !== undefined
              ? { maxSlamDamageRatio: leap.maxSlamDamageRatio * potency }
              : {}),
            slamDamageRatio: leap.slamDamageRatio * potency,
          }
        : leap,
    activeMovementEffects: after.activeMovementEffects?.map((effect) =>
      oldEffects.has(effect.id) ? effect : empowerEffect(effect, potency),
    ),
    dashClones: after.dashClones?.map((clone) =>
      oldClones.has(clone.id)
        ? clone
        : {
            ...clone,
            explodeDamageRatio: clone.explodeDamageRatio * potency,
          },
    ),
  };
}

/**
 * Gets how long a movement protects the player. Every class movement protects
 * for at least as long as the basic dodge, so evolving never makes Space worse.
 * @param movement - Movement skill
 * @returns Seconds of invulnerability
 */
function movementInvulnSeconds(movement: EvolutionMovementSkill): number {
  const dodge = DEFAULT_WANDERER_CONFIG.dodgeDurationSeconds;
  const duration = movement.params.durationSeconds;
  let baseInvuln = dodge;
  if (
    UNTOUCHABLE_WHILE_MOVING.has(movement.mechanic) &&
    typeof duration === "number"
  ) {
    baseInvuln = Math.max(dodge, duration);
  }
  const obeliskStep = movement.steps.find(
    (step) => step.strike.kind === "obelisk-form",
  );
  if (obeliskStep?.strike.kind === "obelisk-form") {
    return baseInvuln + obeliskStep.strike.seconds;
  }
  return baseInvuln;
}

/**
 * Returns `true` when `movement` has a variable player-controlled hold duration
 * (`bull-rush` or `holdToCharge` leaps/rolls) so arrival steps must wait for
 * actual touchdown rather than firing on a fixed timer.
 */
function hasVariableHoldArrival(movement: EvolutionMovementSkill): boolean {
  return (
    movement.mechanic === "bull-rush" || Boolean(movement.params.holdToCharge)
  );
}

/**
 * Queues the Echo placement and landing effects of an evolution movement.
 * @param gameplay - State after the movement was accepted
 * @param key - Skill key
 * @param origin - Where the movement started
 * @param aim - Movement direction
 * @param color - Skill accent color
 * @returns State with the movement's steps queued and its protection active
 */
export function queueEvolutionMovement(
  gameplay: GameplayState,
  key: EvolutionSkillKey,
  origin: GridPoint,
  aim: GridPoint,
  color: string,
): GameplayState {
  const pair: EvolutionSkillPair = EVOLUTION_SKILLS[key];
  const affinity = getSkillAffinity(key);
  const protectedGameplay: GameplayState = {
    ...gameplay,
    playerInvulnSeconds: Math.max(
      gameplay.playerInvulnSeconds,
      movementInvulnSeconds(pair.movement),
    ),
  };
  // Bespoke runtime-driven movements (`monolith` leap, `phoenix` leap, `crag` roll, `mycelium` burrow)
  // emit their own crash/detonation VFX and Echoes directly from `applyEvolutionMovementEvents`.
  const hasBespokeTouchdownEvent =
    (pair.movement.mechanic === "leap" &&
      pair.movement.params.holdToCharge &&
      (pair.movement.params.visualTheme === "monolith" ||
        pair.movement.params.visualTheme === "phoenix")) ||
    (pair.movement.mechanic === "ramming-roll" &&
      pair.movement.params.holdToCharge &&
      pair.movement.params.visualTheme === "crag") ||
    (pair.movement.mechanic === "burrow" &&
      pair.movement.params.visualTheme === "mycelium");
  if (hasBespokeTouchdownEvent) {
    return setPendingMovementArrival(protectedGameplay, {
      affinity,
      aim,
      color,
      from: { ...origin },
      steps: [],
    });
  }
  if (hasVariableHoldArrival(pair.movement)) {
    const immediateSteps = pair.movement.steps.filter(
      (step) => (step.delay ?? 0) <= 0 || Boolean(step.repeat),
    );
    const arrivalSteps = pair.movement.steps
      .filter((step) => (step.delay ?? 0) > 0 && !step.repeat)
      .map((step) => ({ ...step, delay: 0 }));
    const withImmediate =
      immediateSteps.length > 0
        ? queueEvolutionSteps(
            protectedGameplay,
            immediateSteps,
            origin,
            aim,
            affinity,
            color,
          ).gameplay
        : protectedGameplay;
    return setPendingMovementArrival(
      withImmediate,
      arrivalSteps.length > 0
        ? { affinity, aim, color, steps: arrivalSteps }
        : undefined,
    );
  }
  const clearedArrival = setPendingMovementArrival(
    protectedGameplay,
    undefined,
  );
  return queueEvolutionSteps(
    clearedArrival,
    pair.movement.steps,
    origin,
    aim,
    affinity,
    color,
  ).gameplay;
}
