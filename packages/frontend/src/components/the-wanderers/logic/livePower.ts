import { consumeAbilityCharge } from "./cooldownLoops";
import {
  type GameplayState,
  getEquippedAbilityInSlot,
  getEquippedMovementAbility,
  type HotbarSlotIndex,
} from "./gameplayLoop";
import { createInitialPowerLabRuntime } from "./powerLab/dispatcher";
import {
  executePowerCommand,
  executeRecipeCast,
} from "./powerLab/simulationAdapter";
import type { WorldCollisionAdapter } from "./powerLab/types";
import type {
  GridPoint,
  WandererConfig,
  WandererState,
} from "./wandererSimulation";
import { computeScaledCooldownSeconds } from "./weaponGems/scaling";
import {
  getSurfaceAt,
  getTowerFloorCorridorBoundsForX,
  resolveWorldPosition,
  resolveWorldSegment,
  type WorldMapData,
} from "./worldMap";

/** Cooldown multiplier applied to dodge & Space movement abilities when out of combat (90% CDR). */
export const SAFE_ZONE_DODGE_COOLDOWN_MULT = 0.1;

/**
 * Returns true when no living enemies remain in the current map (or in the
 * player's current Tower floor corridor when `world.hasLinearWalls` is true).
 * @param game - Current gameplay state containing active enemies
 * @param world - Active world map (Haven Town or Tower Wilds)
 * @param playerPos - Current player world position for Tower floor scoping
 * @returns `true` when safe-zone 90% dodge cooldown reduction applies
 */
export function isSafeZoneForFastDodge(
  game: Pick<GameplayState, "enemies">,
  world: Pick<WorldMapData, "hasLinearWalls">,
  playerPos: GridPoint,
): boolean {
  if (!world.hasLinearWalls) {
    return !game.enemies.some((enemy) => enemy.health > 0);
  }
  const floor = getTowerFloorCorridorBoundsForX(playerPos.x);
  return !game.enemies.some(
    (enemy) =>
      enemy.health > 0 &&
      enemy.position.x >= floor.minX &&
      enemy.position.x <= floor.maxX,
  );
}

/**
 * Returns the effective dodge/movement cooldown multiplier (`0.1` in town or
 * cleared maps/floors, `1` while living enemies remain).
 * @param game - Current gameplay state containing active enemies
 * @param world - Active world map
 * @param playerPos - Current player world position
 * @returns Cooldown multiplier in `(0, 1]`
 */
export function getEffectiveDodgeCooldownMultiplier(
  game: Pick<GameplayState, "enemies">,
  world: Pick<WorldMapData, "hasLinearWalls">,
  playerPos: GridPoint,
): number {
  return isSafeZoneForFastDodge(game, world, playerPos)
    ? SAFE_ZONE_DODGE_COOLDOWN_MULT
    : 1;
}

/**
 * Returns a `WandererConfig` with the safe-zone 90% dodge cooldown reduction
 * applied when in town or after clearing all enemies on the current map/floor.
 * @param game - Current gameplay state
 * @param world - Active world map
 * @param playerPos - Current player world position
 * @param baseConfig - Base simulation config
 * @returns Config with effective `dodgeCooldownSeconds`
 */
export function getEffectiveDodgeConfig(
  game: Pick<GameplayState, "enemies">,
  world: Pick<WorldMapData, "hasLinearWalls">,
  playerPos: GridPoint,
  baseConfig: WandererConfig,
): WandererConfig {
  const mult = getEffectiveDodgeCooldownMultiplier(game, world, playerPos);
  if (mult === 1) return baseConfig;
  return {
    ...baseConfig,
    dodgeCooldownSeconds: baseConfig.dodgeCooldownSeconds * mult,
  };
}

/** Use the actual terrain for both hotbar and explicit in-run lab casts. */
export function liveCollision(
  world: WorldMapData,
  defeatedEncounterIds?: readonly string[],
): WorldCollisionAdapter {
  return {
    bounds: world.bounds,
    getSurface: (p) => getSurfaceAt(p, world),
    isWalkable: (p) => {
      const q = resolveWorldPosition(p, world, 0.42, defeatedEncounterIds);
      return Math.hypot(q.x - p.x, q.y - p.y) < 0.001;
    },
    resolveCollision: (p) =>
      resolveWorldPosition(p, world, 0.42, defeatedEncounterIds),
    resolveHardBoundary: (from, to) =>
      resolveWorldSegment(from, to, world, 0.42, defeatedEncounterIds, {
        ignoreInteriorWalls: true,
      }),
  };
}

