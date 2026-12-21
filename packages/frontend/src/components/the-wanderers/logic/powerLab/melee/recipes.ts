import {
  POWER_RECIPE_SCHEMA_VERSION,
  type PowerRecipe,
} from "@resync-game-framework/api";

/**
 * Sample recipe 1: Airborne combo (`launch`, `ground-bounce`, `aftershock`).
 */
export const MELEE_SAMPLE_SKYBREAKER_RECIPE: PowerRecipe = {
  activation: { mode: "active-press", slotHint: 0 },
  costs: { cooldownSeconds: 2.5, manaCost: 15, maxCharges: 1 },
  delivery: "melee",
  description:
    "Launches hit foes airborne, schedules an Aftershock at the impact point, and triggers one Ground Bounce shockwave on landing.",
  geometry: { count: 1, pattern: "arc", radius: 0.9, range: 2.6 },
  id: "melee-sample-skybreaker",
  name: "Skybreaker Slam",
  nodes: [
    {
      category: "weapon",
      featureId: "melee-weapon:warhammer",
      nodeId: "b2-n-warhammer",
      params: {},
      timing: "on-cast",
    },
    {
      category: "behavior",
      featureId: "melee-behavior:launch",
      nodeId: "b2-n-launch",
      originMode: "impact-point",
      params: { airDurationSeconds: 0.75, peakHeight: 1.4 },
      targetMode: "hit-target",
      timing: "on-hit",
    },
    {
      category: "behavior",
      featureId: "melee-behavior:ground-bounce",
      nodeId: "b2-n-ground-bounce",
      originMode: "impact-point",
      params: { damageMultiplier: 0.65, radius: 1.9 },
      targetMode: "enemies-in-radius",
      timing: "on-land",
    },
    {
      category: "behavior",
      featureId: "melee-behavior:aftershock",
      nodeId: "b2-n-aftershock",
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
  tags: ["ability", "melee", "b2", "displacement"],
  targeting: { maxRange: 2.6, mode: "aim-direction" },
};

/**
 * Sample recipe 2: Displacement & collision combo (`pull`, `grab-and-throw`, `collision-damage`).
 */
export const MELEE_SAMPLE_TEMPEST_THROW_RECIPE: PowerRecipe = {
  activation: { mode: "active-press", slotHint: 1 },
  costs: { cooldownSeconds: 3.0, manaCost: 18, maxCharges: 1 },
  delivery: "melee",
  description:
    "Reels enemies in with Pull, grabs weakened targets, and hurls them through peers or into walls for Collision Slam bonus damage.",
  geometry: { count: 1, pattern: "arc", radius: 0.95, range: 3.1 },
  id: "melee-sample-tempest-throw",
  name: "Tempest Throw",
  nodes: [
    {
      category: "weapon",
      featureId: "melee-weapon:scythe",
      nodeId: "b2-n-scythe",
      params: {},
      timing: "on-cast",
    },
    {
      category: "behavior",
      featureId: "melee-behavior:pull",
      nodeId: "b2-n-pull",
      originMode: "caster",
      params: { pullDistance: 1.8 },
      targetMode: "hit-target",
      timing: "on-hit",
    },
    {
      category: "behavior",
      featureId: "melee-behavior:grab-and-throw",
      nodeId: "b2-n-grab-throw",
      originMode: "impact-point",
      params: {
        maxTargetHpRatio: 0.5,
        throwDamageRatio: 1.25,
        throwDistance: 4.5,
      },
      targetMode: "hit-target",
      timing: "on-hit",
    },
    {
      category: "behavior",
      featureId: "melee-behavior:collision-damage",
      nodeId: "b2-n-collision",
      originMode: "impact-point",
      params: { collisionRadius: 0.85, damageMultiplier: 0.75 },
      targetMode: "enemies-in-radius",
      timing: "on-hit",
    },
  ],
  presentation: {
    accentColor: "#a855f7",
    stageCues: ["cast", "hit", "displacement"],
  },
  schemaVersion: POWER_RECIPE_SCHEMA_VERSION,
  source: "ability",
  tags: ["ability", "melee", "b2", "throw"],
  targeting: { maxRange: 3.1, mode: "aim-direction" },
};

/**
 * Sample recipe 3: Precision charge-release combo (`sweet-spot`, `backstab`,
 * `perfect-timing`, `momentum`, `execution`).
 */
export const MELEE_SAMPLE_PRECISION_STRIKE_RECIPE: PowerRecipe = {
  activation: { chargeMaxSeconds: 0.72, mode: "charge-release", slotHint: 0 },
  costs: { cooldownSeconds: 1.8, manaCost: 12, maxCharges: 1 },
  delivery: "melee",
  description:
    "Rewards rushing tip-range backstabs released inside the golden charge window; executes low-HP non-boss targets.",
  geometry: { count: 1, pattern: "line", radius: 0.65, range: 3.7 },
  id: "melee-sample-precision-strike",
  name: "Gilded Execution Thrust",
  nodes: [
    {
      category: "weapon",
      featureId: "melee-weapon:spear",
      nodeId: "b2-n-spear",
      params: {},
      timing: "on-cast",
    },
    {
      category: "behavior",
      featureId: "melee-behavior:sweet-spot",
      nodeId: "b2-n-sweet-spot",
      params: { damageMultiplier: 1.4, minReachRatio: 0.68 },
      targetMode: "hit-target",
      timing: "on-hit",
    },
    {
      category: "behavior",
      featureId: "melee-behavior:backstab",
      nodeId: "b2-n-backstab",
      params: { damageMultiplier: 1.65 },
      targetMode: "hit-target",
      timing: "on-hit",
    },
    {
      category: "behavior",
      featureId: "melee-behavior:perfect-timing",
      nodeId: "b2-n-perfect-timing",
      params: {
        bonusCritChance: 0.5,
        damageMultiplier: 1.45,
        windowEndRatio: 0.88,
        windowStartRatio: 0.68,
      },
      targetMode: "hit-target",
      timing: "on-cast",
    },
    {
      category: "behavior",
      featureId: "melee-behavior:momentum",
      nodeId: "b2-n-momentum",
      params: { bonusPerSpeedUnit: 0.12, maxBonusRatio: 0.85 },
      targetMode: "hit-target",
      timing: "on-hit",
    },
    {
      category: "behavior",
      featureId: "melee-behavior:execution",
      nodeId: "b2-n-execution",
      params: {
        damageMultiplier: 2.0,
        hpThreshold: 0.25,
        instantKillNonBoss: true,
      },
      targetMode: "hit-target",
      timing: "on-hit",
    },
  ],
  presentation: {
    accentColor: "#14b8a6",
    stageCues: ["charge", "cast", "hit"],
  },
  schemaVersion: POWER_RECIPE_SCHEMA_VERSION,
  source: "ability",
  tags: ["ability", "melee", "b2", "precision"],
  targeting: { maxRange: 3.7, mode: "aim-direction" },
};

/**
 * Sample recipe 4: Channeled follow-up combo (`channeling`, `echo-strike`, `shockwave`).
 */
export const MELEE_SAMPLE_ECHO_CYCLONE_RECIPE: PowerRecipe = {
  activation: { channelTickSeconds: 0.22, mode: "channel", slotHint: 2 },
  costs: { cooldownSeconds: 1.5, manaCost: 8, maxCharges: 1 },
  delivery: "melee",
  description:
    "Sustains spinning strikes while draining mana, repeating ghost Echo Strikes and firing traveling Shockwaves from each cast snapshot.",
  geometry: { count: 1, pattern: "ring", radius: 1.0, range: 3.3 },
  id: "melee-sample-echo-cyclone",
  name: "Echoing Cyclone",
  nodes: [
    {
      category: "weapon",
      featureId: "melee-weapon:polearm",
      nodeId: "b2-n-polearm",
      params: {},
      timing: "on-cast",
    },
    {
      category: "behavior",
      featureId: "melee-behavior:channeling",
      nodeId: "b2-n-channeling",
      params: { manaPerSecond: 14, tickIntervalSeconds: 0.22 },
      targetMode: "self",
      timing: "on-channel-tick",
    },
    {
      category: "behavior",
      featureId: "melee-behavior:echo-strike",
      nodeId: "b2-n-echo-strike",
      originMode: "caster",
      params: { damageRatio: 0.55, delaySeconds: 0.28, offsetDistance: 0.5 },
      targetMode: "enemies-in-radius",
      timing: "on-hit",
    },
    {
      category: "behavior",
      featureId: "melee-behavior:shockwave",
      nodeId: "b2-n-shockwave",
      originMode: "caster",
      params: { damageRatio: 0.65, maxRange: 5.5, speed: 10 },
      targetMode: "enemies-in-radius",
      timing: "on-cast",
    },
  ],
  presentation: {
    accentColor: "#0ea5e9",
    stageCues: ["cast", "travel", "hit", "aftershock-ring"],
  },
  schemaVersion: POWER_RECIPE_SCHEMA_VERSION,
  source: "ability",
  tags: ["ability", "melee", "b2", "channel"],
  targeting: { maxRange: 5.5, mode: "aim-direction" },
};

/** All canonical B2 melee sample recipes keyed by ID. */
export const MELEE_SAMPLE_RECIPES: readonly PowerRecipe[] = [
  MELEE_SAMPLE_SKYBREAKER_RECIPE,
  MELEE_SAMPLE_TEMPEST_THROW_RECIPE,
  MELEE_SAMPLE_PRECISION_STRIKE_RECIPE,
  MELEE_SAMPLE_ECHO_CYCLONE_RECIPE,
];
