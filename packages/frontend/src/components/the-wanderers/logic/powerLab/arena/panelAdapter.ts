import type { PowerMetricsSummary } from "../types";
import type { ArenaScenarioDriver } from "./driver";
import { ARENA_PRESET_CATALOG } from "./presets";
import type { ArenaPanelAdapterState, ReactionBenchRequest } from "./types";

/** Default Reaction Bench selection showcasing Conduct (`wet` + `shock` on a triad). */
export const DEFAULT_REACTION_BENCH_REQUEST: ReactionBenchRequest = {
  baseAttack: 24,
  first: "wet",
  firstStacks: 1,
  mode: "play-chain",
  order: "a-then-b",
  second: "shock",
  secondStacks: 1,
  targetGroup: "triad",
};

/**
 * Builds a pure, React-free adapter state snapshot for D3 Arena & Reaction Bench panels.
 * @param driver - Active `ArenaScenarioDriver`
 * @param metrics - Optional pre-computed metrics summary (fallback zeroed snapshot if omitted)
 * @returns Immutable `ArenaPanelAdapterState`
 */
export function buildArenaPanelAdapterState(
  driver: ArenaScenarioDriver,
  metrics?: PowerMetricsSummary,
): ArenaPanelAdapterState {
  const frame = driver.getFrameView();
  const scenario = driver.getScenarioConfig();
  const totalDamage = Object.values(frame.targetDamageTakenById).reduce(
    (sum, n) => sum + n,
    0,
  );
  const windowSeconds = Math.max(0, frame.elapsedSeconds);
  const fallbackMetrics: PowerMetricsSummary = {
    baseDamage: 0,
    cooldownSeconds: 0,
    critChance: scenario.forcedCrit ? 1 : 0,
    critMultiplier: scenario.forcedCrit ? 1.75 : 1,
    effectiveRange: scenario.distanceUnits,
    expectedSingleHitDamage: 0,
    manaCost: 0,
    maxCharges: 1,
    measuredDps:
      windowSeconds > 0 ? Number((totalDamage / windowSeconds).toFixed(2)) : 0,
    measuredOverkillDamage: 0,
    measuredTotalDamage: totalDamage,
    mitigatedDamage: frame.playerDamagePrevented,
    modifiedDamage: 0,
    observationWindowSeconds: Number(windowSeconds.toFixed(3)),
    observedPeakEntities:
      frame.gameplay.enemies.length +
      frame.gameplay.playerProjectiles.length +
      frame.gameplay.companions.length,
    observedStepCostMs: 0,
    seed: scenario.seed,
    shotCount: 0,
    targetCount: frame.gameplay.enemies.length,
    worstCaseDescendants: 0,
  };

  return {
    currentFrame: frame.currentTick,
    display: frame.display,
    events: driver.getAllRecordedEvents(),
    isPaused: frame.isPaused,
    metrics: metrics ?? fallbackMetrics,
    playbackSpeed: frame.playbackSpeed,
    presetCatalog: ARENA_PRESET_CATALOG,
    reactionBenchDefaults: DEFAULT_REACTION_BENCH_REQUEST,
    scenario,
    simulatedAllies: frame.simulatedAllies,
    totalFrames: frame.maxRecordedTick + 1,
  };
}