/** Resolve a hotbar lab slot (`0..3`) once, retaining actor movement and resource deltas. */
export function castLivePower(
  game: GameplayState,
  actor: WandererState,
  slot: HotbarSlotIndex,
  aim: GridPoint,
  world: WorldMapData,
  options?: { chargeRatio?: number },
) {
  const runtime = game.powerLab ?? createInitialPowerLabRuntime();
  if (slot === 3) {
    const slotAbility = getEquippedAbilityInSlot(game, slot);
    if (!slotAbility?.powerRecipe) {
      return {
        domainEvents: [],
        gameplay: game,
        resourceDeltas: {
          barrierDelta: 0,
          chargesSpent: 0,
          heatDelta: 0,
          hpHealed: 0,
          hpSpent: 0,
          manaRefunded: 0,
          manaSpent: 0,
        },
        runtime,
        visualCues: runtime.visualCues,
        wanderer: actor,
      };
    }
    const chargeState = game.abilityCharges[slotAbility.id];
    const onCooldown = chargeState
      ? chargeState.charges <= 0
      : (game.abilityCooldowns[slotAbility.id] ?? 0) > 0;
    if (onCooldown || actor.mana < slotAbility.manaCost) {
      return {
        domainEvents: [],
        gameplay: game,
        resourceDeltas: {
          barrierDelta: 0,
          chargesSpent: 0,
          heatDelta: 0,
          hpHealed: 0,
          hpSpent: 0,
          manaRefunded: 0,
          manaSpent: 0,
        },
        runtime,
        visualCues: runtime.visualCues,
        wanderer: actor,
      };
    }
    const worldAdapter = liveCollision(world, game.defeatedEncounterIds);
    const exec = executeRecipeCast(
      { ...game, powerLab: runtime },
      runtime,
      slotAbility.powerRecipe,
      "player",
      actor.position,
      aim,
      options?.chargeRatio ?? 0,
      worldAdapter.resolveCollision,
      Math.random,
      undefined,
      {
        visualSet: slotAbility.visualSet,
        wanderer: actor,
        world: worldAdapter,
      },
    );
    if (exec.rejected) {
      return {
        domainEvents: exec.domainEvents,
        gameplay: { ...game, powerLab: exec.runtime },
        resourceDeltas: {
          barrierDelta: 0,
          chargesSpent: 0,
          heatDelta: 0,
          hpHealed: 0,
          hpSpent: 0,
          manaRefunded: 0,
          manaSpent: 0,
        },
        runtime: exec.runtime,
        visualCues: exec.runtime.visualCues,
        wanderer: actor,
      };
    }
    const manaSpent = exec.manaSpent ?? slotAbility.manaCost;
    const baseNextWanderer = exec.updatedWanderer ?? actor;
    const nextCharges = chargeState
      ? {
          ...exec.gameplay.abilityCharges,
          [slotAbility.id]: consumeAbilityCharge(chargeState),
        }
      : exec.gameplay.abilityCharges;
    const nextCooldowns = chargeState
      ? exec.gameplay.abilityCooldowns
      : {
          ...exec.gameplay.abilityCooldowns,
          [slotAbility.id]: computeScaledCooldownSeconds(
            slotAbility.cooldownSeconds,
            exec.gameplay.stats,
          ),
        };
    return {
      domainEvents: exec.domainEvents,
      gameplay: {
        ...exec.gameplay,
        abilityCharges: nextCharges,
        abilityCooldowns: nextCooldowns,
        powerLab: exec.runtime,
      },
      resourceDeltas: {
        barrierDelta: exec.barrierDelta ?? 0,
        chargesSpent: chargeState ? 1 : 0,
        heatDelta: 0,
        hpHealed: exec.playerHealAmount,
        hpSpent: exec.hpSpent ?? 0,
        manaRefunded: 0,
        manaSpent,
      },
      runtime: exec.runtime,
      visualCues: exec.runtime.visualCues,
      wanderer: {
        ...baseNextWanderer,
        health: Math.min(
          exec.gameplay.stats.maxHealth,
          Math.max(0, baseNextWanderer.health + exec.playerHealAmount),
        ),
        mana: Math.max(0, actor.mana - manaSpent),
        maxHealth: exec.gameplay.stats.maxHealth,
      },
    };
  }
  return executePowerCommand(
    actor,
    game,
    runtime,
    {
      actorId: "player",
      aim,
      chargeRatio: options?.chargeRatio ?? 0,
      clientTick: runtime.tick,
      inputPhase: "press",
      kind: "cast-slot",
      seq: runtime.nextSeq,
      slot,
    },
    liveCollision(world, game.defeatedEncounterIds),
    Math.random,
  );
}

