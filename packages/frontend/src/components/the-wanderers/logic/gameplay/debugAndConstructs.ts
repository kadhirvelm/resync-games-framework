/**
 * @file Item pickup effect application, relic/passive dropping, admin debug
 * item/enemy spawners, and Enemy Lab / Boss Lab construct spawning & manual
 * attack rehearsal helpers extracted from `gameplayLoop.ts`.
 */

import {
  extractBossVisualKey,
  tagBossVfxOutputs,
} from "../../data/bossParticleSet";
import { getEnemyVisualSet } from "../../data/enemyVisualSet";
import {
  ENEMY_ARCHETYPES,
  type EnemyArchetype,
  type ItemDefinition,
} from "../../data/regionContent";
import {
  type BossConstructBlueprint,
  cloneBossConstruct,
  createInitialBossRuntime,
  executeBossAttackSlot,
  getActiveBossAttackSlot,
  getActiveBossPhase,
  projectBossPhaseToEnemyConstruct,
} from "../bossLab";
import {
  cloneEnemyConstruct,
  createInitialBehaviorRuntime,
  createSwarmerMinionBlueprint,
  type EnemyConstructBlueprint,
  executeEnemyPowerSlot,
} from "../enemyLab";
import {
  type EnemyInstance,
  type GameplayState,
  type ItemPickupEffects,
  type WorldItemPickup,
} from "../gameplayTypes";
import { DEFAULT_WANDERER_CONFIG, type GridPoint } from "../wandererSimulation";
import { addCompanionModifiers } from "./companionsRuntime";
import { addMeleeModifiers, addRangedModifiers } from "./loadout";
import {
  activateAura,
  addAuraModifiers,
  addCooldownRefundRule,
  addPassive,
  addPassiveTrigger,
} from "./modifiersAndAuras";
import { computeDerivedStats, getChosenCustomEvolution } from "./stats";

/**
 * Applies attached item pickup effects (passives, triggers, cooldown loops,
 * auras, and ranged/melee/companion modifiers) onto a gameplay state.
 * @param gameplay - Current gameplay state
 * @param effects - Effect bundle attached to a custom/sandbox item
 * @returns Updated gameplay state with all attached effects active
 */
export function applyItemPickupEffects(
  gameplay: GameplayState,
  effects: ItemPickupEffects,
): GameplayState {
  let next = gameplay;
  if (effects.passives) {
    for (const passive of effects.passives) {
      next = addPassive(next, passive);
    }
  }
  if (effects.passiveTriggers) {
    for (const trigger of effects.passiveTriggers) {
      next = addPassiveTrigger(next, trigger);
    }
  }
  if (effects.cooldownRefundRules) {
    for (const rule of effects.cooldownRefundRules) {
      next = addCooldownRefundRule(next, rule);
    }
  }
  if (effects.auraModifiers && effects.auraModifiers.length > 0) {
    next = addAuraModifiers(next, effects.auraModifiers);
  }
  if (effects.auraIds) {
    for (const auraId of effects.auraIds) {
      next = activateAura(next, auraId);
    }
  }
  if (effects.rangedModifiers && effects.rangedModifiers.length > 0) {
    next = addRangedModifiers(next, effects.rangedModifiers);
  }
  if (effects.meleeModifiers && effects.meleeModifiers.length > 0) {
    next = addMeleeModifiers(next, effects.meleeModifiers);
  }
  if (effects.companionModifiers && effects.companionModifiers.length > 0) {
    next = addCompanionModifiers(next, effects.companionModifiers);
  }
  return next;
}

/**
 * Drops a collected relic from `gameplay.collectedItems` back into the world as a
 * physical `WorldItemPickup` (optionally near a chosen ally for co-op gifting).
 * Removes any passives tied to that relic via `attachedPassiveIds` and re-attaches
 * them onto the dropped pickup so ownership transfers cleanly.
 * @param gameplay - Current gameplay state
 * @param itemIndex - Zero-based index inside `gameplay.collectedItems`
 * @param dropPoint - World coordinate where the dropped relic lands
 * @param recipientLabel - Optional ally name when gifting in co-op
 * @returns Updated gameplay state, status flag, and feedback message
 */
