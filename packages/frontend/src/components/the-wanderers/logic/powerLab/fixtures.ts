import {
  POWER_RECIPE_SCHEMA_VERSION,
  type PowerRecipe,
  type WanderersServerRoomState,
} from "@resync-game-framework/api";
import { ENEMY_ARCHETYPES } from "../../data/regionContent";
import {
  createInitialGameplayState,
  type EnemyInstance,
  type GameplayState,
} from "../gameplayLoop";
import {
  createInitialWandererState,
  type GridPoint,
  type WandererState,
} from "../wandererSimulation";
import { createInitialPowerLabRuntime } from "./dispatcher";
import { applyInitialStatusesToEnemyRuntime } from "./simulationAdapter";
import type { ArenaScenarioConfig, PowerLabRuntimeState } from "./types";

/**
 * Canonical First-Slice Demo 1 recipe:
 * Ranged -> Cone x3 + Homing -> on impact apply Wet, then Shock -> Conduct jumps to nearby wet enemies.
 */
export const DEMO_CONDUCT_RECIPE: PowerRecipe = {
  activation: { mode: "active-press", slotHint: 1 },
  costs: { cooldownSeconds: 2.0, manaCost: 15, maxCharges: 1 },
  delivery: "projectile",
  description:
    "Fires 3 homing bolts that apply Wet then Shock on impact, triggering Conduct chain lightning to nearby wet enemies.",
  geometry: {
    count: 3,
    pattern: "cone",
    radius: 0.42,
    range: 8.5,
    spreadRad: 0.42,
  },
  id: "demo-wet-shock-conduct",
  name: "Stormwake Triad (Wet -> Shock)",
  nodes: [
    {
      category: "preset",
      featureId: "ranged-preset:coneTriple",
      nodeId: "n-cone-3",
      params: {},
      timing: "on-cast",
    },
    {
      category: "preset",
      featureId: "ranged-preset:homing",
      nodeId: "n-homing",
      params: {},
      timing: "on-cast",
    },
    {
      category: "status",
      duration: { kind: "seconds", seconds: 4.0 },
      featureId: "status:wet",
      nodeId: "n-wet",
      originMode: "impact-point",
      params: { durationSeconds: 4.0, magnitude: 1 },
      stackingMode: "refresh-duration",
      targetMode: "hit-target",
      timing: "on-impact",
    },
    {
      category: "status",
      duration: { kind: "seconds", seconds: 3.0 },
      featureId: "status:shock",
      nodeId: "n-shock",
      originMode: "impact-point",
      params: { durationSeconds: 3.0, magnitude: 10 },
      stackingMode: "add-stacks",
      targetMode: "hit-target",
      timing: "on-impact",
    },
  ],
  presentation: {
    accentColor: "#38bdf8",
    stageCues: ["cast", "travel", "hit", "conduct-arc"],
  },
  schemaVersion: POWER_RECIPE_SCHEMA_VERSION,
  source: "ability",
  tags: ["ability", "ranged", "demo-1"],
  targeting: { maxRange: 8.5, mode: "aim-direction" },
};

/** Negative control for Demo 1: Wet alone without Shock (must NOT trigger Conduct). */
export const DEMO_WET_ONLY_RECIPE: PowerRecipe = {
  ...DEMO_CONDUCT_RECIPE,
  description: "Fires 3 homing bolts that apply Wet only (no Conduct jump).",
  id: "demo-wet-only-control",
  name: "Tide Triad (Wet Only)",
  nodes: DEMO_CONDUCT_RECIPE.nodes.filter(
    (node) => node.featureId !== "status:shock",
  ),
};

/**
 * Canonical First-Slice Demo 2 recipe:
 * Melee -> Launch -> Ground Bounce -> delayed Aftershock (one landing per launch).
 */
