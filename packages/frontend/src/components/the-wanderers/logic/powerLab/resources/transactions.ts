import { consumeAbilityCharge } from "../../cooldownLoops";
import {
  addHeat,
  addKillStack,
  applyGlassCannon,
  applyOverchargeCost,
  applyOverhealConversion,
  consumeBarrierForBurst,
  createComboMeterState,
  createHeatState,
  createKillStackState,
  decayStoredDamage,
  evaluateAlternatingBonus,
  evaluateManaScaling,
  evaluateMissingHpScaling,
  evaluatePerfectRhythm,
  getComboDamageMultiplier,
  getKillStackMultipliers,
  MIN_HEALTH_FLOOR,
  payBloodMagicCost,
  RHYTHM_TIMING_EPSILON,
  releaseStoredDamage,
  resetComboMeter,
  resetHeatState,
  resetKillStacks,
  resetStoredDamage,
  stepComboMeter,
  stepHeat,
  stepKillStacks,
  storeDamage,
} from "../../resourceMechanics";
import type { PowerResourceDelta } from "../types";
import { buildResourceMeters } from "./meters";
import type {
  HealResourceInput,
  HealResourceResult,
  IncomingDamageResourceInput,
  IncomingDamageResourceResult,
  KillResourceResult,
  ResourceAccountState,
  ResourceCastRejectionReason,
  ResourceCastRequest,
  ResourceCastTransactionResult,
  ResourceDamageBreakdown,
  ResourceDomainEventHint,
  ResourceModifierConfig,
  ResourceRuntimeSlice,
  ResourceStepResult,
} from "./types";

function zeroDelta(): PowerResourceDelta {
  return {
    barrierDelta: 0,
    chargesSpent: 0,
    heatDelta: 0,
    hpHealed: 0,
    hpSpent: 0,
    manaRefunded: 0,
    manaSpent: 0,
  };
}

function defaultDamageBreakdown(
  account: ResourceAccountState,
): ResourceDamageBreakdown {
  return {
    alternatingMultiplier: 1,
    comboMultiplier: 1,
    effectiveAttackDamage: account.attackDamage,
    effectiveMaxHealth: account.maxHealth,
    flatBonusDamage: 0,
    glassCannonDamageMultiplier: 1,
    isOnBeat: false,
    killSizeMultiplier: 1,
    killSpeedMultiplier: 1,
    manaScalingMultiplier: 1,
    missingHpMultiplier: 1,
    overchargeMultiplier: 1,
    perfectRhythmMultiplier: 1,
    shieldBonusDamage: 0,
    storedBonusDamage: 0,
    totalDamageMultiplier: 1,
  };
}

function rejectCast(
  account: ResourceAccountState,
  runtime: ResourceRuntimeSlice,
  request: ResourceCastRequest,
  reason: ResourceCastRejectionReason,
): ResourceCastTransactionResult {
  return {
    allowed: false,
    damageContext: defaultDamageBreakdown(account),
    emittedEvents: [
      {
        kind: "ability-rejected",
        tags: [reason, request.attackKind],
      },
    ],
    meters: buildResourceMeters(account, runtime, request.modifiers, {
      chargeRatio: request.chargeRatio,
      manaCost: request.manaCost,
    }),
    nextAccount: account,
    nextRuntime: runtime,
    rejectionReason: reason,
    resourceDelta: zeroDelta(),
    triggeredOverheat: false,
  };
}

/**
 * Validates and executes a cast cost & risk-reward transaction atomically.
 *
 * Guarantees:
 * - A rejected cast NEVER mutates HP, mana, heat, barrier, charges, combo, or rhythm state.
 * - Combined HP costs (blood-magic + overcharge) strictly enforce the `>= 1` HP floor.
 * - Heat overheat locks block casts until the lock duration expires.
 * - Zero-cost casts never spend HP under blood-magic.
 *
 * @param account - Current mutable actor resource snapshot
 * @param runtime - Current resource mechanic runtime slice
 * @param request - Cast cost, charge ratio, delivery kind, and active modifiers
 * @returns Atomic transaction result containing next state, deltas, multipliers, and meters
 */