export function dropCollectedRelic(
  gameplay: GameplayState,
  itemIndex: number,
  dropPoint: GridPoint,
  recipientLabel?: string,
): { gameplay: GameplayState; message: string; ok: boolean } {
  const item = gameplay.collectedItems[itemIndex];
  if (!item) {
    return { gameplay, message: "Relic not found.", ok: false };
  }

  const nextCollected = gameplay.collectedItems.filter(
    (_, idx) => idx !== itemIndex,
  );
  const detachedIds = new Set(item.attachedPassiveIds ?? []);
  // Only drop a passive if no remaining collected relic still grants that same passive ID
  const stillHeldIds = new Set(
    nextCollected.flatMap((entry) => entry.attachedPassiveIds ?? []),
  );
  const detachedPassives = gameplay.passives.filter(
    (p) => detachedIds.has(p.id) && !stillHeldIds.has(p.id),
  );
  const nextPassives =
    detachedPassives.length > 0
      ? gameplay.passives.filter(
          (p) => !(detachedIds.has(p.id) && !stillHeldIds.has(p.id)),
        )
      : gameplay.passives;

  const chosenEvo = getChosenCustomEvolution(gameplay);
  const nextStats = computeDerivedStats(
    gameplay.level,
    nextCollected,
    gameplay.affinityPath,
    DEFAULT_WANDERER_CONFIG,
    gameplay.allocatedStats,
    gameplay.activeCustomPassives ?? [],
    chosenEvo,
    gameplay.evolutionTier,
    gameplay.evolutionFormId,
    gameplay.evolutionTier2FormId,
    gameplay.evolutionTier3FormId,
  );

  const pickupId = `dropped-item-${item.id}-${gameplay.nextEffectId}`;
  const droppedPickup: WorldItemPickup = {
    hidden: false,
    id: pickupId,
    item,
    ...(detachedPassives.length > 0
      ? { onPickup: { passives: detachedPassives } }
      : {}),
    point: { ...dropPoint },
  };
  const message = recipientLabel
    ? `Sent ${item.name} to ${recipientLabel}.`
    : `Dropped ${item.name}.`;

  return {
    gameplay: {
      ...gameplay,
      collectedItems: nextCollected,
      itemPickups: [...gameplay.itemPickups, droppedPickup],
      nextEffectId: gameplay.nextEffectId + 1,
      passives: nextPassives,
      stats: nextStats,
      toast: {
        accentColor: item.color,
        body: recipientLabel
          ? `${item.name} landed beside ${recipientLabel}.`
          : `${item.name} is on the ground for you or an ally to pick up.`,
        remainingSeconds: 3,
        title: recipientLabel
          ? `Gifted · ${item.name}`
          : `Dropped · ${item.name}`,
      },
    },
    message,
    ok: true,
  };
}

/**
 * Drops a standalone passive from `gameplay.passives` into the world as a
 * physical token pickup so you or an ally can pick it up.
 * @param gameplay - Current gameplay state
 * @param passiveId - ID of the passive to drop
 * @param dropPoint - World coordinate where the token lands
 * @param recipientLabel - Optional ally name when gifting in co-op
 * @returns Updated gameplay state, status flag, and feedback message
 */
