import { consumeAbilityCharge } from "./cooldownLoops";
import {
  empowerEvolutionMovement,
  prepareEvolutionMovement,
  queueEvolutionMovement,
} from "./evolutionMovement";
import {
  applyBriarGuillotineNearbyKillRefresh,
  detonateFrostPylonsAlongDash,
  setActiveFlickerBurst,
  startStarfallHop,
} from "./evolutionRuntime";
import {
  evolutionPotency,
  findEvolutionSkillByAbilityId,
} from "./evolutionSkills";
import {
  executeTargetedAbilityStrike,
  type GameplayState,
  getEquippedAbilityInSlot,
  getEquippedMovementAbility,
  type HotbarSlotIndex,
} from "./gameplayLoop";
import { getWorldWithClosedRoomDoors } from "./homeTown";
import { compilePowerRecipe } from "./powerLab/compiler";
import { createInitialPowerLabRuntime } from "./powerLab/dispatcher";
import {
  executePowerCommand,
  executeRecipeCast,
} from "./powerLab/simulationAdapter";
import type { PowerRecipe, WorldCollisionAdapter } from "./powerLab/types";
import {
  DEFAULT_WANDERER_CONFIG,
  type GridPoint,
  type WandererConfig,
  type WandererState,
} from "./wandererSimulation";
import { computeScaledCooldownSeconds } from "./weaponGems/scaling";
import {
  getSurfaceAt,
  getTowerFloorCorridorBoundsForX,
  getWorldWallSegments,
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

/**
 * Returns `true` when the player is actively executing a dodge or movement
 * evasion state (default Space dodge, underground burrow, airborne leap flight,
 * phase shift, obelisk cocoon, bull-rush, cyclone, flicker-strike, or rolling
 * boulder). Used so evolved movement skills trigger Perfect Dodge rewards,
 * ignore sticky-web slows & boss pulls, and widen Ink Shard magnetism
 * identically to the starter dodge.
 * @param actor - Current wanderer locomotion state
 * @param game - Current gameplay state
 * @returns `true` while actively evading
 */
export function isPlayerActivelyEvading(
  actor: Pick<WandererState, "activity">,
  game: Pick<GameplayState, "evolutionRuntime" | "powerLab">,
): boolean {
  if (actor.activity === "dodging") return true;
  if (game.evolutionRuntime?.obeliskForm) return true;
  const runtime = game.powerLab;
  if (!runtime) return false;
  if (runtime.activeBurrow?.active) return true;
  if (runtime.activeLeap?.active && !runtime.activeLeap.charging) return true;
  if (runtime.movementForm.phaseRemainingSeconds > 0) return true;
  return Boolean(
    runtime.activeMovementEffects?.some(
      (fx) =>
        fx.kind === "bull-rush" ||
        fx.kind === "cyclone" ||
        fx.kind === "flicker-strike" ||
        (fx.kind === "ramming-roll" &&
          (!fx.heldMode || fx.phase === "rolling")),
    ),
  );
}

/** Use the actual terrain for both hotbar and explicit in-run lab casts. */
const liveCollisionCache = new WeakMap<
  WorldMapData,
  { adapter: WorldCollisionAdapter; key: string }
>();

export function liveCollision(
  world: WorldMapData,
  defeatedEncounterIds?: readonly string[],
): WorldCollisionAdapter {
  const key = defeatedEncounterIds ? defeatedEncounterIds.join(",") : "";
  const cached = liveCollisionCache.get(world);
  if (cached && cached.key === key) {
    return cached.adapter;
  }
  const adapter: WorldCollisionAdapter = {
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
    walls: getWorldWallSegments(world, defeatedEncounterIds),
  };
  liveCollisionCache.set(world, { adapter, key });
  return adapter;
}

/** Checks whether a compiled recipe defines resource modifiers (e.g. Blood Magic). */
function recipeHasResourceMods(
  recipe: PowerRecipe,
  game: GameplayState,
): boolean {
  const compiled = compilePowerRecipe(recipe, game);
  return Boolean(
    compiled.resourceModifiers &&
      Object.keys(compiled.resourceModifiers).length > 0,
  );
}

/**
 * Resolves post-cast mana cleanly without clobbering refunds/adjustments from
 * atomic resource transactions (`exec.manaSpent !== undefined`).
 */
function resolvePostCastMana(
  actorMana: number,
  maxMana: number,
  fallbackManaSpent: number,
  exec: { manaSpent?: number; updatedWanderer?: WandererState },
): number {
  if (exec.manaSpent !== undefined && exec.updatedWanderer) {
    return Math.min(maxMana, Math.max(0, exec.updatedWanderer.mana));
  }
  return Math.min(
    maxMana,
    Math.max(0, actorMana - (exec.manaSpent ?? fallbackManaSpent)),
  );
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
    const hasResourceMods = recipeHasResourceMods(slotAbility.powerRecipe, {
      ...game,
      powerLab: runtime,
    });
    if (onCooldown || (!hasResourceMods && actor.mana < slotAbility.manaCost)) {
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
    const worldAdapter = liveCollision(
      getWorldWithClosedRoomDoors(world, game.worldFlags),
      game.defeatedEncounterIds,
    );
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
    const nextPowerGameplay = applyBriarGuillotineNearbyKillRefresh(
      game.enemies,
      {
        ...exec.gameplay,
        abilityCharges: nextCharges,
        abilityCooldowns: nextCooldowns,
        powerLab: exec.runtime,
      },
      actor.position,
    );
    return {
      domainEvents: exec.domainEvents,
      gameplay: nextPowerGameplay,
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
        mana: resolvePostCastMana(
          actor.mana,
          exec.gameplay.stats.maxMana,
          manaSpent,
          exec,
        ),
        maxHealth: exec.gameplay.stats.maxHealth,
      },
    };
  }
  const cmdRes = executePowerCommand(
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
    liveCollision(
      getWorldWithClosedRoomDoors(world, game.worldFlags),
      game.defeatedEncounterIds,
    ),
    Math.random,
  );
  const refreshedCmdGameplay = applyBriarGuillotineNearbyKillRefresh(
    game.enemies,
    cmdRes.gameplay,
    actor.position,
  );
  return refreshedCmdGameplay === cmdRes.gameplay
    ? cmdRes
    : { ...cmdRes, gameplay: refreshedCmdGameplay };
}

