import type { GameplayState } from "../../gameplayLoop";
import { STATUS_CATALOG } from "../../statusReactions";
import { compilePowerRecipe } from "../compiler";
import { createTickActivationBudgets } from "../dispatcher";
import type { PowerNodeRegistry } from "../registry";
import type {
  CompiledPowerStats,
  PowerMetricsSummary,
  PowerRecipe,
  TickActivationBudgets,
  WanderersDomainEvent,
} from "../types";

/** Theoretical trigger & entity activation budgets enforced per simulation tick. */
export interface TheoreticalTriggerBudgets {
  conditionalPerTick: number;
  maxDepth: number;
  maxLiveProjectiles: number;
  maxSpatialEntities: number;
  maxVisualCues: number;
  payloadPerTick: number;
}

/**
 * Pure theoretical estimate block derived solely from recipe & character stats.
 * Explicitly never assumes every projectile hits or every conditional fires.
 */
export interface TheoreticalPowerMetrics {
  areaRadius: number;
  areaSquareUnits: number;
  baseDamage: number;
  cooldownSeconds: number;
  critChance: number;
  critMultiplier: number;
  criticalHitDamage: number;
  dotDamagePerSecond: number;
  dotTotalDamage: number;
  effectiveRange: number;
  expectedSingleHitDamage: number;
  manaCost: number;
  maxCharges: number;
  mitigatedDamage: number;
  modifiedDamage: number;
  normalHitDamage: number;
  shotCount: number;
  targetDamageReductionRatio: number;
  targetDefense: number;
  travelTimeSeconds: number;
  triggerBudgets: TheoreticalTriggerBudgets;
  worstCaseDescendants: number;
}

/**
 * Measured combat telemetry derived strictly from emitted `WanderersDomainEvent`s
 * and observed simulation run counters.
 */
export interface MeasuredPowerMetrics {
  budgetExhaustedCount: number;
  critHitCount: number;
  hitCount: number;
  kills: number;
  measuredDps: number;
  observationWindowSeconds: number;
  observedCritRate: number;
  observedPeakEntities: number;
  observedStepCostMs: number;
  overkillDamage: number;
  rawHitDamage: number;
  reactionCount: number;
  rejectedEventCount: number;
  seed: number;
  targetCount: number;
  totalDamage: number;
}

/** Full structured breakdown keeping theoretical estimates separate from measured outcomes. */
export interface PowerMetricsBreakdown {
  assumptions: readonly string[];
  measured: MeasuredPowerMetrics;
  summary: PowerMetricsSummary;
  theoretical: TheoreticalPowerMetrics;
}

/** Inputs required by `computePowerMetricsSummary` and `computePowerMetricsBreakdown`. */
export interface PowerMetricsInput {
  /** Optional pre-compiled stats; compiled from `recipe` + `gameplay` when omitted. */
  compiled?: CompiledPowerStats;
  /** Emitted domain events recorded across the observation window. */
  events: readonly WanderersDomainEvent[];
  /** Character stat & gear context used to compile `recipe` when `compiled` is omitted. */
  gameplay?: Pick<
    GameplayState,
    "affinityPath" | "meleeModifiers" | "passives" | "rangedModifiers" | "stats"
  >;
  /** Duration in simulated seconds of the observation window (`0` yields `measuredDps: 0`). */
  observationWindowSeconds: number;
  /** Peak simultaneous active entity count observed during the run. */
  observedPeakEntities?: number;
  /** Observed simulation step wall cost in milliseconds. */
  observedStepCostMs?: number;
  /** Authored recipe being analyzed. */
  recipe: PowerRecipe;
  /** Optional custom registry passed to `compilePowerRecipe`. */
  registry?: PowerNodeRegistry;
  /** Deterministic RNG seed used for the measured run. */
  seed: number;
  /** Optional target percentage damage reduction in `[0, 0.95]` (default `0`). */
  targetDamageReductionRatio?: number;
  /** Number of target actors present in the scenario. */
  targetCount: number;
  /** Optional flat target defense used for theoretical mitigation (default `0`). */
  targetDefense?: number;
  /** Optional tick budget override for worst-case descendant capping. */
  tickBudgets?: TickActivationBudgets;
}

function toFiniteNonNegative(value: number | undefined, fallback = 0): number {
  if (value === undefined || !Number.isFinite(value)) return fallback;
  return Math.max(0, value);
}