export function dropStandalonePassive(
  gameplay: GameplayState,
  passiveId: string,
  dropPoint: GridPoint,
  recipientLabel?: string,
): { gameplay: GameplayState; message: string; ok: boolean } {
  const passive = gameplay.passives.find((p) => p.id === passiveId);
  if (!passive) {
    return { gameplay, message: "Passive not found.", ok: false };
  }
  const nextPassives = gameplay.passives.filter((p) => p.id !== passiveId);
  const pickupId = `dropped-passive-${passive.id}-${gameplay.nextEffectId}`;
  const tokenPickup: WorldItemPickup = {
    hidden: false,
    id: pickupId,
    item: {
      attachedPassiveIds: [passive.id],
      attackBonus: 0,
      color: passive.color,
      description: passive.description,
      flavor: "A crystallized combat passive.",
      id: `passive-token-${passive.id}`,
      maxHealthBonus: 0,
      moveSpeedBonus: 0,
      name: passive.name,
      rarity: "rare",
      shortTag: passive.name,
    },
    onPickup: { passives: [passive] },
    point: { ...dropPoint },
  };
  const message = recipientLabel
    ? `Sent ${passive.name} to ${recipientLabel}.`
    : `Dropped ${passive.name}.`;

  return {
    gameplay: {
      ...gameplay,
      itemPickups: [...gameplay.itemPickups, tokenPickup],
      nextEffectId: gameplay.nextEffectId + 1,
      passives: nextPassives,
      toast: {
        accentColor: passive.color,
        body: recipientLabel
          ? `${passive.name} landed beside ${recipientLabel}.`
          : `${passive.name} is on the ground for you or an ally to pick up.`,
        remainingSeconds: 3,
        title: recipientLabel
          ? `Gifted · ${passive.name}`
          : `Dropped · ${passive.name}`,
      },
    },
    message,
    ok: true,
  };
}

/**
 * Grants a custom item immediately (bypassing the ground pickup) and applies
 * its flat stat bonuses and attached `ItemPickupEffects`.
 * @param gameplay - Current gameplay state
 * @param item - Item definition to grant
 * @param onPickup - Optional effect bundle attached to the item
 * @returns Updated gameplay state and any HP heal from `maxHealthBonus`
 */
export function grantDebugItem(
  gameplay: GameplayState,
  item: ItemDefinition,
  onPickup?: ItemPickupEffects,
): { gameplay: GameplayState; healAmount: number } {
  const collectedItems = [...gameplay.collectedItems, item];
  const stats = computeDerivedStats(
    gameplay.level,
    collectedItems,
    gameplay.affinityPath,
    DEFAULT_WANDERER_CONFIG,
    gameplay.allocatedStats,
    gameplay.activeCustomPassives ?? [],
    getChosenCustomEvolution(gameplay),
    gameplay.evolutionTier,
    gameplay.evolutionFormId,
    gameplay.evolutionTier2FormId,
    gameplay.evolutionTier3FormId,
  );
  let next: GameplayState = {
    ...gameplay,
    collectedItems,
    runStats: {
      ...gameplay.runStats,
      itemsFound: gameplay.runStats.itemsFound + 1,
    },
    stats,
    toast: {
      accentColor: item.color,
      body: item.description,
      id: `granted-relic:${item.id}:${gameplay.nextEffectId}`,
      remainingSeconds: 3.6,
      target: {
        page: "Boosts",
        relicId: item.id,
      },
      title: `Granted · ${item.name}`,
    },
  };
  if (onPickup) {
    next = applyItemPickupEffects(next, onPickup);
  }
  return { gameplay: next, healAmount: Math.max(0, item.maxHealthBonus) };
}

/**
 * Drops a custom item pedestal into the world at `point` with optional
 * passive/trigger/modifier effects attached on pickup.
 * @param gameplay - Current gameplay state
 * @param item - Item definition displayed on the pedestal
 * @param point - World coordinate to drop the pedestal
 * @param onPickup - Optional effect bundle applied when walked over
 * @returns Updated gameplay state containing the new world item pickup
 */
export function spawnDebugItem(
  gameplay: GameplayState,
  item: ItemDefinition,
  point: GridPoint,
  onPickup?: ItemPickupEffects,
): GameplayState {
  const pickup: WorldItemPickup = {
    hidden: false,
    id: `debug-item-${gameplay.nextEffectId}`,
    item,
    onPickup,
    point: { ...point },
  };
  return {
    ...gameplay,
    itemPickups: [...gameplay.itemPickups, pickup],
    nextEffectId: gameplay.nextEffectId + 1,
  };
}

