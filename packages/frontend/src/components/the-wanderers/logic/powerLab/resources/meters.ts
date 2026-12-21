import {
  applyGlassCannon,
  evaluateManaScaling,
  evaluateMissingHpScaling,
  evaluatePerfectRhythm,
  getComboDamageMultiplier,
  getKillStackMultipliers,
  RESOURCE_MECHANIC_CATALOG,
} from "../../resourceMechanics";
import type {
  ResourceAccountState,
  ResourceMeterDescriptor,
  ResourceModifierConfig,
  ResourceRuntimeSlice,
} from "./types";

function clampRatio(value: number, max: number): number {
  if (!Number.isFinite(max) || max <= 0) return 0;
  return Math.min(1, Math.max(0, value / max));
}

/**
 * Generates deterministic visible meter descriptors for all active or nonzero
 * resource mechanics so HUD, preview, and Arena Inspector stay in parity.
 * @param account - Current resource account snapshot
 * @param runtime - Current resource runtime slice
 * @param modifiers - Active resource mechanic configuration
 * @param options - Optional extra context (`chargeRatio`, `manaCost`)
 * @returns Ordered array of `ResourceMeterDescriptor` entries
 */
export function buildResourceMeters(
  account: ResourceAccountState,
  runtime: ResourceRuntimeSlice,
  modifiers: ResourceModifierConfig = {},
  options?: { chargeRatio?: number; manaCost?: number },
): ResourceMeterDescriptor[] {
  const meters: ResourceMeterDescriptor[] = [];

  if (modifiers.heat || runtime.heat.heat > 0 || runtime.heat.overheated) {
    const ratio = clampRatio(runtime.heat.heat, runtime.heat.maxHeat);
    let state: ResourceMeterDescriptor["state"] = "normal";
    if (runtime.heat.overheated) {
      state = "locked";
    } else if (ratio >= 0.8) {
      state = "warning";
    }
    meters.push({
      detail: runtime.heat.overheated
        ? "Overheated - casts locked"
        : "Cooling over time",
      id: "heat",
      label: RESOURCE_MECHANIC_CATALOG.heat.label,
      max: runtime.heat.maxHeat,
      ratio,
      remainingSeconds: runtime.heat.overheated
        ? runtime.heat.overheatRemainingSeconds
        : undefined,
      state,
      unit: "heat",
      value: runtime.heat.heat,
    });
  }

  if (modifiers["combo-meter"] || runtime.comboMeter.hits > 0) {
    const perHitBonus = modifiers["combo-meter"]?.perHitBonus ?? 0.04;
    const mult = getComboDamageMultiplier(runtime.comboMeter, perHitBonus);
    meters.push({
      detail: `${Math.round((mult - 1) * 100)}% bonus dmg`,
      id: "combo-meter",
      label: RESOURCE_MECHANIC_CATALOG["combo-meter"].label,
      max: runtime.comboMeter.maxHits,
      ratio: clampRatio(runtime.comboMeter.hits, runtime.comboMeter.maxHits),
      remainingSeconds:
        runtime.comboMeter.hits > 0
          ? runtime.comboMeter.resetTimerSeconds
          : undefined,
      state: runtime.comboMeter.hits > 0 ? "active" : "normal",
      unit: "hits",
      value: runtime.comboMeter.hits,
    });
  }

  if (modifiers["stored-damage"] || runtime.storedDamage > 0) {
    const maxStored = modifiers["stored-damage"]?.maxStored ?? 150;
    const ratio = clampRatio(runtime.storedDamage, maxStored);
    meters.push({
      detail: runtime.storedDamage > 0 ? "Ready to release" : "Absorbing hits",
      id: "stored-damage",
      label: RESOURCE_MECHANIC_CATALOG["stored-damage"].label,
      max: maxStored,
      ratio,
      state: runtime.storedDamage > 0 ? "ready" : "normal",
      unit: "dmg",
      value: runtime.storedDamage,
    });
  }

  if (modifiers["kill-stacking"] || runtime.killStacks.stacks > 0) {
    const sizePerStack = modifiers["kill-stacking"]?.sizePerStack ?? 0.04;
    const speedPerStack = modifiers["kill-stacking"]?.speedPerStack ?? 0.07;
    const mults = getKillStackMultipliers(
      runtime.killStacks,
      sizePerStack,
      speedPerStack,
    );
    meters.push({
      detail: `${Math.round((mults.speedMult - 1) * 100)}% spd / ${Math.round((mults.sizeMult - 1) * 100)}% size`,
      id: "kill-stacking",
      label: RESOURCE_MECHANIC_CATALOG["kill-stacking"].label,
      max: runtime.killStacks.maxStacks,
      ratio: clampRatio(
        runtime.killStacks.stacks,
        runtime.killStacks.maxStacks,
      ),
      remainingSeconds:
        runtime.killStacks.stacks > 0
          ? runtime.killStacks.remainingSeconds
          : undefined,
      state: runtime.killStacks.stacks > 0 ? "active" : "normal",
      unit: "stacks",
      value: runtime.killStacks.stacks,
    });
  }

  if (modifiers["blood-magic"]) {
    const hpPerMana = modifiers["blood-magic"].hpPerMana ?? 0.6;
    const manaCost = options?.manaCost ?? 0;
    const hpCost =
      manaCost > 0 ? Math.max(1, Math.round(manaCost * hpPerMana)) : 0;
    const canAfford = account.health - hpCost >= 1;
    meters.push({
      detail: `HP floor 1 (next cost ${hpCost} HP)`,
      id: "blood-magic",
      label: RESOURCE_MECHANIC_CATALOG["blood-magic"].label,
      max: Math.max(1, account.maxHealth),
      ratio: clampRatio(account.health, account.maxHealth),
      state: canAfford ? "active" : "warning",
      unit: "hp",
      value: account.health,
    });
  }

  if (modifiers.overcharge) {
    const maxOvercharge = modifiers.overcharge.maxOvercharge ?? 1.5;
    const charge = Math.max(0, options?.chargeRatio ?? 0);
    meters.push({
      detail: charge > 1 ? "Overcharging (costs HP)" : "Base charge",
      id: "overcharge",
      label: RESOURCE_MECHANIC_CATALOG.overcharge.label,
      max: maxOvercharge,
      ratio: clampRatio(charge, maxOvercharge),
      state: charge > 1 ? "warning" : "normal",
      unit: "x",
      value: charge,
    });
  }

  if (modifiers["overheal-conversion"]) {
    const cap = account.maxBarrier ?? Math.max(account.barrier, 100);
    meters.push({
      detail: `${Math.round((modifiers["overheal-conversion"].ratio ?? 0.75) * 100)}% overflow -> barrier`,
      id: "overheal-conversion",
      label: RESOURCE_MECHANIC_CATALOG["overheal-conversion"].label,
      max: Math.max(1, cap),
      ratio: clampRatio(account.barrier, cap),
      state: account.barrier > 0 ? "active" : "normal",
      unit: "shield",
      value: account.barrier,
    });
  }

  if (modifiers["shield-conversion"]) {
    const cap = account.maxBarrier ?? Math.max(account.barrier, 100);
    meters.push({
      detail: `${Math.round((modifiers["shield-conversion"].damagePerShield ?? 0.85) * 100)}% shield -> burst`,
      id: "shield-conversion",
      label: RESOURCE_MECHANIC_CATALOG["shield-conversion"].label,
      max: Math.max(1, cap),
      ratio: clampRatio(account.barrier, cap),
      state: account.barrier > 0 ? "ready" : "normal",
      unit: "shield",
      value: account.barrier,
    });
  }

  if (modifiers["missing-hp-scaling"]) {
    const maxBonus = modifiers["missing-hp-scaling"].maxBonusRatio ?? 0.9;
    const mult = evaluateMissingHpScaling(
      account.health,
      account.maxHealth,
      maxBonus,
    );
    const missing = Math.max(0, account.maxHealth - account.health);
    meters.push({
      detail: `${Math.round((mult - 1) * 100)}% bonus dmg`,
      id: "missing-hp-scaling",
      label: RESOURCE_MECHANIC_CATALOG["missing-hp-scaling"].label,
      max: Math.max(1, account.maxHealth),
      ratio: clampRatio(missing, account.maxHealth),
      state: missing > 0 ? "active" : "normal",
      unit: "missing",
      value: missing,
    });
  }

  if (modifiers["mana-scaling"]) {
    const maxBonus = modifiers["mana-scaling"].maxBonusRatio ?? 0.55;
    const mult = evaluateManaScaling(account.mana, account.maxMana, maxBonus);
    meters.push({
      detail: `${Math.round((mult - 1) * 100)}% bonus dmg`,
      id: "mana-scaling",
      label: RESOURCE_MECHANIC_CATALOG["mana-scaling"].label,
      max: Math.max(1, account.maxMana),
      ratio: clampRatio(account.mana, account.maxMana),
      state: account.mana > 0 ? "active" : "normal",
      unit: "mp",
      value: account.mana,
    });
  }

  if (modifiers["glass-cannon"]) {
    const hpMult = modifiers["glass-cannon"].hpMultiplier ?? 0.65;
    const dmgMult = modifiers["glass-cannon"].damageMultiplier ?? 1.45;
    const adjusted = applyGlassCannon(
      account.maxHealth,
      account.attackDamage,
      hpMult,
      dmgMult,
    );
    meters.push({
      detail: `Max HP ${adjusted.maxHealth} / ATK ${adjusted.attackDamage}`,
      id: "glass-cannon",
      label: RESOURCE_MECHANIC_CATALOG["glass-cannon"].label,
      max: Math.max(1, adjusted.maxHealth),
      ratio: clampRatio(account.health, adjusted.maxHealth),
      state: "active",
      unit: "hp",
      value: Math.min(account.health, adjusted.maxHealth),
    });
  }

  if (modifiers["alternating-attacks"]) {
    const nextReady = runtime.lastAttackKind !== null;
    meters.push({
      detail:
        runtime.lastAttackKind === null
          ? "First hit primes rhythm"
          : `Last: ${runtime.lastAttackKind}`,
      id: "alternating-attacks",
      label: RESOURCE_MECHANIC_CATALOG["alternating-attacks"].label,
      max: 1,
      ratio: nextReady ? 1 : 0,
      state: nextReady ? "ready" : "normal",
      unit: "stance",
      value: nextReady ? 1 : 0,
    });
  }

  if (modifiers["perfect-rhythm"]) {
    const target = modifiers["perfect-rhythm"].targetIntervalSeconds ?? 0.5;
    const tolerance = modifiers["perfect-rhythm"].toleranceSeconds ?? 0.1;
    const elapsed =
      runtime.lastAttackTimeSeconds === null
        ? -1
        : Math.max(0, runtime.elapsedSeconds - runtime.lastAttackTimeSeconds);
    const beat = evaluatePerfectRhythm(elapsed, target, tolerance);
    meters.push({
      detail:
        elapsed < 0
          ? `Target ${target.toFixed(2)}s ±${tolerance.toFixed(2)}s`
          : `Δ ${elapsed.toFixed(2)}s / ${target.toFixed(2)}s`,
      id: "perfect-rhythm",
      label: RESOURCE_MECHANIC_CATALOG["perfect-rhythm"].label,
      max: Math.max(0.01, target + tolerance),
      ratio: elapsed < 0 ? 0 : clampRatio(elapsed, target + tolerance),
      state: beat.isOnBeat ? "ready" : "normal",
      unit: "s",
      value: Math.max(elapsed, 0),
    });
  }

  return meters;
}