export function validateAndExecuteResourceCast(
  account: ResourceAccountState,
  runtime: ResourceRuntimeSlice,
  request: ResourceCastRequest,
): ResourceCastTransactionResult {
  const { modifiers } = request;
  if (!Number.isFinite(request.manaCost) || request.manaCost < 0) {
    return rejectCast(account, runtime, request, "invalid-cost");
  }

  // 1. Cooldown and charge availability gates
  if ((account.cooldownRemainingSeconds ?? 0) > RHYTHM_TIMING_EPSILON) {
    return rejectCast(account, runtime, request, "cooldown-active");
  }
  if (account.chargeState && account.chargeState.charges <= 0) {
    return rejectCast(account, runtime, request, "insufficient-charges");
  }

  // 2. Heat overheat lock gate
  if (
    modifiers.heat &&
    (runtime.heat.overheated || runtime.heat.overheatRemainingSeconds > 0)
  ) {
    return rejectCast(account, runtime, request, "heat-overheated");
  }

  // 3. Shield conversion minimum barrier gate (when explicitly required)
  const shieldCfg = modifiers["shield-conversion"];
  const shouldSpendShield = Boolean(shieldCfg) && (request.spendShield ?? true);
  if (
    shouldSpendShield &&
    shieldCfg?.minBarrierRequired !== undefined &&
    account.barrier < shieldCfg.minBarrierRequired
  ) {
    return rejectCast(account, runtime, request, "insufficient-barrier");
  }

  // 4. Effective Glass Cannon max HP & damage
  const glassCfg = modifiers["glass-cannon"];
  const glassAdjusted = glassCfg
    ? applyGlassCannon(
        account.maxHealth,
        account.attackDamage,
        glassCfg.hpMultiplier,
        glassCfg.damageMultiplier,
      )
    : { attackDamage: account.attackDamage, maxHealth: account.maxHealth };
  const effectiveMaxHealth = glassAdjusted.maxHealth;
  const startingHealth = glassCfg
    ? Math.min(account.health, effectiveMaxHealth)
    : account.health;

  // 5. Blood Magic HP cost vs standard mana cost
  const bloodCfg = modifiers["blood-magic"];
  let manaSpent = 0;
  let hpSpent = 0;
  let workingHealth = startingHealth;
  let workingMana = account.mana;

  if (bloodCfg) {
    const bloodOutcome = payBloodMagicCost(
      workingHealth,
      request.manaCost,
      bloodCfg.hpPerMana,
    );
    if (!bloodOutcome.allowed) {
      return rejectCast(account, runtime, request, "insufficient-health-floor");
    }
    hpSpent += bloodOutcome.hpSpent;
    workingHealth = bloodOutcome.nextHealth;
  } else {
    if (request.manaCost > workingMana) {
      return rejectCast(account, runtime, request, "insufficient-mana");
    }
    manaSpent = request.manaCost;
    workingMana -= manaSpent;
  }

  // 6. Overcharge self-damage combined with Blood Magic HP floor validation
  const overCfg = modifiers.overcharge;
  let overchargeMultiplier = 1;
  if (overCfg) {
    const chargeRatio = request.chargeRatio ?? 0;
    const overOutcome = applyOverchargeCost(
      workingHealth,
      chargeRatio,
      overCfg.maxOvercharge,
      overCfg.selfDmgPerExtra,
      overCfg.overflowMode ?? "reject",
    );
    if (!overOutcome.allowed) {
      return rejectCast(account, runtime, request, "insufficient-health-floor");
    }
    hpSpent += overOutcome.hpSpent;
    workingHealth = Math.max(MIN_HEALTH_FLOOR, overOutcome.nextHealth);
    overchargeMultiplier = overOutcome.damageMultiplier;
  }

  // 7. Commit heat generation (may trigger overheat lock for subsequent casts)
  let nextHeat = runtime.heat;
  let heatDelta = 0;
  let triggeredOverheat = false;
  if (modifiers.heat) {
    const heatAdded = modifiers.heat.heatPerCast ?? 20;
    const heatRes = addHeat(
      runtime.heat,
      heatAdded,
      modifiers.heat.overheatDurationSeconds,
    );
    if (!heatRes.allowed) {
      return rejectCast(account, runtime, request, "heat-overheated");
    }
    heatDelta = heatRes.state.heat - runtime.heat.heat;
    triggeredOverheat = !runtime.heat.overheated && heatRes.state.overheated;
    nextHeat = heatRes.state;
  }

  // 8. Shield burst spend
  let barrierDelta = 0;
  let nextBarrier = account.barrier;
  let shieldBonusDamage = 0;
  if (shouldSpendShield && shieldCfg && account.barrier > 0) {
    const burst = consumeBarrierForBurst(
      account.barrier,
      shieldCfg.damagePerShield,
      shieldCfg.maxConsumeRatio,
      shieldCfg.maxBarrierSpent,
    );
    shieldBonusDamage = burst.bonusDamage;
    barrierDelta = -burst.barrierSpent;
    nextBarrier = burst.nextBarrier;
  }

  // 9. Stored damage release
  const storedCfg = modifiers["stored-damage"];
  const shouldReleaseStored =
    Boolean(storedCfg) &&
    (request.releaseStoredDamage ?? storedCfg?.releaseOnCast ?? true);
  let storedBonusDamage = 0;
  let nextStoredDamage = runtime.storedDamage;
  if (shouldReleaseStored && runtime.storedDamage > 0) {
    const released = releaseStoredDamage(
      runtime.storedDamage,
      storedCfg?.bonusMultiplier,
    );
    storedBonusDamage = released.bonusDamage;
    nextStoredDamage = released.nextStored;
  }

  // 10. Charge consumption
  let nextChargeState = account.chargeState;
  let chargesSpent = 0;
  if (account.chargeState) {
    nextChargeState = consumeAbilityCharge(account.chargeState);
    chargesSpent = account.chargeState.charges - nextChargeState.charges;
  }

  // 11. Scaling multipliers (simultaneous composition)
  const comboMultiplier = modifiers["combo-meter"]
    ? getComboDamageMultiplier(
        runtime.comboMeter,
        modifiers["combo-meter"].perHitBonus,
      )
    : 1;

  const missingCfg = modifiers["missing-hp-scaling"];
  const missingHpMultiplier = missingCfg
    ? evaluateMissingHpScaling(
        missingCfg.evaluateAfterCost === false ? startingHealth : workingHealth,
        effectiveMaxHealth,
        missingCfg.maxBonusRatio,
      )
    : 1;

  const manaCfg = modifiers["mana-scaling"];
  const manaScalingMultiplier = manaCfg
    ? evaluateManaScaling(
        manaCfg.evaluateAfterCost === false ? account.mana : workingMana,
        account.maxMana,
        manaCfg.maxBonusRatio,
      )
    : 1;

  const killMults = modifiers["kill-stacking"]
    ? getKillStackMultipliers(
        runtime.killStacks,
        modifiers["kill-stacking"].sizePerStack,
        modifiers["kill-stacking"].speedPerStack,
      )
    : { sizeMult: 1, speedMult: 1 };

  const alternatingMultiplier = modifiers["alternating-attacks"]
    ? evaluateAlternatingBonus(
        runtime.lastAttackKind,
        request.attackKind,
        modifiers["alternating-attacks"].bonusMultiplier,
      )
    : 1;

  const rhythmCfg = modifiers["perfect-rhythm"];
  let perfectRhythmMultiplier = 1;
  let isOnBeat = false;
  if (rhythmCfg && runtime.lastAttackTimeSeconds !== null) {
    const elapsedSinceLast = Math.max(
      0,
      runtime.elapsedSeconds - runtime.lastAttackTimeSeconds,
    );
    const beat = evaluatePerfectRhythm(
      elapsedSinceLast,
      rhythmCfg.targetIntervalSeconds ?? 0.5,
      rhythmCfg.toleranceSeconds ?? 0.1,
      rhythmCfg.bonusMultiplier ?? 1.35,
    );
    perfectRhythmMultiplier = beat.damageMultiplier;
    isOnBeat = beat.isOnBeat;
  }

  const glassCannonDamageMultiplier = glassCfg
    ? (glassCfg.damageMultiplier ?? 1.45)
    : 1;
  const totalDamageMultiplier =
    glassCannonDamageMultiplier *
    overchargeMultiplier *
    comboMultiplier *
    missingHpMultiplier *
    manaScalingMultiplier *
    alternatingMultiplier *
    perfectRhythmMultiplier;

  const flatBonusDamage = shieldBonusDamage + storedBonusDamage;

  const nextAccount: ResourceAccountState = {
    ...account,
    attackDamage: glassAdjusted.attackDamage,
    barrier: nextBarrier,
    chargeState: nextChargeState,
    health: workingHealth,
    mana: workingMana,
    maxHealth: effectiveMaxHealth,
  };

  const nextRuntime: ResourceRuntimeSlice = {
    ...runtime,
    heat: nextHeat,
    lastAttackKind: request.attackKind,
    lastAttackTimeSeconds: runtime.elapsedSeconds,
    storedDamage: nextStoredDamage,
  };

  const emittedEvents: ResourceDomainEventHint[] = [];
  if (triggeredOverheat) {
    emittedEvents.push({ kind: "ability-rejected", tags: ["heat-overheated"] });
  }
  if (isOnBeat) {
    emittedEvents.push({ kind: "ability-cast", tags: ["perfect-rhythm"] });
  }
  if (alternatingMultiplier > 1) {
    emittedEvents.push({ kind: "ability-cast", tags: ["alternating-bonus"] });
  }
  if (shieldBonusDamage > 0) {
    emittedEvents.push({ kind: "ability-cast", tags: ["shield-conversion"] });
  }
  if (storedBonusDamage > 0) {
    emittedEvents.push({
      kind: "ability-cast",
      tags: ["stored-damage-release"],
    });
  }

  return {
    allowed: true,
    damageContext: {
      alternatingMultiplier,
      comboMultiplier,
      effectiveAttackDamage: Math.round(
        account.attackDamage * totalDamageMultiplier + flatBonusDamage,
      ),
      effectiveMaxHealth,
      flatBonusDamage,
      glassCannonDamageMultiplier,
      isOnBeat,
      killSizeMultiplier: killMults.sizeMult,
      killSpeedMultiplier: killMults.speedMult,
      manaScalingMultiplier,
      missingHpMultiplier,
      overchargeMultiplier,
      perfectRhythmMultiplier,
      shieldBonusDamage,
      storedBonusDamage,
      totalDamageMultiplier,
    },
    emittedEvents,
    meters: buildResourceMeters(nextAccount, nextRuntime, modifiers, {
      chargeRatio: request.chargeRatio,
      manaCost: request.manaCost,
    }),
    nextAccount,
    nextRuntime,
    resourceDelta: {
      barrierDelta,
      chargesSpent,
      heatDelta,
      hpHealed: 0,
      hpSpent,
      manaRefunded: 0,
      manaSpent,
    },
    triggeredOverheat,
  };
}