/**
 * Spawns an enemy directly at `point` for sandbox/admin combat testing.
 * @param gameplay - Current gameplay state
 * @param kind - Enemy archetype (`slime`, `sprite`, `meadow-boss`)
 * @param point - World spawn coordinate
 * @param isAlpha - Whether to spawn as an Alpha variant
 * @returns Updated gameplay state with the spawned enemy
 */
export function spawnDebugEnemy(
  gameplay: GameplayState,
  kind: EnemyArchetype["kind"],
  point: GridPoint,
  isAlpha = false,
): GameplayState {
  const arch = ENEMY_ARCHETYPES[kind];
  const maxHealth = isAlpha
    ? Math.round(arch.maxHealth * 1.75)
    : arch.maxHealth;
  const spawned: EnemyInstance = {
    attackCooldownSeconds: 0.5,
    bleedDamagePerSecond: 0,
    bleedRemainingSeconds: 0,
    bleedTickAccumulator: 0,
    burnDamagePerSecond: 0,
    burnRemainingSeconds: 0,
    burnTickAccumulator: 0,
    chillRemainingSeconds: 0,
    confusionBuildup: 0,
    confusionRemainingSeconds: 0,
    facing: 1,
    health: maxHealth,
    hitFlashSeconds: 0,
    hitRecoilDir: { x: 0, y: 0 },
    homePoint: { ...point },
    id: `debug-${kind}-${gameplay.nextEffectId}`,
    isAlpha,
    isBoss: arch.isBoss,
    kind,
    marks: [],
    maxHealth,
    name: isAlpha ? `Alpha ${arch.name}` : arch.name,
    patrolPhase: gameplay.nextEffectId * 0.7,
    poisonDamagePerSecond: 0,
    poisonRemainingSeconds: 0,
    poisonStacks: 0,
    poisonTickAccumulator: 0,
    position: { ...point },
    ring: arch.ring,
    stunRemainingSeconds: 0,
    telegraphRemainingSeconds: 0,
    telegraphTarget: null,
    velocity: { x: 0, y: 0 },
  };
  return {
    ...gameplay,
    enemies: [...gameplay.enemies, spawned],
    nextEffectId: gameplay.nextEffectId + 1,
  };
}

/**
 * Spawns a custom Enemy Lab construct at the given world point with its full
 * movement behavior, interaction traits, and Power Lab loadout.
 * @param gameplay - Current gameplay state
 * @param blueprint - Authored enemy construct blueprint
 * @param point - World spawn coordinates
 * @param splitGeneration - Optional split depth (`0` for original)
 * @returns Updated gameplay state with the spawned enemy construct
 */
/**
 * Maps an authored Enemy Lab construct blueprint to its shipped hand-drawn
 * visual set key when one exists so Enemy Lab spawns & debug summons match
 * the live world artwork instead of falling back to procedural shapes.
 */
export function resolveConstructVisualSetKey(
  blueprint: EnemyConstructBlueprint,
):
  | "acorn-sproutling"
  | "rootcaller"
  | "loam-burrower"
  | "stoneback-mimic"
  | "mushroom-archer"
  | "moss-slime"
  | "training-dummy"
  | undefined {
  if (blueprint.id === "preset-brood-caller-swarmer") {
    return "acorn-sproutling";
  }
  if (blueprint.id.endsWith("-swarmer")) return "moss-slime";
  switch (blueprint.id) {
    case "preset-brood-caller":
      return "rootcaller";
    case "preset-burrow-mole":
      return "loam-burrower";
    case "preset-chest-mimic":
      return "stoneback-mimic";
    case "preset-target-dummy":
      return "training-dummy";
    case "preset-thorn-skirmisher":
      return "mushroom-archer";
    default:
      return undefined;
  }
}

