/**
 * @file Contagious curse/infection mechanics (Bluefire Curse, Mycelium Infection)
 * and conditional burst-multiplier (`applyBurstVersus`) helpers extracted from
 * `gameplayLoop.ts`.
 */

import { getEvolutionCompanionVisualSet } from "../../data/companionVisualSet";
import { type BluefireCurseConfig } from "../abilities";
import { type CompanionInstance } from "../companions";
import { type EvolutionVersus } from "../evolutionSkills";
import {
  type BluefireCurseState,
  type EnemyInstance,
  type GameplayEvent,
  type GameplayState,
} from "../gameplayTypes";
import { type GridPoint } from "../wandererSimulation";

/** Health ratio below which an enemy counts as "wounded" for bonus effects. */
export const WOUNDED_HEALTH_RATIO = 1 / 3;

/** Seconds between continual mycelium infection damage ticks. */
export const MYCELIUM_TICK_INTERVAL_SECONDS = 0.5;

/** Seconds between attempts by an infected host to spread to a nearby neighbor. */
export const MYCELIUM_SPREAD_INTERVAL_SECONDS = 0.85;

/** Maximum neighboring enemies infected by a single Bluefire Curse death. */
const BLUEFIRE_DEATH_SPREAD_TARGETS = 3;

/** Queued death event for an enemy afflicted by Bluefire Curse. */
export interface BluefireDeathEvent {
  curse: BluefireCurseConfig | BluefireCurseState;
  position: GridPoint;
  sourceId: string;
}

/**
 * Records a cursed enemy death so Bluefire Curse spreads to nearby enemies and
 * raises a temporary burning skull companion.
 * @param enemy - Defeated enemy
 * @param fallbackCurse - Optional curse payload from the killing strike
 * @param queue - Mutable death event queue for this tick
 */
export function maybeQueueBluefireDeath(
  enemy: EnemyInstance,
  fallbackCurse: BluefireCurseConfig | undefined,
  queue: BluefireDeathEvent[],
): void {
  const curse = enemy.bluefireCurse ?? fallbackCurse;
  if (!curse) return;
  queue.push({
    curse,
    position: { ...enemy.position },
    sourceId: enemy.id,
  });
}

/**
 * Applies or refreshes a contagious Bluefire Curse on an enemy without
 * weakening an existing stronger curse, and ensures the enemy is burning.
 * @param enemy - Target enemy
 * @param config - Bluefire Curse configuration
 * @returns Enemy with updated `bluefireCurse` and `burn` timers
 */
export function applyBluefireCurse(
  enemy: EnemyInstance,
  config: BluefireCurseConfig | BluefireCurseState,
): EnemyInstance {
  const prev = enemy.bluefireCurse;
  const incomingGen =
    "generationsRemaining" in config
      ? config.generationsRemaining
      : config.generations;
  const incomingSeconds =
    "remainingSeconds" in config ? config.remainingSeconds : config.seconds;
  return {
    ...enemy,
    bluefireCurse: {
      damagePerSecond: Math.max(
        prev?.damagePerSecond ?? 0,
        config.damagePerSecond,
      ),
      generationsRemaining: Math.max(
        prev?.generationsRemaining ?? 0,
        incomingGen,
      ),
      maxSkulls: Math.max(prev?.maxSkulls ?? 0, config.maxSkulls),
      remainingSeconds: Math.max(prev?.remainingSeconds ?? 0, incomingSeconds),
      skullBoltDamage: Math.max(
        prev?.skullBoltDamage ?? 0,
        config.skullBoltDamage,
      ),
      skullLifetimeSeconds: Math.max(
        prev?.skullLifetimeSeconds ?? 0,
        config.skullLifetimeSeconds,
      ),
      spreadRadius: Math.max(prev?.spreadRadius ?? 0, config.spreadRadius),
      tickAccumulator: prev?.tickAccumulator ?? 0,
    },
    burnDamagePerSecond: Math.max(
      enemy.burnDamagePerSecond,
      config.damagePerSecond,
    ),
    burnRemainingSeconds: Math.max(enemy.burnRemainingSeconds, incomingSeconds),
  };
}

/**
 * Resolves all cursed deaths for this tick: spreads the Bluefire Curse like an
 * infection to nearby living enemies and raises floating burning skull companions
 * that follow the Cinder Witchking and fire blue fire bolts.
 * @param state - Current gameplay state
 * @param deaths - Collected cursed enemy deaths
 * @param resolveCollision - World collision clamp for spawned skulls
 * @param events - Sound event sink
 * @returns Updated gameplay state with spread curses and raised burning skulls
 */