export const DEMO_LAUNCH_BOUNCE_AFTERSHOCK_RECIPE: PowerRecipe = {
  activation: { mode: "active-press", slotHint: 0 },
  costs: { cooldownSeconds: 2.5, manaCost: 15, maxCharges: 1 },
  delivery: "melee",
  description:
    "Launches hit enemies airborne, schedules a delayed Aftershock at the impact spot, and triggers a single Ground Bounce shockwave on landing.",
  geometry: {
    count: 1,
    pattern: "arc",
    radius: 0.9,
    range: 2.6,
  },
  id: "demo-launch-bounce-aftershock",
  name: "Skybreaker Slam (Launch -> Bounce -> Aftershock)",
  nodes: [
    {
      category: "weapon",
      featureId: "melee-weapon:warhammer",
      nodeId: "n-warhammer",
      params: {},
      timing: "on-cast",
    },
    {
      category: "behavior",
      featureId: "melee-behavior:launch",
      nodeId: "n-launch",
      originMode: "impact-point",
      params: { airDurationSeconds: 0.75, peakHeight: 1.4 },
      targetMode: "hit-target",
      timing: "on-hit",
    },
    {
      category: "behavior",
      featureId: "melee-behavior:ground-bounce",
      nodeId: "n-ground-bounce",
      originMode: "impact-point",
      params: { damageMultiplier: 0.65, radius: 1.9 },
      targetMode: "enemies-in-radius",
      timing: "on-land",
    },
    {
      category: "behavior",
      featureId: "melee-behavior:aftershock",
      nodeId: "n-aftershock",
      originMode: "impact-point",
      params: { damageRatio: 0.6, delaySeconds: 0.45, radius: 1.8 },
      targetMode: "enemies-in-radius",
      timing: "on-hit",
    },
  ],
  presentation: {
    accentColor: "#f97316",
    stageCues: ["cast", "hit", "aftershock-ring", "ground-bounce-ring"],
  },
  schemaVersion: POWER_RECIPE_SCHEMA_VERSION,
  source: "ability",
  tags: ["ability", "melee", "demo-2"],
  targeting: { maxRange: 2.6, mode: "aim-direction" },
};

/** Invalid/unmet-prerequisite control for Demo 2: Ground Bounce without Launch. */
export const DEMO_BOUNCE_WITHOUT_LAUNCH_RECIPE: PowerRecipe = {
  ...DEMO_LAUNCH_BOUNCE_AFTERSHOCK_RECIPE,
  id: "demo-bounce-missing-launch",
  name: "Grounded Bounce (Missing Launch)",
  nodes: DEMO_LAUNCH_BOUNCE_AFTERSHOCK_RECIPE.nodes.filter(
    (node) => node.featureId !== "melee-behavior:launch",
  ),
};

function makeFixtureDummy(
  id: string,
  position: GridPoint,
  health = 160,
): EnemyInstance {
  const arch = ENEMY_ARCHETYPES.slime;
  return {
    attackCooldownSeconds: 99,
    bleedDamagePerSecond: 0,
    bleedRemainingSeconds: 0,
    bleedTickAccumulator: 0,
    burnDamagePerSecond: 0,
    burnRemainingSeconds: 0,
    burnTickAccumulator: 0,
    chillRemainingSeconds: 0,
    confusionBuildup: 0,
    confusionRemainingSeconds: 0,
    facing: -1,
    health,
    hitFlashSeconds: 0,
    hitRecoilDir: { x: 0, y: 0 },
    homePoint: { ...position },
    id,
    isAlpha: false,
    isBoss: false,
    kind: "slime",
    marks: [],
    maxHealth: health,
    name: arch.name,
    patrolPhase: 0,
    poisonDamagePerSecond: 0,
    poisonRemainingSeconds: 0,
    poisonStacks: 0,
    poisonTickAccumulator: 0,
    position: { ...position },
    ring: arch.ring,
    stunRemainingSeconds: 99,
    telegraphRemainingSeconds: 0,
    telegraphTarget: null,
    velocity: { x: 0, y: 0 },
  };
}

/**
 * Builds the canonical Demo 1 seeded 3-target + 1 dry-control-target scenario:
 * - `target-1` at `(3.5, 0)`: directly ahead, struck first by center bolt (`[Wet, Shock]`).
 * - `target-2` at `(5.3, 1.35)`: pre-primed `Wet`, within `3.8u` Conduct radius of `target-1` (`2.25u`).
 * - `target-3` at `(5.3, -1.35)`: pre-primed `Wet`, within `3.8u` Conduct radius of `target-1` (`2.25u`).
 * - `target-dry-control` at `(2.4, -2.55)`: DRY control target within `3.8u` Conduct radius of `target-1`
 *   (`2.77u`) and clear of the forward homing cone — must take 0 Conduct jump damage!
 *
 * @returns Initialized `{ wanderer, gameplay, runtime }`
 */