export function spawnEnemyConstruct(
  gameplay: GameplayState,
  blueprint: EnemyConstructBlueprint,
  point: GridPoint,
  splitGeneration = 0,
): GameplayState {
  const cloned = cloneEnemyConstruct(blueprint);
  const arch = ENEMY_ARCHETYPES[cloned.baseKind];
  const idNum = gameplay.nextEffectId;
  const visualSetKey = resolveConstructVisualSetKey(cloned);
  const spawned: EnemyInstance = {
    attackCooldownSeconds: 0.6,
    behaviorState: createInitialBehaviorRuntime(cloned, idNum, splitGeneration),
    bleedDamagePerSecond: 0,
    bleedRemainingSeconds: 0,
    bleedTickAccumulator: 0,
    burnDamagePerSecond: 0,
    burnRemainingSeconds: 0,
    burnTickAccumulator: 0,
    chillRemainingSeconds: 0,
    confusionBuildup: 0,
    confusionRemainingSeconds: 0,
    construct: cloned,
    ...(cloned.id.endsWith("-swarmer") ? { encounterRewardXp: 0 } : {}),
    facing: 1,
    health: cloned.stats.maxHealth,
    hitFlashSeconds: 0,
    hitRecoilDir: { x: 0, y: 0 },
    homePoint: { ...point },
    id: `construct-${cloned.id}-${idNum}`,
    isAlpha: false,
    isBoss: arch.isBoss,
    kind: cloned.baseKind,
    marks: [],
    maxHealth: cloned.stats.maxHealth,
    name: cloned.name,
    patrolPhase: idNum * 0.7,
    poisonDamagePerSecond: 0,
    poisonRemainingSeconds: 0,
    poisonStacks: 0,
    poisonTickAccumulator: 0,
    position: { ...point },
    ring: arch.ring,
    stunRemainingSeconds: 0,
    telegraphRemainingSeconds: 0,
    telegraphTarget: null,
    velocity: { x: 0, y: 0 },
    ...(visualSetKey ? { visualSet: getEnemyVisualSet(visualSetKey) } : {}),
  };
  return {
    ...gameplay,
    enemies: [...gameplay.enemies, spawned],
    nextEffectId: idNum + 1,
  };
}

/**
 * Forces spawned Enemy Lab construct(s) to immediately execute their active
 * attack pattern (`spiral-barrage`, `cross-volley`, `mortar-lob`, `summon-adds`,
 * melee, ranged, beam, area, ward, or pulse) toward `playerPos`, rotating
 * `nextPowerSlotIndex` and `patternStep` on each call.
 *
 * @param gameplay - Current gameplay state
 * @param playerPos - Current player position used as target
 * @param resolveCollision - World collision clamp for summoned minions
 * @param targetEnemyId - Optional single enemy ID; when omitted, triggers every spawned construct
 * @returns Updated gameplay state and how many enemies fired
 */