/**
 * Updates combo meter and stored damage on an incoming hit using actual
 * pre-mitigation and post-mitigation damage amounts.
 *
 * - Combo meter only resets when `postMitigationDamage > 0` (blocks/parries preserve combo).
 * - Stored damage absorbs from the configured `damageBasis` (default `"pre-mitigation"`).
 *
 * @param account - Current account snapshot (for meter generation)
 * @param runtime - Current resource runtime slice
 * @param input - Actual pre/post mitigation damage values and active modifiers
 * @returns Updated runtime slice, stored damage delta, combo drop flag, and meters
 */
export function applyIncomingDamageToResources(
  account: ResourceAccountState,
  runtime: ResourceRuntimeSlice,
  input: IncomingDamageResourceInput,
): IncomingDamageResourceResult {
  const preDmg = Math.max(
    0,
    Number.isFinite(input.preMitigationDamage) ? input.preMitigationDamage : 0,
  );
  const postDmg = Math.max(
    0,
    Number.isFinite(input.postMitigationDamage)
      ? input.postMitigationDamage
      : 0,
  );

  let nextCombo = runtime.comboMeter;
  let comboDropped = false;
  if (postDmg > 0 && runtime.comboMeter.hits > 0) {
    nextCombo = resetComboMeter(runtime.comboMeter);
    comboDropped = true;
  }

  const storedCfg = input.modifiers["stored-damage"];
  const damageBasisUsed = storedCfg?.damageBasis ?? "pre-mitigation";
  let nextStored = runtime.storedDamage;
  let storedAdded = 0;
  if (storedCfg) {
    const sourceDamage =
      damageBasisUsed === "pre-mitigation" ? preDmg : postDmg;
    nextStored = storeDamage(
      runtime.storedDamage,
      sourceDamage,
      storedCfg.ratio,
      storedCfg.maxStored,
    );
    storedAdded = nextStored - runtime.storedDamage;
  }

  const nextRuntime: ResourceRuntimeSlice = {
    ...runtime,
    comboMeter: nextCombo,
    storedDamage: nextStored,
  };

  return {
    comboDropped,
    damageBasisUsed,
    meters: buildResourceMeters(account, nextRuntime, input.modifiers),
    nextRuntime,
    storedAdded,
  };
}

