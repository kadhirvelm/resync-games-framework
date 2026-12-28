/**
 * @file Pure passive registration, cooldown/charge refund rules, aura activation
 * and composition, projectile recall, and passive trigger registration helpers
 * extracted from `gameplayLoop.ts`.
 */

import { type PassiveTriggerDefinition } from "../abilities";
import {
  AURA_CATALOG,
  type AuraCatalogId,
  type AuraModifier,
  createAuraInstance,
} from "../auras";
import {
  applyCooldownRefund,
  type CooldownRefundEvent,
  type CooldownRefundRule,
  refundAbilityCharges,
} from "../cooldownLoops";
import { type GameplayState } from "../gameplayTypes";
import { type PassiveDefinition } from "../passives";
import { recallPlayerProjectiles } from "../rangedProjectiles";
import { type GridPoint } from "../wandererSimulation";

/**
 * Registers a passive upgrade (crit, status-conditional damage, execute, lifesteal, evasion).
 * @param gameplay - Current gameplay state
 * @param passive - Passive definition to add
 * @returns Updated gameplay state
 */
export function addPassive(
  gameplay: GameplayState,
  passive: PassiveDefinition,
): GameplayState {
  if (gameplay.passives.some((p) => p.id === passive.id)) {
    return gameplay;
  }
  return {
    ...gameplay,
    passives: [...gameplay.passives, passive],
  };
}

/**
 * Registers an event-driven cooldown or charge-refund rule.
 * @param gameplay - Current gameplay state
 * @param rule - Cooldown refund rule to register
 * @returns Updated gameplay state
 */
export function addCooldownRefundRule(
  gameplay: GameplayState,
  rule: CooldownRefundRule,
): GameplayState {
  if (gameplay.cooldownRefundRules.some((r) => r.id === rule.id)) {
    return gameplay;
  }
  return {
    ...gameplay,
    cooldownRefundRules: [...gameplay.cooldownRefundRules, rule],
  };
}

/**
 * Applies all matching cooldown & charge-refund rules for `event`.
 * @param gameplay - Current gameplay state
 * @param event - Combat event that just occurred
 * @returns Updated gameplay state with refunded cooldowns and charges
 */
export function applyCooldownRefundsForEvent(
  gameplay: GameplayState,
  event: CooldownRefundEvent,
): GameplayState {
  const matching = gameplay.cooldownRefundRules.filter(
    (r) =>
      r.onEvent === event && (gameplay.cooldownRefundCooldowns[r.id] ?? 0) <= 0,
  );
  if (matching.length === 0) return gameplay;

  let novaCooldownSeconds = gameplay.novaCooldownSeconds;
  let rangedCooldownSeconds = gameplay.rangedCooldownSeconds;
  const abilityCooldowns = { ...gameplay.abilityCooldowns };
  const abilityCharges = { ...gameplay.abilityCharges };
  const refundCds = { ...gameplay.cooldownRefundCooldowns };

  for (const rule of matching) {
    if (rule.internalCooldownSeconds > 0) {
      refundCds[rule.id] = rule.internalCooldownSeconds;
    }
    const sec = rule.refundSeconds ?? 0;
    const pct = rule.refundPercent ?? 0;
    const chg = rule.refundCharges ?? 0;

    if (rule.target === "nova" || rule.target === "all-abilities") {
      novaCooldownSeconds = applyCooldownRefund(novaCooldownSeconds, sec, pct);
    }
    if (rule.target === "ranged") {
      rangedCooldownSeconds = applyCooldownRefund(
        rangedCooldownSeconds,
        sec,
        pct,
      );
    }
    if (rule.target === "all-abilities") {
      for (const [id, cd] of Object.entries(abilityCooldowns)) {
        abilityCooldowns[id] = applyCooldownRefund(cd, sec, pct);
      }
      for (const [id, ch] of Object.entries(abilityCharges)) {
        abilityCharges[id] = refundAbilityCharges(ch, sec, pct, chg);
      }
    }
  }

  return {
    ...gameplay,
    abilityCharges,
    abilityCooldowns,
    cooldownRefundCooldowns: refundCds,
    novaCooldownSeconds,
    rangedCooldownSeconds,
  };
}

/**
 * Activates or refreshes a player-centered aura from `AURA_CATALOG`, folding
 * in all persistent `auraModifiers` (size, tick-speed, potency, status).
 * @param gameplay - Current gameplay state
 * @param auraId - Catalog aura identifier
 * @returns Updated gameplay state with the active aura
 */
export function activateAura(
  gameplay: GameplayState,
  auraId: AuraCatalogId,
): GameplayState {
  const def = AURA_CATALOG[auraId];
  if (!def) return gameplay;
  const id = `aura-${auraId}-${gameplay.nextEffectId}`;
  const created = createAuraInstance(def, gameplay.auraModifiers, id);
  const filtered = gameplay.activeAuras.filter(
    (a) => a.definitionId !== auraId,
  );
  return {
    ...gameplay,
    activeAuras: [...filtered, created],
    nextEffectId: gameplay.nextEffectId + 1,
  };
}

/**
 * Appends persistent aura modifiers (size, tick-speed, potency, duration, status)
 * and recomposes all currently active auras immediately.
 * @param gameplay - Current gameplay state
 * @param modifiers - Aura modifiers to attach
 * @returns Updated gameplay state
 */
export function addAuraModifiers(
  gameplay: GameplayState,
  modifiers: readonly AuraModifier[],
): GameplayState {
  if (modifiers.length === 0) return gameplay;
  const nextModifiers = [...gameplay.auraModifiers, ...modifiers];
  const recomposed = gameplay.activeAuras.map((aura) => {
    const def = AURA_CATALOG[aura.definitionId as AuraCatalogId];
    if (!def) return aura;
    const rebuilt = createAuraInstance(def, nextModifiers, aura.id);
    return {
      ...rebuilt,
      remainingSeconds: Math.min(
        rebuilt.durationSeconds,
        aura.remainingSeconds,
      ),
    };
  });
  return {
    ...gameplay,
    activeAuras: recomposed,
    auraModifiers: nextModifiers,
  };
}

/**
 * Recalls all active outbound recallable player projectiles back toward `playerPos`.
 * @param gameplay - Current gameplay state
 * @param playerPos - Current player world position
 * @returns Updated gameplay state and count of recalled projectiles
 */
export function recallActiveProjectiles(
  gameplay: GameplayState,
  playerPos: GridPoint,
): { gameplay: GameplayState; recalledCount: number } {
  const res = recallPlayerProjectiles(gameplay.playerProjectiles, playerPos);
  if (res.recalledCount === 0) {
    return { gameplay, recalledCount: 0 };
  }
  return {
    gameplay: {
      ...gameplay,
      playerProjectiles: res.projectiles,
    },
    recalledCount: res.recalledCount,
  };
}

/**
 * Adds a passive trigger / artifact proc (`on-dodge`, `on-hit`, `on-kill`, `on-hurt`, `periodic`).
 * @param gameplay - Current gameplay state
 * @param trigger - Passive trigger definition to register
 * @returns Updated gameplay state
 */
export function addPassiveTrigger(
  gameplay: GameplayState,
  trigger: PassiveTriggerDefinition,
): GameplayState {
  if (gameplay.passiveTriggers.some((t) => t.id === trigger.id)) {
    return gameplay;
  }
  return {
    ...gameplay,
    passiveTriggers: [...gameplay.passiveTriggers, trigger],
  };
}