export function triggerEnemyConstructAttack(
  gameplay: GameplayState,
  playerPos: GridPoint,
  resolveCollision: (point: GridPoint) => GridPoint = (p) => p,
  targetEnemyId?: string,
): { gameplay: GameplayState; triggeredCount: number } {
  const nextIdRef = { value: gameplay.nextEffectId };
  const nextProjectiles = [...gameplay.projectiles];
  const nextGroundHazards = [...gameplay.groundHazards];
  const nextEffects = [...gameplay.activeEffects];
  const pendingSummons: Array<{
    blueprint: EnemyConstructBlueprint;
    count: number;
    origin: GridPoint;
    ring: 1 | 2 | 3;
  }> = [];
  let triggeredCount = 0;

  const updatedEnemies = gameplay.enemies.map((enemy) => {
    if (targetEnemyId && enemy.id !== targetEnemyId) return enemy;
    if (!enemy.construct || !enemy.behaviorState) return enemy;
    if (enemy.health <= 0) return enemy;
    const slots = enemy.construct.powerSlots;
    if (slots.length === 0) return enemy;

    const slotIndex = enemy.behaviorState.nextPowerSlotIndex % slots.length;
    const slot = slots[slotIndex];
    if (!slot) return enemy;

    const exec = executeEnemyPowerSlot(
      slot,
      enemy.position,
      playerPos,
      enemy.construct.stats.attackDamage,
      enemy.construct.accentColor,
      nextIdRef,
      enemy.behaviorState.patternStep,
    );
    nextProjectiles.push(...exec.projectiles);
    nextGroundHazards.push(...exec.groundHazards);
    nextEffects.push(...exec.effects);
    if (exec.summonedAdds > 0) {
      pendingSummons.push({
        blueprint: enemy.construct,
        count: exec.summonedAdds,
        origin: { ...enemy.position },
        ring: enemy.ring,
      });
    }
    triggeredCount += 1;

    const dx = playerPos.x - enemy.position.x;
    return {
      ...enemy,
      attackCooldownSeconds: enemy.construct.stats.attackCooldownSeconds,
      behaviorState: {
        ...enemy.behaviorState,
        barrierAmount: enemy.behaviorState.barrierAmount + exec.barrierGain,
        nextPowerSlotIndex: (slotIndex + 1) % slots.length,
        patternStep: enemy.behaviorState.patternStep + 1,
      },
      facing:
        Math.abs(dx) > 0.05 ? ((dx > 0 ? 1 : -1) as -1 | 1) : enemy.facing,
      telegraphRemainingSeconds: 0,
      telegraphTarget: null,
    };
  });

  let nextGameplay: GameplayState = {
    ...gameplay,
    activeEffects: nextEffects,
    enemies: updatedEnemies,
    groundHazards: nextGroundHazards,
    nextEffectId: nextIdRef.value,
    projectiles: nextProjectiles,
  };

  for (const sum of pendingSummons) {
    const minionBp = createSwarmerMinionBlueprint(sum.blueprint);
    for (let i = 0; i < sum.count; i += 1) {
      const angle = (i / Math.max(1, sum.count)) * Math.PI * 2;
      const pt = resolveCollision({
        x: sum.origin.x + Math.cos(angle) * 1.35,
        y: sum.origin.y + Math.sin(angle) * 1.35,
      });
      nextGameplay = spawnEnemyConstruct(nextGameplay, minionBp, pt, 1);
    }
  }

  return { gameplay: nextGameplay, triggeredCount };
}

/**

 * Spawns a custom Boss Lab encounter at the given world point with its full
 * multi-phase deck, cadence punish window, and colossal silhouette.
 * @param gameplay - Current gameplay state
 * @param blueprint - Authored boss construct blueprint
 * @param point - World spawn coordinates
 * @returns Updated gameplay state with the spawned boss
 */
export function spawnBossConstruct(
  gameplay: GameplayState,
  blueprint: BossConstructBlueprint,
  point: GridPoint,
): GameplayState {
  const cloned = cloneBossConstruct(blueprint);
  const projected = projectBossPhaseToEnemyConstruct(cloned, 0);
  const idNum = gameplay.nextEffectId;
  const spawned: EnemyInstance = {
    attackCooldownSeconds: 0.75,
    behaviorState: createInitialBehaviorRuntime(projected, idNum, 0),
    bleedDamagePerSecond: 0,
    bleedRemainingSeconds: 0,
    bleedTickAccumulator: 0,
    bossActivated: true,
    bossConstruct: cloned,
    bossRuntime: createInitialBossRuntime(),
    burnDamagePerSecond: 0,
    burnRemainingSeconds: 0,
    burnTickAccumulator: 0,
    chillRemainingSeconds: 0,
    confusionBuildup: 0,
    confusionRemainingSeconds: 0,
    construct: projected,
    facing: -1,
    health: cloned.stats.maxHealth,
    hitFlashSeconds: 0,
    hitRecoilDir: { x: 0, y: 0 },
    homePoint: { ...point },
    id: `boss-${cloned.id}-${idNum}`,
    isAlpha: false,
    isBoss: true,
    kind: "meadow-boss",
    marks: [],
    maxHealth: cloned.stats.maxHealth,
    name: cloned.name,
    patrolPhase: idNum * 0.5,
    poisonDamagePerSecond: 0,
    poisonRemainingSeconds: 0,
    poisonStacks: 0,
    poisonTickAccumulator: 0,
    position: { ...point },
    ring: 3,
    stunRemainingSeconds: 0,
    telegraphRemainingSeconds: 0,
    telegraphTarget: null,
    velocity: { x: 0, y: 0 },
  };
  return {
    ...gameplay,
    enemies: [...gameplay.enemies, spawned],
    nextEffectId: idNum + 1,
    toast: {
      accentColor: cloned.accentColor,
      body: cloned.tagline,
      remainingSeconds: 3.6,
      title: `${cloned.name} · ${cloned.subtitle}`,
    },
  };
}