/**
 * Applies healing and converts actual overflow above `maxHealth` into barrier
 * when `overheal-conversion` is active.
 * @param account - Current account snapshot
 * @param runtime - Current resource runtime slice
 * @param input - Requested heal amount and active modifiers
 * @returns Updated account, actual heal/overflow/barrier values, and meters
 */
export function applyHealWithResourceConversion(
  account: ResourceAccountState,
  runtime: ResourceRuntimeSlice,
  input: HealResourceInput,
): HealResourceResult {
  const overhealCfg = input.modifiers["overheal-conversion"];
  if (!overhealCfg) {
    const safeHeal = Math.max(
      0,
      Number.isFinite(input.healAmount) ? input.healAmount : 0,
    );
    const nextHealth = Math.min(account.maxHealth, account.health + safeHeal);
    const actualHealed = Math.max(0, nextHealth - account.health);
    const nextAccount = { ...account, health: nextHealth };
    return {
      actualHealed,
      barrierGained: 0,
      meters: buildResourceMeters(nextAccount, runtime, input.modifiers),
      nextAccount,
      overflow: Math.max(0, account.health + safeHeal - account.maxHealth),
    };
  }

  const converted = applyOverhealConversion({
    currentBarrier: account.barrier,
    currentHealth: account.health,
    healAmount: input.healAmount,
    maxBarrier: account.maxBarrier,
    maxHealth: account.maxHealth,
    ratio: overhealCfg.ratio,
  });

  const nextAccount: ResourceAccountState = {
    ...account,
    barrier: converted.nextBarrier,
    health: converted.nextHealth,
  };

  return {
    actualHealed: converted.actualHealed,
    barrierGained: converted.barrierGained,
    meters: buildResourceMeters(nextAccount, runtime, input.modifiers),
    nextAccount,
    overflow: converted.overflow,
  };
}