/**
 * Finds the next valid enemy for a manual `flicker-strike` hop, preferring
 * unvisited living targets within `maxHopRange` and clear hard-wall LOS.
 */
function pickManualFlickerTarget(
  game: GameplayState,
  origin: GridPoint,
  maxHopRange: number,
  visitedEnemyIds: readonly string[],
  worldAdapter: WorldCollisionAdapter,
) {
  const hasLos = (pos: GridPoint): boolean => {
    if (worldAdapter.resolveHardBoundary) {
      const hit = worldAdapter.resolveHardBoundary(origin, pos);
      return Math.hypot(hit.x - pos.x, hit.y - pos.y) < 0.05;
    }
    const clamped = worldAdapter.resolveCollision(pos);
    return Math.hypot(clamped.x - pos.x, clamped.y - pos.y) < 0.1;
  };
  const inRange = game.enemies.filter(
    (enemy) =>
      enemy.health > 0 &&
      Math.hypot(enemy.position.x - origin.x, enemy.position.y - origin.y) <=
        maxHopRange &&
      hasLos(enemy.position),
  );
  if (inRange.length === 0) return undefined;
  const pool = inRange.filter((enemy) => !visitedEnemyIds.includes(enemy.id));
  if (pool.length === 0) return undefined;
  pool.sort(
    (a, b) =>
      Math.hypot(a.position.x - origin.x, a.position.y - origin.y) -
      Math.hypot(b.position.x - origin.x, b.position.y - origin.y),
  );
  return pool[0];
}

/**
 * Executes one player-triggered hop of a manual burst `flicker-strike`
 * (such as Wildfire Phantom's Wildfire Flash).
 */