/**
 * Forces active Boss Lab construct(s) in the live world to either fire their
 * next rotation attack immediately (`"attack"`) or jump to their next HP phase (`"next-phase"`).
 */
export function triggerBossConstructAction(
  gameplay: GameplayState,
  playerPos: GridPoint,
  action: "attack" | "next-phase",
): { gameplay: GameplayState; triggeredCount: number } {
  const nextIdRef = { value: gameplay.nextEffectId };
  const nextProjectiles = [...gameplay.projectiles];
  const nextGroundHazards = [...gameplay.groundHazards];
  const nextEffects = [...gameplay.activeEffects];
  let triggeredCount = 0;

  const updated = gameplay.enemies.map((enemy) => {
    if (!enemy.bossConstruct || !enemy.bossRuntime || enemy.health <= 0) {
      return enemy;
    }
    if (action === "next-phase") {
      const phase =
        enemy.bossConstruct.phases[enemy.bossRuntime.activePhaseIndex + 1];
      if (!phase) return enemy;
      triggeredCount += 1;
      const targetHp =
        phase.transition === "rebirth-bar"
          ? 1
          : Math.floor((enemy.maxHealth * phase.triggerHpPercent) / 100);
      return { ...enemy, health: Math.min(enemy.health, targetHp) };
    }
    triggeredCount += 1;

    const slot = getActiveBossAttackSlot(
      enemy.bossConstruct,
      enemy.bossRuntime,
    );
    if (!slot) return enemy;
    const exec = executeBossAttackSlot(
      enemy.bossConstruct,
      slot,
      enemy.position,
      playerPos,
      nextIdRef,
      enemy.bossRuntime.patternStep,
    );
    tagBossVfxOutputs(extractBossVisualKey(enemy.visualSet), exec);
    nextProjectiles.push(...exec.projectiles);
    nextGroundHazards.push(...exec.groundHazards);
    nextEffects.push(...exec.effects);
    const phaseSlotsLen = Math.max(
      1,
      getActiveBossPhase(
        enemy.bossConstruct,
        enemy.bossRuntime.activePhaseIndex,
      ).attackSlots.length,
    );
    return {
      ...enemy,
      bossRuntime: {
        ...enemy.bossRuntime,
        activeMechanic: exec.activeMechanic ?? enemy.bossRuntime.activeMechanic,
        nextSlotIndex: (enemy.bossRuntime.nextSlotIndex + 1) % phaseSlotsLen,
        patternStep: enemy.bossRuntime.patternStep + 1,
        vulnerableRemainingSeconds: 0,
      },
      telegraphRemainingSeconds: 0,
      telegraphTarget: null,
    };
  });

  return {
    gameplay: {
      ...gameplay,
      activeEffects: nextEffects,
      enemies: updated,
      groundHazards: nextGroundHazards,
      nextEffectId: nextIdRef.value,
      projectiles: nextProjectiles,
    },
    triggeredCount,
  };
}