/**
 * Records an enemy defeat against kill-stacking state and returns updated multipliers.
 * @param account - Current account snapshot (for meter generation)
 * @param runtime - Current resource runtime slice
 * @param modifiers - Active resource modifier config
 * @returns Updated runtime slice, speed/size multipliers, and visible meters
 */
export function recordKillForResources(
  account: ResourceAccountState,
  runtime: ResourceRuntimeSlice,
  modifiers: ResourceModifierConfig = {},
): KillResourceResult {
  const killCfg = modifiers["kill-stacking"];
  const added = addKillStack(
    runtime.killStacks,
    killCfg?.durationSeconds,
    killCfg?.sizePerStack,
    killCfg?.speedPerStack,
  );
  const nextRuntime: ResourceRuntimeSlice = {
    ...runtime,
    killStacks: added.state,
  };
  return {
    meters: buildResourceMeters(account, nextRuntime, modifiers),
    nextRuntime,
    sizeMult: added.sizeMult,
    speedMult: added.speedMult,
  };
}

/**
 * Advances all time-decaying resource mechanics (`heat`, `combo-meter`,
 * `kill-stacking`, `stored-damage`) and simulation clock by `dtSeconds`.
 * @param account - Current account snapshot (for meter generation)
 * @param runtime - Current resource runtime slice
 * @param dtSeconds - Elapsed simulation seconds
 * @param modifiers - Active resource modifier config
 * @returns Updated runtime slice, expiration flags, and visible meters
 */