function executeManualFlickerHop(
  game: GameplayState,
  actor: WandererState,
  movementAbilityId: string,
  color: string,
  resolvedAim: GridPoint,
  worldAdapter: WorldCollisionAdapter,
  config: {
    cooldownSeconds: number;
    damageRatio: number;
    hopsRemaining: number;
    isFirstHop: boolean;
    manaCost: number;
    maxHopRange: number;
    maxHops: number;
    skillKey?: string;
    visitedEnemyIds: readonly string[];
    windowSeconds: number;
  },
): {
  castSucceeded: boolean;
  gameplay: GameplayState;
  wanderer: WandererState;
} {
  const target = pickManualFlickerTarget(
    game,
    actor.position,
    config.maxHopRange,
    config.visitedEnemyIds,
    worldAdapter,
  );
  if (!target) {
    // On a follow-up press with no enemy in range, cleanly close the burst window with a short blink.
    if (config.isFirstHop) {
      return { castSucceeded: false, gameplay: game, wanderer: actor };
    }
    const len = Math.max(0.01, Math.hypot(resolvedAim.x, resolvedAim.y));
    const blinkDest = worldAdapter.resolveCollision({
      x: actor.position.x + (resolvedAim.x / len) * 3.2,
      y: actor.position.y + (resolvedAim.y / len) * 3.2,
    });
    const nextGameplay = setActiveFlickerBurst(
      {
        ...game,
        abilityCooldowns: {
          ...game.abilityCooldowns,
          [movementAbilityId]: config.cooldownSeconds,
        },
        playerInvulnSeconds: Math.max(
          game.playerInvulnSeconds,
          DEFAULT_WANDERER_CONFIG.dodgeDurationSeconds,
        ),
      },
      undefined,
    );
    return {
      castSucceeded: true,
      gameplay: nextGameplay,
      wanderer: {
        ...actor,
        dodgeBufferRemainingSeconds: 0,
        lungeRemainingSeconds: 0,
        mode: "paused",
        position: blinkDest,
        target: { ...blinkDest },
        velocity: { x: 0, y: 0 },
      },
    };
  }

  const flankGoal: GridPoint = {
    x:
      target.position.x -
      (target.position.x >= actor.position.x ? 0.55 : -0.55),
    y: target.position.y,
  };
  const hopPos = worldAdapter.resolveCollision(flankGoal);
  const nextFacing: -1 | 1 = target.position.x >= actor.position.x ? 1 : -1;
  const runtime = game.powerLab ?? createInitialPowerLabRuntime();
  const nextCueId = runtime.nextCueCounter;
  const cue = {
    color: "#38bdf8",
    durationSeconds: 0.32,
    id: `flicker-manual-${nextCueId}`,
    kind: "beam" as const,
    label: "Wildfire Flash",
    layer: "trail" as const,
    origin: { ...actor.position },
    radius: 0.18,
    remainingSeconds: 0.32,
    target: { ...hopPos },
  };
  const withCue: GameplayState = {
    ...game,
    playerInvulnSeconds: Math.max(
      game.playerInvulnSeconds,
      DEFAULT_WANDERER_CONFIG.dodgeDurationSeconds,
    ),
    powerLab: {
      ...runtime,
      nextCueCounter: nextCueId + 1,
      visualCues: [...runtime.visualCues.slice(-39), cue],
    },
  };

  const potency = evolutionPotency(game.level);
  const hitRes = executeTargetedAbilityStrike(
    withCue,
    target.id,
    hopPos,
    config.damageRatio * potency,
    color,
    worldAdapter.resolveCollision,
    { knockbackDist: 0.25, visualSlot: "evo-cinder" },
  );
  let nextGameplay = hitRes.gameplay;
  if (config.isFirstHop && config.skillKey) {
    const skill = findEvolutionSkillByAbilityId(movementAbilityId);
    if (skill) {
      nextGameplay = queueEvolutionMovement(
        nextGameplay,
        skill.key,
        actor.position,
        resolvedAim,
        color,
      );
    }
  }
  const pylonDash = detonateFrostPylonsAlongDash(
    nextGameplay,
    actor.position,
    hopPos,
  );
  nextGameplay = pylonDash.gameplay;
  const killedTarget = nextGameplay.enemies.length < withCue.enemies.length;
  const remainingAfterHop = config.hopsRemaining - 1;
  if (killedTarget) {
    // Any kill resets both the cooldown and full hop count!
    nextGameplay = setActiveFlickerBurst(
      {
        ...nextGameplay,
        abilityCooldowns: {
          ...nextGameplay.abilityCooldowns,
          [movementAbilityId]: 0,
        },
      },
      undefined,
    );
  } else if (remainingAfterHop > 0) {
    nextGameplay = setActiveFlickerBurst(nextGameplay, {
      abilityId: movementAbilityId,
      color,
      cooldownSeconds: config.cooldownSeconds,
      damageRatio: config.damageRatio,
      hopsRemaining: remainingAfterHop,
      maxHopRange: config.maxHopRange,
      maxHops: config.maxHops,
      remainingSeconds: config.windowSeconds,
      visitedEnemyIds: [...config.visitedEnemyIds, target.id],
      windowSeconds: config.windowSeconds,
    });
  } else {
    nextGameplay = setActiveFlickerBurst(
      {
        ...nextGameplay,
        abilityCooldowns: {
          ...nextGameplay.abilityCooldowns,
          [movementAbilityId]:
            pylonDash.detonatedCount > 0 ? 0 : config.cooldownSeconds,
        },
      },
      undefined,
    );
  }
  const nextMana = config.isFirstHop
    ? Math.max(0, actor.mana - config.manaCost)
    : actor.mana;
  const refreshedFlash = pylonDash.detonatedCount > 0 || killedTarget;
  return {
    castSucceeded: true,
    gameplay: nextGameplay,
    wanderer: {
      ...actor,
      dodgeBufferRemainingSeconds: 0,
      ...(refreshedFlash
        ? {
            dodgeCooldownRemainingSeconds: 0,
            dodgeReadyFlashSeconds: Math.max(actor.dodgeReadyFlashSeconds, 0.3),
          }
        : {}),
      facing: nextFacing,
      health: Math.min(
        nextGameplay.stats.maxHealth,
        Math.max(0, actor.health + hitRes.playerHealAmount),
      ),
      lungeRemainingSeconds: 0,
      mana: nextMana,
      maxHealth: nextGameplay.stats.maxHealth,
      mode: "paused",
      position: hopPos,
      target: { ...hopPos },
      velocity: { x: 0, y: 0 },
    },
  };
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
  options?: { cursorWorld?: GridPoint },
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
  const runtime = game.powerLab ?? createInitialPowerLabRuntime();
  const hasAim = Math.hypot(aim.x, aim.y) > 0.01;
  const resolvedAim: GridPoint = hasAim ? aim : { x: actor.facing, y: 0 };
  const worldAdapter = liveCollision(
    getWorldWithClosedRoomDoors(world, game.worldFlags),
    game.defeatedEncounterIds,
  );
  // Allow immediate follow-up hops on manual-burst flicker-strike (no cooldown/mana cost per recast)
  const activeBurst = game.evolutionRuntime?.flickerBurst;
  if (
    activeBurst &&
    activeBurst.abilityId === movementAbility.id &&
    activeBurst.remainingSeconds > 0 &&
    activeBurst.hopsRemaining > 0
  ) {
    return executeManualFlickerHop(
      game,
      actor,
      movementAbility.id,
      activeBurst.color,
      resolvedAim,
      worldAdapter,
      {
        cooldownSeconds: activeBurst.cooldownSeconds,
        damageRatio: activeBurst.damageRatio,
        hopsRemaining: activeBurst.hopsRemaining,
        isFirstHop: false,
        manaCost: 0,
        maxHopRange: activeBurst.maxHopRange,
        maxHops: activeBurst.maxHops,
        visitedEnemyIds: activeBurst.visitedEnemyIds,
        windowSeconds: activeBurst.windowSeconds,
      },
    );
  }
  const hasActiveBullRush = Boolean(
    runtime.activeMovementEffects?.some((fx) => fx.kind === "bull-rush"),
  );
  const hasActiveRammingRoll = Boolean(
    runtime.activeMovementEffects?.some((fx) => fx.kind === "ramming-roll"),
  );
  const hasActiveCycloneOrFlicker = Boolean(
    runtime.activeMovementEffects?.some(
      (fx) => fx.kind === "cyclone" || fx.kind === "flicker-strike",
    ),
  );
  const hasActiveLeap = Boolean(runtime.activeLeap?.active);
  const hasActiveBurrow = Boolean(runtime.activeBurrow?.active);
  const hasActiveObelisk = Boolean(game.evolutionRuntime?.obeliskForm);
  const hasResourceMods = recipeHasResourceMods(movementAbility.powerRecipe, {
    ...game,
    powerLab: runtime,
  });
  if (
    hasActiveBullRush ||
    hasActiveRammingRoll ||
    hasActiveCycloneOrFlicker ||
    hasActiveLeap ||
    hasActiveBurrow ||
    hasActiveObelisk ||
    onCooldown ||
    (!hasResourceMods && actor.mana < movementAbility.manaCost)
  ) {
    return { castSucceeded: false, gameplay: game, wanderer: actor };
  }
  const safeMult = getEffectiveDodgeCooldownMultiplier(
    game,
    world,
    actor.position,
  );
  const scaledCooldownSeconds =
    computeScaledCooldownSeconds(movementAbility.cooldownSeconds, game.stats) *
    safeMult;
  // First press of a manual-burst flicker-strike (e.g. Wildfire Flash): hop immediately and open recast window.
  const evoMoveSkill = findEvolutionSkillByAbilityId(movementAbility.id);
  if (evoMoveSkill?.pair.movement.params.visualTheme === "starfall-hop") {
    const hopRes = startStarfallHop(
      game,
      actor.position,
      resolvedAim,
      movementAbility.id,
      safeMult,
      worldAdapter.resolveCollision,
      options?.cursorWorld,
    );
    const hopTargetDx =
      (hopRes.gameplay.evolutionRuntime?.starfallHop?.target.x ??
        actor.position.x) - actor.position.x;
    const facingDx = Math.abs(hopTargetDx) > 0.05 ? hopTargetDx : resolvedAim.x;
    const nextFacing: -1 | 1 =
      Math.abs(facingDx) > 0.01 ? (facingDx > 0 ? 1 : -1) : actor.facing;
    return {
      castSucceeded: true,
      gameplay: hopRes.gameplay,
      wanderer: {
        ...actor,
        dodgeBufferRemainingSeconds: 0,
        facing: nextFacing,
        lungeRemainingSeconds: 0,
        mana: Math.max(0, actor.mana - movementAbility.manaCost),
        mode: "paused",
        target: { ...actor.position },
        velocity: { x: 0, y: 0 },
      },
    };
  }
  if (
    evoMoveSkill?.pair.movement.mechanic === "flicker-strike" &&
    evoMoveSkill.pair.movement.params.manualBurst
  ) {
    const moveParams = evoMoveSkill.pair.movement.params;
    const hops =
      typeof moveParams.hops === "number"
        ? Math.max(1, Math.round(moveParams.hops))
        : 5;
    const maxHopRange =
      typeof moveParams.maxHopRange === "number"
        ? Math.max(2, moveParams.maxHopRange)
        : 5.5;
    const windowSeconds =
      typeof moveParams.recastWindowSeconds === "number"
        ? Math.max(0.4, moveParams.recastWindowSeconds)
        : 1.5;
    const manualHop = executeManualFlickerHop(
      game,
      actor,
      movementAbility.id,
      movementAbility.color,
      resolvedAim,
      worldAdapter,
      {
        cooldownSeconds: scaledCooldownSeconds,
        damageRatio: 0.85,
        hopsRemaining: hops,
        isFirstHop: true,
        manaCost: movementAbility.manaCost,
        maxHopRange,
        maxHops: hops,
        skillKey: evoMoveSkill.key,
        visitedEnemyIds: [],
        windowSeconds,
      },
    );
    if (manualHop.castSucceeded) {
      return manualHop;
    }
    // No enemy in range on press #1: fall through to standard 4u fallback blink.
  }
  const cast = (recipe: PowerRecipe) =>
    executeRecipeCast(
      { ...game, powerLab: runtime },
      runtime,
      recipe,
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
  const evolution = prepareEvolutionMovement(
    game,
    movementAbility,
    movementAbility.powerRecipe,
    actor.position,
    resolvedAim,
  );
  const exec = cast(evolution?.recipe ?? movementAbility.powerRecipe);
  if (exec.rejected) {
    return {
      castSucceeded: false,
      gameplay: { ...game, powerLab: exec.runtime },
      wanderer: actor,
    };
  }
  const manaSpent = exec.manaSpent ?? movementAbility.manaCost;
  const baseNextWanderer = exec.updatedWanderer ?? actor;
  let nextFacing: -1 | 1 = actor.facing;
  if (Math.abs(resolvedAim.x) > 0.01) {
    nextFacing = resolvedAim.x > 0 ? 1 : -1;
  }
  const previousEffectIds = new Set(
    (runtime.activeMovementEffects ?? []).map((fx) => fx.id),
  );
  const spawnedBullRush = Boolean(
    exec.runtime.activeMovementEffects?.some(
      (fx) => fx.kind === "bull-rush" && !previousEffectIds.has(fx.id),
    ),
  );
  const spawnedHeldRoll = Boolean(
    exec.runtime.activeMovementEffects?.some(
      (fx) =>
        fx.kind === "ramming-roll" &&
        fx.heldMode &&
        !previousEffectIds.has(fx.id),
    ),
  );
  const spawnedHeldCyclone = Boolean(
    exec.runtime.activeMovementEffects?.some(
      (fx) =>
        fx.kind === "cyclone" && fx.heldMode && !previousEffectIds.has(fx.id),
    ),
  );
  const spawnedHeldLeap = Boolean(
    exec.runtime.activeLeap?.active &&
      exec.runtime.activeLeap.charging &&
      exec.runtime.activeLeap !== runtime.activeLeap,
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
  const nextCooldowns =
    chargeState ||
    spawnedBullRush ||
    spawnedHeldRoll ||
    spawnedHeldCyclone ||
    spawnedHeldLeap
      ? exec.gameplay.abilityCooldowns
      : {
          ...exec.gameplay.abilityCooldowns,
          [movementAbility.id]: scaledCooldownSeconds,
        };
  const empoweredRuntime = evolution
    ? empowerEvolutionMovement(runtime, exec.runtime, game.level)
    : exec.runtime;
  let nextPowerLab =
    spawnedBullRush || spawnedHeldRoll || spawnedHeldCyclone
      ? {
          ...empoweredRuntime,
          activeMovementEffects: empoweredRuntime.activeMovementEffects?.map(
            (fx) => {
              const isNewBullRush =
                fx.kind === "bull-rush" && !previousEffectIds.has(fx.id);
              const isNewHeldRoll =
                fx.kind === "ramming-roll" &&
                fx.heldMode &&
                !previousEffectIds.has(fx.id);
              const isNewHeldCyclone =
                fx.kind === "cyclone" &&
                fx.heldMode &&
                !previousEffectIds.has(fx.id);
              if (!isNewBullRush && !isNewHeldRoll && !isNewHeldCyclone) {
                return fx;
              }
              return {
                ...fx,
                deferredCooldownAbilityId: movementAbility.id,
                deferredCooldownSeconds: chargeState
                  ? undefined
                  : scaledCooldownSeconds,
              };
            },
          ),
        }
      : empoweredRuntime;
  if (spawnedHeldLeap && nextPowerLab.activeLeap) {
    nextPowerLab = {
      ...nextPowerLab,
      activeLeap: {
        ...nextPowerLab.activeLeap,
        deferredCooldownAbilityId: movementAbility.id,
        deferredCooldownSeconds: chargeState
          ? undefined
          : scaledCooldownSeconds,
      },
    };
  }
  let nextGameplay: GameplayState = {
    ...exec.gameplay,
    abilityCharges: nextCharges,
    abilityCooldowns: nextCooldowns,
    powerLab: nextPowerLab,
  };
  if (evolution) {
    nextGameplay = queueEvolutionMovement(
      nextGameplay,
      evolution.key,
      actor.position,
      resolvedAim,
      movementAbility.color,
    );
  }
  const pylonDash = detonateFrostPylonsAlongDash(
    nextGameplay,
    actor.position,
    baseNextWanderer.position,
  );
  nextGameplay = pylonDash.gameplay;
  return {
    castSucceeded: true,
    gameplay: nextGameplay,
    wanderer: {
      ...baseNextWanderer,
      dodgeBufferRemainingSeconds: 0,
      lungeRemainingSeconds: 0,
      mode: "paused",
      target: { ...baseNextWanderer.position },
      velocity: { x: 0, y: 0 },
      ...(pylonDash.detonatedCount > 0
        ? {
            dodgeCooldownRemainingSeconds: 0,
            dodgeReadyFlashSeconds: Math.max(
              baseNextWanderer.dodgeReadyFlashSeconds,
              0.25,
            ),
          }
        : {}),
      facing: nextFacing,
      health: Math.min(
        exec.gameplay.stats.maxHealth,
        Math.max(0, baseNextWanderer.health + exec.playerHealAmount),
      ),
      mana: resolvePostCastMana(
        actor.mana,
        exec.gameplay.stats.maxMana,
        manaSpent,
        exec,
      ),
      maxHealth: exec.gameplay.stats.maxHealth,
    },
  };
}