export function resolveBluefireCurseDeaths(
  state: GameplayState,
  deaths: readonly BluefireDeathEvent[],
  resolveCollision: (point: GridPoint) => GridPoint,
  events: GameplayEvent[],
): GameplayState {
  if (deaths.length === 0) return state;
  const nextEnemies = [...state.enemies];
  const nextEffects = [...state.activeEffects];
  let nextEffectId = state.nextEffectId;
  const existingOthers = state.companions.filter(
    (c) => c.archetypeId !== "bluefire-skull",
  );
  const existingSkulls = state.companions.filter(
    (c) => c.archetypeId === "bluefire-skull",
  );
  const spawnedSkulls: CompanionInstance[] = [];
  const skullVisualSet = getEvolutionCompanionVisualSet("bluefire-skull");
  let maxSkullsCap = 6;

  for (const death of deaths) {
    const curse = death.curse;
    maxSkullsCap = Math.max(maxSkullsCap, curse.maxSkulls);
    const gen =
      "generationsRemaining" in curse
        ? curse.generationsRemaining
        : curse.generations;

    // 1. Spread Bluefire Curse infection to nearest living neighbors on kill
    if (gen > 0) {
      const candidates: Array<{ dist: number; index: number }> = [];
      for (let i = 0; i < nextEnemies.length; i += 1) {
        const target = nextEnemies[i];
        if (!target || target.id === death.sourceId || target.health <= 0) {
          continue;
        }
        if (target.bluefireCurse && target.bluefireCurse.remainingSeconds > 2) {
          continue;
        }
        const dist = Math.hypot(
          target.position.x - death.position.x,
          target.position.y - death.position.y,
        );
        if (dist <= curse.spreadRadius) {
          candidates.push({ dist, index: i });
        }
      }
      candidates.sort((a, b) => a.dist - b.dist);
      for (const pick of candidates.slice(0, BLUEFIRE_DEATH_SPREAD_TARGETS)) {
        const target = nextEnemies[pick.index];
        if (!target) continue;
        nextEnemies[pick.index] = applyBluefireCurse(target, {
          damagePerSecond: curse.damagePerSecond,
          generations: gen - 1,
          maxSkulls: curse.maxSkulls,
          seconds: 5,
          skullBoltDamage: curse.skullBoltDamage,
          skullLifetimeSeconds: curse.skullLifetimeSeconds,
          spreadRadius: curse.spreadRadius,
        });
        nextEffects.push({
          affinity: "ember",
          angle: Math.atan2(
            target.position.y - death.position.y,
            target.position.x - death.position.x,
          ),
          color: "#38bdf8",
          durationSeconds: 0.56,
          id: `bluefire-spread-${nextEffectId}`,
          kind: "nova",
          origin: { ...target.position },
          radius: 1.25,
          remainingSeconds: 0.56,
          visualParticleSlot: "evo-bluefire",
          visualSourceKey: "player-ability",
        });
        nextEffectId += 1;
      }
    }

    // 2. Raise a floating burning skull companion at the fallen enemy's spot
    const spawnPos = resolveCollision({ ...death.position });
    const skullHealth = Math.max(30, Math.round(state.stats.maxHealth * 0.28));
    const burnMagnitude = Math.max(2, Math.round(curse.skullBoltDamage * 0.45));
    spawnedSkulls.push({
      accentColor: "#0ea5e9",
      affinity: "ember",
      archetypeId: "bluefire-skull",
      attackCooldownRemaining: 0.25,
      attackFlashSeconds: 0,
      attackStyle: "ranged-bolt",
      bodyColor: "#38bdf8",
      buffs: [],
      combatRole: "ranged",
      dismissOnDeath: true,
      facing: 1,
      health: skullHealth,
      id: `comp-bluefire-skull-${nextEffectId}`,
      isTemporary: true,
      maxLifetimeSeconds: curse.skullLifetimeSeconds,
      name: "Bluefire Skull",
      ownerPlayerId: "player",
      position: spawnPos,
      radius: 0.44,
      rangedModifiers: [],
      remainingLifetimeSeconds: curse.skullLifetimeSeconds,
      reviveRemainingSeconds: 0,
      slotIndex: existingSkulls.length + spawnedSkulls.length,
      stats: {
        aggroRadius: 11,
        attackCooldownSeconds: 0.95,
        attackDamage: curse.skullBoltDamage,
        attackRange: 8.5,
        critChance: 0.08,
        critMultiplier: 1.5,
        knockbackDistance: 0.2,
        maxHealth: skullHealth,
        moveSpeed: 6.4,
        reviveSeconds: 0,
      },
      statusEffects: [
        {
          durationSeconds: 3,
          kind: "burn",
          magnitude: burnMagnitude,
        },
      ],
      ...(skullVisualSet ? { visualSet: skullVisualSet } : {}),
    });
    nextEffectId += 1;
    nextEffects.push({
      affinity: "ember",
      angle: 0,
      color: "#38bdf8",
      durationSeconds: 0.52,
      id: `bluefire-skull-rise-${nextEffectId}`,
      kind: "nova",
      origin: { ...spawnPos },
      radius: 1.35,
      remainingSeconds: 0.52,
      visualParticleSlot: "evo-bluefire",
      visualSourceKey: "player-ability",
    });
    nextEffectId += 1;
    events.push("evo-curse");
  }

  const cappedSkulls = [...existingSkulls, ...spawnedSkulls].slice(
    -maxSkullsCap,
  );
  const reindexedCompanions = [...existingOthers, ...cappedSkulls].map(
    (comp, idx) => ({ ...comp, slotIndex: idx }),
  );
  return {
    ...state,
    activeEffects: nextEffects,
    companions: reindexedCompanions,
    enemies: nextEnemies,
    nextEffectId,
  };
}