/**
 * Executes the player's equipped custom movement ability on the Space dodge slot.
 * Returns `castSucceeded: false` when no custom movement ability is equipped,
 * when it is on cooldown/out of charges, when mana is insufficient, or when
 * execution rejects the cast.
 * @param game - Current gameplay state
 * @param actor - Current wanderer physics state
 * @param aim - Desired movement direction (falls back to actor facing if zero)
 * @param world - Active world map for collision resolution
 * @returns Cast outcome with updated gameplay and wanderer states
 */
export function castEquippedMovementAbility(
  game: GameplayState,
  actor: WandererState,
  aim: GridPoint,
  world: WorldMapData,
): {
  castSucceeded: boolean;
  gameplay: GameplayState;
  wanderer: WandererState;
} {
  const movementAbility = getEquippedMovementAbility(game);
  if (!movementAbility?.powerRecipe) {
    return { castSucceeded: false, gameplay: game, wanderer: actor };
  }
  const chargeState = game.abilityCharges[movementAbility.id];
  const onCooldown = chargeState
    ? chargeState.charges <= 0
    : (game.abilityCooldowns[movementAbility.id] ?? 0) > 0;
  if (onCooldown || actor.mana < movementAbility.manaCost) {
    return { castSucceeded: false, gameplay: game, wanderer: actor };
  }
  const hasAim = Math.hypot(aim.x, aim.y) > 0.01;
  const resolvedAim: GridPoint = hasAim ? aim : { x: actor.facing, y: 0 };
  const runtime = game.powerLab ?? createInitialPowerLabRuntime();
  const worldAdapter = liveCollision(world, game.defeatedEncounterIds);
  const exec = executeRecipeCast(
    { ...game, powerLab: runtime },
    runtime,
    movementAbility.powerRecipe,
    "player",
    actor.position,
    resolvedAim,
    0,
    worldAdapter.resolveCollision,
    Math.random,
    undefined,
    {
      visualSet: movementAbility.visualSet,
      wanderer: actor,
      world: worldAdapter,
    },
  );
  if (exec.rejected) {
    return {
      castSucceeded: false,
      gameplay: { ...game, powerLab: exec.runtime },
      wanderer: actor,
    };
  }
  const manaSpent = exec.manaSpent ?? movementAbility.manaCost;
  const baseNextWanderer = exec.updatedWanderer ?? actor;
  const manaRefund = Math.max(0, baseNextWanderer.mana - actor.mana);
  let nextFacing: -1 | 1 = actor.facing;
  if (Math.abs(resolvedAim.x) > 0.01) {
    nextFacing = resolvedAim.x > 0 ? 1 : -1;
  }
  const safeMult = getEffectiveDodgeCooldownMultiplier(
    game,
    world,
    actor.position,
  );
  const nextCharges = chargeState
    ? (() => {
        const consumed = consumeAbilityCharge(chargeState);
        const startedRechargeFromFull =
          chargeState.rechargeRemainingSeconds <= 0 &&
          consumed.rechargeRemainingSeconds > 0;
        const scaledRecharge = startedRechargeFromFull
          ? {
              ...consumed,
              rechargeRemainingSeconds:
                consumed.rechargeRemainingSeconds * safeMult,
            }
          : consumed;
        return {
          ...exec.gameplay.abilityCharges,
          [movementAbility.id]: scaledRecharge,
        };
      })()
    : exec.gameplay.abilityCharges;
  const nextCooldowns = chargeState
    ? exec.gameplay.abilityCooldowns
    : {
        ...exec.gameplay.abilityCooldowns,
        [movementAbility.id]:
          computeScaledCooldownSeconds(
            movementAbility.cooldownSeconds,
            exec.gameplay.stats,
          ) * safeMult,
      };
  return {
    castSucceeded: true,
    gameplay: {
      ...exec.gameplay,
      abilityCharges: nextCharges,
      abilityCooldowns: nextCooldowns,
      powerLab: exec.runtime,
    },
    wanderer: {
      ...baseNextWanderer,
      facing: nextFacing,
      health: Math.min(
        exec.gameplay.stats.maxHealth,
        Math.max(0, baseNextWanderer.health + exec.playerHealAmount),
      ),
      mana: Math.min(
        actor.maxMana,
        Math.max(0, actor.mana - manaSpent + manaRefund),
      ),
      maxHealth: exec.gameplay.stats.maxHealth,
    },
  };
}