export function createConductThreeTargetScenario(): {
  gameplay: GameplayState;
  runtime: PowerLabRuntimeState;
  wanderer: WandererState;
} {
  const wanderer: WandererState = {
    ...createInitialWandererState(),
    mana: 100,
    maxMana: 100,
    mode: "paused",
    position: { x: 0, y: 0 },
  };
  let runtime = createInitialPowerLabRuntime();
  runtime = applyInitialStatusesToEnemyRuntime(runtime, "target-2", ["wet"]);
  runtime = applyInitialStatusesToEnemyRuntime(runtime, "target-3", ["wet"]);

  const gameplay: GameplayState = {
    ...createInitialGameplayState(),
    boostPickups: [],
    enemies: [
      makeFixtureDummy("target-1", { x: 1.9, y: 0 }),
      makeFixtureDummy("target-2", { x: 3.4, y: 1.15 }),
      makeFixtureDummy("target-3", { x: 3.4, y: -1.15 }),
      makeFixtureDummy("target-dry-control", { x: 0.9, y: -2.4 }),
    ],
    foragePickups: [],
    itemPickups: [],
    powerLab: runtime,
  };

  return { gameplay, runtime, wanderer };
}

/**
 * Builds the canonical Demo 2 melee scenario:
 * - `target-launch` at `(1.55, 0)` inside melee reach.
 * - `target-nearby` at `(2.85, 0.55)` outside primary melee reach if using punch, or inside
 *   Ground Bounce (`1.9u`) & Aftershock (`1.8u`) AoE around `target-launch`!
 *
 * @returns Initialized `{ wanderer, gameplay, runtime }`
 */
export function createLaunchBounceScenario(): {
  gameplay: GameplayState;
  runtime: PowerLabRuntimeState;
  wanderer: WandererState;
} {
  const wanderer: WandererState = {
    ...createInitialWandererState(),
    mana: 100,
    maxMana: 100,
    mode: "paused",
    position: { x: 0, y: 0 },
  };
  const runtime = createInitialPowerLabRuntime();
  const gameplay: GameplayState = {
    ...createInitialGameplayState(),
    boostPickups: [],
    enemies: [
      makeFixtureDummy("target-launch", { x: 1.55, y: 0 }, 220),
      makeFixtureDummy("target-nearby", { x: 2.95, y: 0.4 }, 220),
    ],
    foragePickups: [],
    itemPickups: [],
    powerLab: runtime,
  };
  return { gameplay, runtime, wanderer };
}

/** Default C2/D3 Arena scenario fixture. */
export const DEFAULT_ARENA_SCENARIO_CONFIG: ArenaScenarioConfig = {
  cooldownBypass: false,
  disableEnemyAttacks: true,
  distanceUnits: 2.0,
  enemyArchetype: "slime",
  forcedCrit: false,
  freezeEnemyMovement: true,
  includeDryControlTarget: true,
  infiniteTargetHp: false,
  invinciblePlayer: true,
  preAppliedStatuses: [],
  presetId: "conduct-triad",
  seed: 42,
  simulatedPartySize: 1,
  targetCount: 3,
  targetSpacingUnits: 1.2,
  unlimitedMana: true,
};

/** Sample authoritative room state fixture for C5 / D5 tests. */
export const SAMPLE_SERVER_ROOM_STATE: WanderersServerRoomState = {
  allowLabMutations: true,
  defeatedEnemyIds: [],
  enemies: [
    {
      airborneHeight: 0,
      health: 160,
      id: "srv-enemy-1",
      isAlpha: false,
      isBoss: false,
      kind: "slime",
      maxHealth: 160,
      position: { x: 4, y: 0 },
      statuses: [],
    },
  ],
  members: {
    "player-1": {
      downedReviveProgress: 0,
      facing: 1,
      health: 100,
      id: "player-1",
      lastProcessedSeq: 0,
      level: 1,
      mana: 100,
      maxHealth: 100,
      maxMana: 100,
      name: "Wanderer One",
      position: { x: 0, y: 0 },
      status: "alive",
    },
  },
  phase: "playing",
  runId: "run-fixture-1",
  runNonce: 1,
  seed: 42,
  tick: 0,
};