/**
 * Applies or refreshes a contagious mycelium infection on an enemy without
 * weakening an existing stronger infection.
 * @param enemy - Target enemy
 * @param config - Infection payload from a burst, court, or neighboring host
 * @returns Enemy with updated `myceliumInfection`
 */
export function applyMyceliumInfection(
  enemy: EnemyInstance,
  config: {
    cascadePower?: number;
    damagePerSecond: number;
    generations: number;
    seconds: number;
    spreadRadius: number;
  },
): EnemyInstance {
  const prev = enemy.myceliumInfection;
  const incomingPower = config.cascadePower ?? 1;
  return {
    ...enemy,
    myceliumInfection: {
      cascadePower: Math.max(prev?.cascadePower ?? 0, incomingPower),
      damagePerSecond: Math.max(
        prev?.damagePerSecond ?? 0,
        config.damagePerSecond,
      ),
      generationsRemaining: Math.max(
        prev?.generationsRemaining ?? 0,
        config.generations,
      ),
      remainingSeconds: Math.max(prev?.remainingSeconds ?? 0, config.seconds),
      spreadCooldownSeconds: prev
        ? Math.min(prev.spreadCooldownSeconds, MYCELIUM_SPREAD_INTERVAL_SECONDS)
        : MYCELIUM_SPREAD_INTERVAL_SECONDS,
      spreadRadius: Math.max(prev?.spreadRadius ?? 0, config.spreadRadius),
      tickAccumulator: prev?.tickAccumulator ?? 0,
    },
  };
}

/**
 * Checks a burst's bonus condition and spends the status it asks for.
 * @param enemy - Enemy about to be hit
 * @param versus - Required state and its multiplier
 * @returns Enemy to damage and the multiplier to apply
 */
export function applyBurstVersus(
  enemy: EnemyInstance,
  versus: EvolutionVersus,
): { enemy: EnemyInstance; multiplier: number } {
  const active = {
    burn: enemy.burnRemainingSeconds > 0,
    chill: enemy.chillRemainingSeconds > 0,
    poison: enemy.poisonRemainingSeconds > 0,
    wounded: enemy.health <= enemy.maxHealth * WOUNDED_HEALTH_RATIO,
  }[versus.state];
  if (!active) return { enemy, multiplier: 1 };
  if (!versus.consume) return { enemy, multiplier: versus.multiplier };
  return {
    enemy: {
      ...enemy,
      burnRemainingSeconds:
        versus.state === "burn" ? 0 : enemy.burnRemainingSeconds,
      chillRemainingSeconds:
        versus.state === "chill" ? 0 : enemy.chillRemainingSeconds,
      poisonRemainingSeconds:
        versus.state === "poison" ? 0 : enemy.poisonRemainingSeconds,
    },
    multiplier: versus.multiplier,
  };
}