export function stepResourceMechanics(
  account: ResourceAccountState,
  runtime: ResourceRuntimeSlice,
  dtSeconds: number,
  modifiers: ResourceModifierConfig = {},
): ResourceStepResult {
  const dt = Math.max(0, Number.isFinite(dtSeconds) ? dtSeconds : 0);
  const nextHeat = stepHeat(
    runtime.heat,
    dt,
    modifiers.heat?.coolRatePerSec ?? 25,
  );
  const nextCombo = stepComboMeter(runtime.comboMeter, dt);
  const nextKillStacks = stepKillStacks(runtime.killStacks, dt);
  const nextStoredDamage =
    modifiers["stored-damage"]?.decayPerSecond !== undefined
      ? decayStoredDamage(
          runtime.storedDamage,
          dt,
          modifiers["stored-damage"].decayPerSecond,
        )
      : runtime.storedDamage;

  const overheatExpired = runtime.heat.overheated && !nextHeat.overheated;
  const comboExpired = runtime.comboMeter.hits > 0 && nextCombo.hits === 0;
  const killStacksExpired =
    runtime.killStacks.stacks > 0 && nextKillStacks.stacks === 0;

  const nextRuntime: ResourceRuntimeSlice = {
    ...runtime,
    comboMeter: nextCombo,
    elapsedSeconds: runtime.elapsedSeconds + dt,
    heat: nextHeat,
    killStacks: nextKillStacks,
    storedDamage: nextStoredDamage,
  };

  return {
    comboExpired,
    killStacksExpired,
    meters: buildResourceMeters(account, nextRuntime, modifiers),
    nextRuntime,
    overheatExpired,
  };
}

/**
 * Resets all volatile resource mechanic state to clean initial values (run reset / death).
 * @param runtime - Existing resource runtime slice
 * @returns Reset `ResourceRuntimeSlice`
 */
export function resetResourceMechanics(
  runtime?: Partial<ResourceRuntimeSlice>,
): ResourceRuntimeSlice {
  return {
    comboMeter: runtime?.comboMeter
      ? resetComboMeter(runtime.comboMeter)
      : createComboMeterState(),
    elapsedSeconds: 0,
    heat: runtime?.heat ? resetHeatState(runtime.heat) : createHeatState(),
    killStacks: runtime?.killStacks
      ? resetKillStacks(runtime.killStacks)
      : createKillStackState(),
    lastAttackKind: null,
    lastAttackTimeSeconds: null,
    storedDamage: resetStoredDamage(),
  };
}