function clampFinite(
  value: number | undefined,
  min: number,
  max: number,
  fallback: number,
): number {
  if (value === undefined || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function roundMetric(value: number, decimals = 2): number {
  if (!Number.isFinite(value)) return 0;
  const factor = 10 ** decimals;
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function resolveCompiledStats(input: PowerMetricsInput): CompiledPowerStats {
  if (input.compiled) {
    return input.compiled;
  }
  if (input.gameplay) {
    return compilePowerRecipe(input.recipe, input.gameplay, input.registry);
  }
  // Minimal deterministic fallback using recipe defaults when no gameplay context is provided
  return {
    baseDamage: 12,
    companionRelations: [],
    cooldownSeconds: toFiniteNonNegative(input.recipe.costs.cooldownSeconds),
    critChance: 0.08,
    critMultiplier: 1.75,
    delivery: input.recipe.delivery,
    effectiveRange: toFiniteNonNegative(input.recipe.geometry.range),
    manaCost: toFiniteNonNegative(input.recipe.costs.manaCost),
    maxCharges: Math.max(1, Math.floor(input.recipe.costs.maxCharges || 1)),
    meleeBehaviors: [],
    modifiedDamage: 12,
    movementMechanics: [],
    orderedImpactStatuses: input.recipe.nodes
      .filter((node) => node.featureId.startsWith("status:"))
      .map((node) => node.featureId.slice("status:".length))
      .filter(
        (statusId) => statusId in STATUS_CATALOG,
      ) as CompiledPowerStats["orderedImpactStatuses"],
    projectileBehaviors: [],
    projectileSpeed: 10,
    providesTags: [],
    radius: toFiniteNonNegative(input.recipe.geometry.radius),
    recipeId: input.recipe.id,
    resourceMechanics: [],
    shotCount: Math.max(0, Math.floor(input.recipe.geometry.count || 0)),
    source: input.recipe.source,
    spatialEntities: [],
    triggerRules: [],
  };
}

function computeMitigatedDamage(
  modifiedDamage: number,
  targetDefense: number,
  targetDamageReductionRatio: number,
): number {
  if (modifiedDamage <= 0) return 0;
  const afterDefense =
    targetDefense > 0
      ? Math.max(1, modifiedDamage - targetDefense)
      : modifiedDamage;
  const reduced = afterDefense * (1 - targetDamageReductionRatio);
  if (targetDefense > 0 || targetDamageReductionRatio > 0) {
    return Math.max(1, reduced);
  }
  return Math.max(0, reduced);
}

function computeDotEstimates(
  recipe: PowerRecipe,
  compiled: CompiledPowerStats,
): { dotDamagePerSecond: number; dotTotalDamage: number } {
  let dotDamagePerSecond = 0;
  let dotTotalDamage = 0;

  // Map authored status node overrides in order so recipe params are respected
  const statusNodes = recipe.nodes.filter((node) =>
    node.featureId.startsWith("status:"),
  );
  if (statusNodes.length > 0) {
    for (const node of statusNodes) {
      const statusId = node.featureId.slice(
        "status:".length,
      ) as keyof typeof STATUS_CATALOG;
      const meta = STATUS_CATALOG[statusId];
      if (!meta) continue;
      const paramMag =
        typeof node.params.magnitude === "number" &&
        Number.isFinite(node.params.magnitude)
          ? Math.max(0, node.params.magnitude)
          : meta.defaultMagnitude;
      const paramDur =
        typeof node.params.durationSeconds === "number" &&
        Number.isFinite(node.params.durationSeconds)
          ? Math.max(0, node.params.durationSeconds)
          : node.duration?.kind === "seconds" &&
              Number.isFinite(node.duration.seconds)
            ? Math.max(0, node.duration.seconds)
            : meta.defaultDurationSeconds;

      if (meta.tickIntervalSeconds > 0) {
        dotDamagePerSecond += paramMag;
        dotTotalDamage += paramMag * paramDur;
      } else if (statusId === "doom") {
        // Doom detonates once at expiry for its stored magnitude
        dotTotalDamage += paramMag;
      }
    }
    return {
      dotDamagePerSecond: roundMetric(dotDamagePerSecond),
      dotTotalDamage: roundMetric(dotTotalDamage),
    };
  }

  for (const statusId of compiled.orderedImpactStatuses) {
    const meta = STATUS_CATALOG[statusId];
    if (!meta) continue;
    if (meta.tickIntervalSeconds > 0) {
      dotDamagePerSecond += meta.defaultMagnitude;
      dotTotalDamage += meta.defaultMagnitude * meta.defaultDurationSeconds;
    } else if (statusId === "doom") {
      dotTotalDamage += meta.defaultMagnitude;
    }
  }
  return {
    dotDamagePerSecond: roundMetric(dotDamagePerSecond),
    dotTotalDamage: roundMetric(dotTotalDamage),
  };
}

function computeWorstCaseDescendants(
  recipe: PowerRecipe,
  compiled: CompiledPowerStats,
  targetCount: number,
  budgets: TickActivationBudgets,
): number {
  const shots = Math.max(0, Math.floor(compiled.shotCount));
  let descendants = 0;
  let conditionalCount = 0;
  let payloadCount = 0;

  for (const node of recipe.nodes) {
    const fid = node.featureId;
    if (fid === "ranged-preset:split") {
      payloadCount += shots * 2;
    } else if (fid === "ranged-preset:chain") {
      payloadCount += shots * 2;
    } else if (fid === "proj-behavior:satellite") {
      const satCount =
        typeof node.params.count === "number" &&
        Number.isFinite(node.params.count)
          ? Math.max(0, Math.floor(node.params.count))
          : 2;
      payloadCount += shots * satCount;
    } else if (
      fid === "proj-behavior:payload" ||
      fid === "proj-behavior:delayed-explosion" ||
      fid === "proj-behavior:mine" ||
      fid === "proj-behavior:trailing"
    ) {
      payloadCount += shots;
    } else if (
      fid === "melee-behavior:aftershock" ||
      fid === "melee-behavior:echo-strike" ||
      fid === "melee-behavior:ground-bounce" ||
      fid === "melee-behavior:shockwave"
    ) {
      payloadCount += 1;
    } else if (fid.startsWith("trigger:")) {
      conditionalCount += 1;
    }
  }

  // Account for Wet + Shock -> Conduct jump potential capped to peer targets
  const statusIds = recipe.nodes
    .filter((n) => n.featureId.startsWith("status:"))
    .map((n) => n.featureId.slice("status:".length));
  if (statusIds.includes("wet") && statusIds.includes("shock")) {
    const peers = Math.max(0, Math.floor(targetCount) - 1);
    payloadCount += Math.min(budgets.payloadRemaining, peers > 0 ? peers : 2);
  }

  const cappedPayloads = Math.min(budgets.payloadRemaining, payloadCount);
  const cappedConditionals = Math.min(
    budgets.conditionalRemaining,
    conditionalCount,
  );
  descendants = Math.min(
    budgets.maxLiveProjectiles +
      budgets.payloadRemaining +
      budgets.conditionalRemaining,
    cappedPayloads + cappedConditionals,
  );

  return Math.max(0, Math.floor(descendants));
}

function measureEvents(
  events: readonly WanderersDomainEvent[],
  observationWindowSeconds: number,
  targetCount: number,
  seed: number,
  observedPeakEntities: number,
  observedStepCostMs: number,
): MeasuredPowerMetrics {
  let totalDamage = 0;
  let overkillDamage = 0;
  let rawHitDamage = 0;
  let hitCount = 0;
  let critHitCount = 0;
  let kills = 0;
  let reactionCount = 0;
  let rejectedEventCount = 0;
  let budgetExhaustedCount = 0;

  for (const ev of events) {
    if (ev.kind === "damage-dealt") {
      hitCount += 1;
      if (ev.isCrit) critHitCount += 1;
      const reportedDamage = toFiniteNonNegative(ev.damage ?? ev.amount, 0);
      rawHitDamage += reportedDamage;

      const hasHpBounds =
        ev.preHitHp !== undefined &&
        ev.postHitHp !== undefined &&
        Number.isFinite(ev.preHitHp) &&
        Number.isFinite(ev.postHitHp);

      if (hasHpBounds) {
        const hpLost = Math.max(
          0,
          (ev.preHitHp as number) - (ev.postHitHp as number),
        );
        const applied =
          reportedDamage > 0 ? Math.min(reportedDamage, hpLost) : hpLost;
        const overkill = Math.max(0, reportedDamage - applied);
        totalDamage += applied;
        overkillDamage += overkill;
      } else {
        totalDamage += reportedDamage;
      }
    } else if (ev.kind === "enemy-killed") {
      kills += 1;
    } else if (ev.kind === "reaction-triggered") {
      reactionCount += 1;
    } else if (ev.kind === "ability-rejected") {
      rejectedEventCount += 1;
    } else if (ev.kind === "budget-exhausted") {
      budgetExhaustedCount += 1;
      rejectedEventCount += 1;
    }
  }

  const safeWindow = toFiniteNonNegative(observationWindowSeconds, 0);
  const measuredDps = safeWindow > 0 ? totalDamage / safeWindow : 0;
  const observedCritRate = hitCount > 0 ? critHitCount / hitCount : 0;

  return {
    budgetExhaustedCount,
    critHitCount,
    hitCount,
    kills,
    measuredDps: roundMetric(measuredDps),
    observationWindowSeconds: roundMetric(safeWindow, 3),
    observedCritRate: roundMetric(observedCritRate, 4),
    observedPeakEntities: Math.max(
      0,
      Math.floor(toFiniteNonNegative(observedPeakEntities, 0)),
    ),
    observedStepCostMs: roundMetric(
      toFiniteNonNegative(observedStepCostMs, 0),
      3,
    ),
    overkillDamage: roundMetric(overkillDamage),
    rawHitDamage: roundMetric(rawHitDamage),
    reactionCount,
    rejectedEventCount,
    seed: Number.isFinite(seed) ? Math.trunc(seed) : 0,
    targetCount: Math.max(0, Math.floor(toFiniteNonNegative(targetCount, 0))),
    totalDamage: roundMetric(totalDamage),
  };
}

/**
 * Computes both theoretical estimates (from recipe + stat compilation under
 * stated conservative assumptions) and measured results (from emitted combat
 * events), keeping both blocks strictly separated.
 *
 * Expected single-hit damage uses the exact formula:
 * `normalHitDamage * (1 - critChance) + criticalHitDamage * critChance`.
 *
 * @param input - Recipe, optional stats, emitted domain events, and run window
 * @returns Separated `theoretical`, `measured`, `assumptions`, and flat `summary`
 */
export function computePowerMetricsBreakdown(
  input: PowerMetricsInput,
): PowerMetricsBreakdown {
  const compiled = resolveCompiledStats(input);
  const budgets = input.tickBudgets ?? createTickActivationBudgets();
  const targetDefense = toFiniteNonNegative(input.targetDefense, 0);
  const targetDamageReductionRatio = clampFinite(
    input.targetDamageReductionRatio,
    0,
    0.95,
    0,
  );

  const baseDamage = toFiniteNonNegative(compiled.baseDamage, 0);
  const modifiedDamage = toFiniteNonNegative(compiled.modifiedDamage, 0);
  const mitigatedDamage = computeMitigatedDamage(
    modifiedDamage,
    targetDefense,
    targetDamageReductionRatio,
  );
  const critChance = clampFinite(compiled.critChance, 0, 1, 0);
  const critMultiplier = Math.max(
    1,
    Number.isFinite(compiled.critMultiplier) ? compiled.critMultiplier : 1,
  );
  const normalHitDamage = mitigatedDamage;
  const criticalHitDamage = normalHitDamage * critMultiplier;
  const expectedSingleHitDamage =
    normalHitDamage * (1 - critChance) + criticalHitDamage * critChance;

  const effectiveRange = toFiniteNonNegative(compiled.effectiveRange, 0);
  const speed = toFiniteNonNegative(compiled.projectileSpeed, 0);
  const travelTimeSeconds =
    compiled.delivery === "projectile" && speed > 0
      ? effectiveRange / speed
      : 0;
  const shotCount = Math.max(
    0,
    Math.floor(toFiniteNonNegative(compiled.shotCount, 0)),
  );
  const areaRadius = toFiniteNonNegative(compiled.radius, 0);
  const areaSquareUnits = Math.PI * areaRadius * areaRadius;
  const { dotDamagePerSecond, dotTotalDamage } = computeDotEstimates(
    input.recipe,
    compiled,
  );
  const worstCaseDescendants = computeWorstCaseDescendants(
    input.recipe,
    compiled,
    input.targetCount,
    budgets,
  );

  const triggerBudgets: TheoreticalTriggerBudgets = {
    conditionalPerTick: budgets.conditionalRemaining,
    maxDepth: budgets.maxDepth,
    maxLiveProjectiles: budgets.maxLiveProjectiles,
    maxSpatialEntities: budgets.maxSpatialEntities,
    maxVisualCues: budgets.maxVisualCues,
    payloadPerTick: budgets.payloadRemaining,
  };

  const theoretical: TheoreticalPowerMetrics = {
    areaRadius: roundMetric(areaRadius),
    areaSquareUnits: roundMetric(areaSquareUnits),
    baseDamage: roundMetric(baseDamage),
    cooldownSeconds: roundMetric(
      toFiniteNonNegative(compiled.cooldownSeconds, 0),
    ),
    critChance: roundMetric(critChance, 4),
    criticalHitDamage: roundMetric(criticalHitDamage),
    critMultiplier: roundMetric(critMultiplier, 3),
    dotDamagePerSecond,
    dotTotalDamage,
    effectiveRange: roundMetric(effectiveRange),
    expectedSingleHitDamage: roundMetric(expectedSingleHitDamage),
    manaCost: roundMetric(toFiniteNonNegative(compiled.manaCost, 0)),
    maxCharges: Math.max(
      1,
      Math.floor(toFiniteNonNegative(compiled.maxCharges, 1)),
    ),
    mitigatedDamage: roundMetric(mitigatedDamage),
    modifiedDamage: roundMetric(modifiedDamage),
    normalHitDamage: roundMetric(normalHitDamage),
    shotCount,
    targetDamageReductionRatio: roundMetric(targetDamageReductionRatio, 4),
    targetDefense: roundMetric(targetDefense),
    travelTimeSeconds: roundMetric(travelTimeSeconds, 3),
    triggerBudgets,
    worstCaseDescendants,
  };

  const measured = measureEvents(
    input.events,
    input.observationWindowSeconds,
    input.targetCount,
    input.seed,
    input.observedPeakEntities ?? 0,
    input.observedStepCostMs ?? 0,
  );

  const summary: PowerMetricsSummary = {
    baseDamage: theoretical.baseDamage,
    cooldownSeconds: theoretical.cooldownSeconds,
    critChance: theoretical.critChance,
    critMultiplier: theoretical.critMultiplier,
    effectiveRange: theoretical.effectiveRange,
    expectedSingleHitDamage: theoretical.expectedSingleHitDamage,
    manaCost: theoretical.manaCost,
    maxCharges: theoretical.maxCharges,
    measuredDps: measured.measuredDps,
    measuredOverkillDamage: measured.overkillDamage,
    measuredTotalDamage: measured.totalDamage,
    mitigatedDamage: theoretical.mitigatedDamage,
    modifiedDamage: theoretical.modifiedDamage,
    observationWindowSeconds: measured.observationWindowSeconds,
    observedPeakEntities: measured.observedPeakEntities,
    observedStepCostMs: measured.observedStepCostMs,
    seed: measured.seed,
    shotCount: theoretical.shotCount,
    targetCount: measured.targetCount,
    worstCaseDescendants: theoretical.worstCaseDescendants,
  };

  const assumptions: readonly string[] = [
    "Expected single-hit damage = normal * (1 - critChance) + critical * critChance for one un-evading hit.",
    `Target mitigation assumes flat defense ${theoretical.targetDefense} and ${roundMetric(theoretical.targetDamageReductionRatio * 100, 1)}% DR.`,
    "Does not assume every pellet/projectile hits its target.",
    "Does not assume every conditional trigger or reaction fires.",
    "DoT estimates assume one full application per authored DoT status without external dispels or amplification.",
    `Worst-case descendants are bounded by tick budgets (maxDepth=${triggerBudgets.maxDepth}, payload=${triggerBudgets.payloadPerTick}, conditional=${triggerBudgets.conditionalPerTick}).`,
    "Measured DPS divides actual HP damage (excluding overkill) by observation window seconds; zero duration reports 0 DPS.",
  ];

  return {
    assumptions,
    measured,
    summary,
    theoretical,
  };
}

/**
 * Pure entry point returning the frozen `PowerMetricsSummary` contract consumed
 * by Arena Inspector (`D3`) and Saved Library (`D4`).
 * Safe for zero duration (`measuredDps === 0`), never returning `NaN` or `Infinity`.
 *
 * @param input - Recipe, optional stats, emitted domain events, and run window
 * @returns Flat `PowerMetricsSummary`
 */
export function computePowerMetricsSummary(
  input: PowerMetricsInput,
): PowerMetricsSummary {
  return computePowerMetricsBreakdown(input).summary;
}
