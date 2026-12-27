import { getEnemyVisualSet } from "../data/enemyVisualSet";
import {
  advanceToNextEvolutionMilestone,
  createInitialGameplayState,
  type GameplayState,
  spawnDebugEnemy,
  withDefaultLoadout,
} from "./gameplayLoop";
import { type BackpackState, createEmptyBackpack } from "./inventory";
import { createNpcInstance, type NpcDefinition, type NpcInstance } from "./npc";
import {
  DEFAULT_WANDERER_CONFIG,
  type GridBounds,
  type GridPoint,
  type WandererState,
} from "./wandererSimulation";
import {
  createInitialWeaponArsenal,
  type WeaponArsenalState,
} from "./weaponGems";
import { takeGear } from "./weaponGems/loot";
import type { WorldMapData } from "./worldMap";

/** Persistent meta flag recorded once the player finishes or skips the tutorial. */
export const META_FLAG_TUTORIAL_COMPLETED = "tutorial_completed";

/** Custom NPC action tag emitted by the Awakening Cave in Haven Town. */
export const ACTION_REPLAY_TUTORIAL = "replay-tutorial";

/** Custom NPC action tag emitted by the Haven Town exit portal at the end of the tutorial. */
export const ACTION_TUTORIAL_EXIT = "tutorial-exit";

/** Ordered stages of the interactive teach-by-playing tutorial. */
export const TUTORIAL_STAGES = [
  "move",
  "dodge",
  "melee",
  "ranged",
  "gem",
  "level",
  "evolve",
  "exit",
] as const;

/** Active tutorial stage identifier. */
export type TutorialStage = (typeof TUTORIAL_STAGES)[number];

/** Starting spawn point inside the Awakening Chamber. */
export const TUTORIAL_SPAWN: GridPoint = { x: -33, y: 0 };

/** Bounds for the linear left-to-right tutorial sanctuary corridor. */
export const TUTORIAL_WORLD_BOUNDS: GridBounds = {
  maxX: 38,
  maxY: 6.5,
  minX: -38,
  minY: -6.5,
};

/** X coordinate of the glowing Haven Town exit portal inside the tutorial. */
export const TUTORIAL_EXIT_PORTAL_POS: GridPoint = { x: 34.5, y: 0 };

/** X coordinate of the Echo Shrine circle that grants the Lv. 10 evolution preview. */
export const TUTORIAL_EVOLVE_SHRINE_X = 30.5;

/** X coordinate of the shallow ink stream preventing melee walk-over in the ranged chamber. */
export const TUTORIAL_RANGED_STREAM_X = 10;

/** X coordinate of the gentle pulsing wave inside the dodge chamber. */
export const TUTORIAL_DODGE_WAVE_X = -16.2;

/** X coordinates of each chamber's rune barrier gate (solid while its prerequisite stage is incomplete). */
export const TUTORIAL_GATES: readonly {
  id: string;
  requiredPast: TutorialStage;
  x: number;
}[] = [
  { id: "gate-move", requiredPast: "move", x: -22 },
  { id: "gate-dodge", requiredPast: "dodge", x: -9.5 },
  { id: "gate-melee", requiredPast: "melee", x: 3.5 },
  { id: "gate-ranged", requiredPast: "ranged", x: 16.5 },
  { id: "gate-gem", requiredPast: "level", x: 27.5 },
];

/** Tutorial enemy IDs keyed per chamber so progression tracking stays exact. */
export const TUTORIAL_ENEMY_IDS = {
  gemBrute: "tut-brute-1",
  meleePuffA: "tut-puff-1",
  meleePuffB: "tut-puff-2",
  rangedSporeA: "tut-spore-1",
  rangedSporeB: "tut-spore-2",
} as const;

/** Real weapon and gem catalog IDs used in the tutorial rooms. */
export const TUTORIAL_MELEE_WEAPON_ID = "melee:katana";
export const TUTORIAL_RANGED_WEAPON_ID = "ranged:bow";
export const TUTORIAL_GEM_ID = "gem:ranged-preset:coneTriple";

/** Compass diamond rune coordinates teaching all 4 movement directions around spawn. */
export const TUTORIAL_MOVE_RUNES: readonly {
  dir: "w" | "a" | "s" | "d";
  point: GridPoint;
}[] = [
  { dir: "w", point: { x: -33, y: 2.0 } },
  { dir: "a", point: { x: -35.0, y: 0 } },
  { dir: "s", point: { x: -33, y: -2.0 } },
  { dir: "d", point: { x: -30.5, y: 0 } },
];

/** Live tutorial progression state tracked alongside the simulation. */
export interface TutorialState {
  /** Which movement directions (`W/A/S/D`) have been tried in the Awakening Chamber. */
  movedDirs: { a: boolean; d: boolean; s: boolean; w: boolean };
  /** Previous player position used to detect movement direction cleanly. */
  lastPosition: GridPoint | null;
  /** Whether the player launched the tutorial by replaying from Haven Town. */
  isReplay: boolean;
  /** Whether the opening darkness wake-up cutscene is still playing. */
  introOpen: boolean;
  /** Whether the player has performed a dodge (`Space`) inside the dodge chamber. */
  dodgedInChamber: boolean;
  /** Whether the player has equipped the Bow from the ranged chamber. */
  pickedRangedWeapon: boolean;

  /** Whether the equipped bow currently fires a three-arrow fan. */
  socketedGem: boolean;
  /** Whether the melee chamber enemies have been spawned. */
  spawnedMeleeEnemies: boolean;
  /** Whether the ranged chamber enemies have been spawned. */
  spawnedRangedEnemies: boolean;
  /** Whether the gem chamber brute has been spawned. */
  spawnedGemEnemy: boolean;
  /** Whether the Lv. 10 Evolution Echo shrine has been activated. */
  triggeredEvolutionPreview: boolean;
  /** Elapsed time inside the current stage (drives context-sensitive hint pulses). */
  stageElapsedSeconds: number;
  /** Current tutorial stage. */
  stage: TutorialStage;
  /** Defeated melee puff count (0..2). */
  meleeDefeated: number;
  /** Defeated ranged hover spore count (0..2). */
  rangedDefeated: number;
  /** Whether the gem-room Ink Brute has been defeated. */
  gemBruteDefeated: boolean;
}

/**
 * Returns the 0-based index of a tutorial stage.
 * @param stage - Tutorial stage identifier
 * @returns Stage index (`0..6`)
 */
export function getTutorialStageIndex(stage: TutorialStage): number {
  return TUTORIAL_STAGES.indexOf(stage);
}

/**
 * Creates a fresh `TutorialState` starting at the wake-up cutscene and Move chamber.
 * @param isReplay - `true` when replayed from Haven Town's Awakening Cave
 * @returns Initial tutorial state
 */
export function createInitialTutorialState(isReplay = false): TutorialState {
  return {
    dodgedInChamber: false,
    gemBruteDefeated: false,
    introOpen: !isReplay,
    isReplay,
    lastPosition: null,
    meleeDefeated: 0,
    movedDirs: { a: false, d: false, s: false, w: false },
    pickedRangedWeapon: false,

    rangedDefeated: 0,
    socketedGem: false,
    spawnedGemEnemy: false,
    spawnedMeleeEnemies: false,
    spawnedRangedEnemies: false,
    stage: "move",
    stageElapsedSeconds: 0,
    triggeredEvolutionPreview: false,
  };
}

/**
 * Generates the compact, underground tutorial world map.
 * @returns Immutable tutorial `WorldMapData`
 */
export function createTutorialWorld(): WorldMapData {
  return {
    bounds: TUTORIAL_WORLD_BOUNDS,
    bridge: { height: 0, width: 0, x: 0, y: 0 },
    landmarks: [
      {
        color: "#e89c3d",
        id: "tut-awakening",
        name: "Awakening Stone",
        point: { x: -30, y: 0 },
        radius: 3.5,
      },
      {
        color: "#7c3aed",
        id: "tut-dodge-lane",
        name: "Pulse Crossing",
        point: { x: -16, y: 0 },
        radius: 3.5,
      },
      {
        color: "#ef4444",
        id: "tut-melee-ring",
        name: "Blade Clearing",
        point: { x: -3, y: 0 },
        radius: 3.8,
      },
      {
        color: "#22c55e",
        id: "tut-ranged-court",
        name: "Stream Overlook",
        point: { x: 9.5, y: 0 },
        radius: 4.0,
      },
      {
        color: "#f59e0b",
        id: "tut-gem-sanctum",
        name: "Lapidary Altar",
        point: { x: 22, y: 0 },
        radius: 3.8,
      },
      {
        color: "#38bdf8",
        id: "tut-echo-shrine",
        name: "Echo Shrine",
        point: { x: TUTORIAL_EVOLVE_SHRINE_X, y: 0 },
        radius: 3.8,
      },
    ],
    meadowPatches: [],
    paths: [],
    pond: { center: { x: 999, y: 999 }, radiusX: 1, radiusY: 1 },
    props: [],
    tufts: [],
  };
}

/**
 * Builds the Haven Town exit portal NPC placed at the eastern end of the tutorial corridor.
 * @returns Exit portal NPC instance
 */
export function createTutorialExitPortalNpc(): NpcInstance {
  const def: NpcDefinition = {
    category: "shrine",
    collisionRadius: 0.65,
    facing: 1,
    hasCollision: false,
    id: "npc-tutorial-exit-portal",
    interactionRadius: 3.2,
    interactions: [
      {
        actionTag: ACTION_TUTORIAL_EXIT,
        description: "Step through the glowing Waystone into Haven Town.",
        id: "exit-tutorial",
        kind: "custom",
        label: "Enter Haven Town",
        title: "Haven Waystone",
      },
    ],
    name: "Haven Waystone",
    promptLabel: "Enter Haven Town",
    title: "Return to the Square",
    visual: {
      accentColor: "#14b8a6",
      bobbing: false,
      labelColor: "#263349",
      scale: 1.45,
      shape: "portal-arch",
    },
  };
  return createNpcInstance(def, { ...TUTORIAL_EXIT_PORTAL_POS });
}

/**
 * Builds the Awakening Cave building/shrine inside Haven Town so players can
 * replay the tutorial anytime without losing Pack, Coins, or Town Vault items.
 * @returns Awakening Cave NPC definition
 */
export function createTutorialShrineNpcDefinition(): NpcDefinition {
  return {
    category: "shrine",
    collisionBox: {
      halfWidth: 1.5,
      maxYOffset: 1.1,
      minYOffset: -0.35,
    },
    collisionRadius: 1.2,
    facing: 1,
    hasCollision: true,
    id: "npc-training-arch",
    interactionRadius: 3.1,
    interactions: [
      {
        actionTag: ACTION_REPLAY_TUTORIAL,
        description:
          "Crawl back into the Awakening Cave to replay the tutorial: movement, dodging, melee & ranged combat, weapon gems, and evolution.",
        id: "replay-tutorial-action",
        kind: "custom",
        label: "Enter Awakening Cave",
        title: "Awakening Cave",
      },
    ],
    name: "Awakening Cave",
    promptLabel: "Enter Awakening Cave",
    title: "Where you awoke",
    visual: {
      accentColor: "#65a30d",
      bobbing: false,
      labelColor: "#263349",
      scale: 1.65,
      shape: "shrine",
    },
  };
}

/**
 * Builds a weak, charming tutorial monster using `spawnDebugEnemy` defaults.
 * @param base - Base gameplay state
 * @param options - Monster ID, label, spawn point, archetype, and max HP
 * @returns Updated gameplay state with the monster appended
 */
function addTutorialEnemy(
  base: GameplayState,
  options: {
    footprintRadius?: number;
    id: string;
    isAlpha?: boolean;
    kind: "slime" | "sprite";
    maxHealth: number;
    name: string;
    point: GridPoint;
    visualKey: Parameters<typeof getEnemyVisualSet>[0];
  },
): GameplayState {
  const withSpawned = spawnDebugEnemy(
    base,
    options.kind,
    options.point,
    Boolean(options.isAlpha),
  );
  const idx = withSpawned.enemies.length - 1;
  const spawned = withSpawned.enemies[idx];
  if (!spawned) return withSpawned;
  const customized = {
    ...spawned,
    footprintRadius: options.footprintRadius ?? 0.52,
    health: options.maxHealth,
    homePoint: { ...options.point },
    id: options.id,
    maxHealth: options.maxHealth,
    name: options.name,
    position: { ...options.point },
    ring: 1 as const,
    visualSet: getEnemyVisualSet(options.visualKey),
  };
  const nextEnemies = [...withSpawned.enemies];
  nextEnemies[idx] = customized;
  return {
    ...withSpawned,
    enemies: nextEnemies,
  };
}

/** Chamber X bounds keeping tutorial enemies inside their own rooms. */
const TUTORIAL_ENEMY_CHAMBER_BOUNDS: Record<
  string,
  { maxX: number; minX: number }
> = {
  [TUTORIAL_ENEMY_IDS.meleePuffA]: { maxX: 2.6, minX: -8.6 },
  [TUTORIAL_ENEMY_IDS.meleePuffB]: { maxX: 2.6, minX: -8.6 },
  [TUTORIAL_ENEMY_IDS.rangedSporeA]: {
    maxX: 15.8,
    minX: TUTORIAL_RANGED_STREAM_X + 1.15,
  },
  [TUTORIAL_ENEMY_IDS.rangedSporeB]: {
    maxX: 15.8,
    minX: TUTORIAL_RANGED_STREAM_X + 1.15,
  },
  "tut-cinder-north": { maxX: 26.6, minX: 21 },
  "tut-cinder-south": { maxX: 26.6, minX: 21 },
  [TUTORIAL_ENEMY_IDS.gemBrute]: { maxX: 26.6, minX: 21.0 },
};

/** Keep practice enemies on the floor of their own chamber. */
function clampTutorialEnemiesToChambers(
  gameplay: GameplayState,
): GameplayState {
  let changed = false;
  const nextEnemies = gameplay.enemies.map((enemy) => {
    const limits = TUTORIAL_ENEMY_CHAMBER_BOUNDS[enemy.id];
    if (!limits) return enemy;
    const clampedX = Math.max(
      limits.minX,
      Math.min(limits.maxX, enemy.position.x),
    );
    const clampedY = Math.max(
      -caveHalfWidth(clampedX),
      Math.min(caveHalfWidth(clampedX), enemy.position.y),
    );
    if (clampedX === enemy.position.x && clampedY === enemy.position.y) {
      return enemy;
    }
    changed = true;
    return {
      ...enemy,
      position: { x: clampedX, y: clampedY },
    };
  });
  return changed ? { ...gameplay, enemies: nextEnemies } : gameplay;
}

/**
 * Initializes the isolated solo tutorial `GameplayState` with its curated
 * weapons, gem pedestal, and Haven exit portal (enemies spawn per chamber).
 * @param metaFlags - Existing meta flags to preserve while inside the tutorial
 * @param metaWallet - Existing meta wallet to preserve while inside the tutorial
 * @param backpack - Player's Pack (preserved untouched across replay)
 * @returns Ready-to-play tutorial gameplay state
 */
export function createTutorialGameplayState(
  metaFlags: GameplayState["worldFlags"] = {},
  metaWallet: GameplayState["wallet"] = {},
  backpack: BackpackState = createEmptyBackpack(12),
): GameplayState {
  const starterArsenal: WeaponArsenalState = createInitialWeaponArsenal();
  const base = withDefaultLoadout(
    createInitialGameplayState(DEFAULT_WANDERER_CONFIG),
  );
  return {
    ...base,
    backpack,
    boostPickups: [],
    enemies: [],
    evolutionGemPickups: [],
    foragePickups: [],
    gemPickups: [],
    itemPickups: [],
    lootPickups: [],
    npcs: [],
    pendingEvolutionChoice: false,
    toast: null,
    unlockedAbilities: [],
    wallet: { ...(metaWallet ?? {}) },
    weaponArsenal: starterArsenal,
    weaponPickups: [],
    worldFlags: { ...(metaFlags ?? {}) },
  };
}

/**
 * Returns the maximum X coordinate the player may currently walk to,
 * enforcing locked rune gates and the ranged chamber's shallow ink stream.
 * @param tutorial - Current tutorial state
 * @returns Rightmost allowed X position
 */
export function getTutorialMaxWalkableX(tutorial: TutorialState): number {
  if (tutorial.stage === "dodge") return TUTORIAL_DODGE_WAVE_X - 0.45;
  const stageIdx = getTutorialStageIndex(tutorial.stage);
  for (const gate of TUTORIAL_GATES) {
    if (stageIdx <= getTutorialStageIndex(gate.requiredPast)) {
      if (gate.requiredPast === "ranged") {
        // Keep melee walk-over behind the shallow stream so arrows shine.
        return TUTORIAL_RANGED_STREAM_X - 0.8;
      }
      return gate.x - 0.55;
    }
  }
  return TUTORIAL_WORLD_BOUNDS.maxX - 1.2;
}

/**
 * Clamps a candidate world coordinate inside the tutorial corridor and
 * respects any locked rune barrier gate.
 * @param point - Proposed world coordinate
 * @param tutorial - Current tutorial state
 * @param dodging - True only during active dash movement
 * @returns Safe clamped coordinate
 */
export function clampTutorialPosition(
  point: GridPoint,
  tutorial: TutorialState,
  dodging = false,
): GridPoint {
  const maxX =
    dodging && tutorial.stage === "dodge"
      ? TUTORIAL_DODGE_WAVE_X + 3
      : getTutorialMaxWalkableX(tutorial);
  const x = Math.max(-36.8, Math.min(maxX, point.x));
  const radius = caveHalfWidth(x);
  return { x, y: Math.max(-radius, Math.min(radius, point.y)) };
}

/**
 * Checks whether a rune gate is currently unlocked (dissolved).
 * @param gate - Gate entry from `TUTORIAL_GATES`
 * @param tutorial - Current tutorial state
 * @returns `true` if the gate is open
 */
export function isTutorialGateOpen(
  gate: (typeof TUTORIAL_GATES)[number],
  tutorial: TutorialState,
): boolean {
  return (
    getTutorialStageIndex(tutorial.stage) >
    getTutorialStageIndex(gate.requiredPast)
  );
}

/** Half-width of the walkable floor at x; narrow the passage under each arch. */
export function caveHalfWidth(x: number) {
  let distance = TUTORIAL_WORLD_BOUNDS.maxX - Math.abs(x);
  for (const gate of TUTORIAL_GATES)
    distance = Math.min(distance, Math.abs(x - gate.x));
  distance = Math.min(distance, Math.abs(x - TUTORIAL_RANGED_STREAM_X));
  return Math.min(3.45, 0.62 + Math.max(0, distance - 0.8) * 1.08);
}

/** Equip the find at the player's feet or socket the fan gem directly into the drawn bow. */
export function takeCaveFind(
  game: GameplayState,
  position: GridPoint,
  id: string,
) {
  const bow = game.weaponArsenal?.weapons.find(
    (w) => w.equippedSlot === 0 && w.baseId === TUTORIAL_RANGED_WEAPON_ID,
  );
  if (
    game.gemPickups?.some((g) => g.id === id && g.gemId === TUTORIAL_GEM_ID)
  ) {
    if (!bow) return null;
    return takeGear(game, position, id, {
      kind: "install",
      socket: 0,
      weaponId: bow.instanceId,
    });
  }
  return takeGear(game, position, id, { kind: "equip", slot: 0 });
}

/** Minimal icon-driven cave guidance cue (never a sentence plaque). */
export type CaveCueKind =
  "attack" | "dodge" | "interact" | "level" | "none" | "wasd";

/** Find the current point of interest and minimal diegetic cue kind. */
export function caveFocus(
  t: TutorialState,
  g: GameplayState,
  player: GridPoint,
): { cue: CaveCueKind; delay: number; hint: string; point: GridPoint } {
  const enemy = g.enemies
    .slice()
    .sort(
      (a, b) =>
        Math.hypot(a.position.x - player.x, a.position.y - player.y) -
        Math.hypot(b.position.x - player.x, b.position.y - player.y),
    )[0];
  const target = enemy?.position ?? player;
  switch (t.stage) {
    case "move": {
      const allMoved =
        t.movedDirs.w && t.movedDirs.a && t.movedDirs.s && t.movedDirs.d;
      return {
        cue: "wasd",
        delay: 0.4,
        hint: "W A S D",
        point: allMoved
          ? { x: -25.2, y: 0 }
          : (TUTORIAL_MOVE_RUNES.find((r) => !t.movedDirs[r.dir])?.point ?? {
              x: -25.2,
              y: 0,
            }),
      };
    }
    case "dodge":
      return {
        cue: "dodge",
        delay: 0,
        hint: "Space  ·  Dodge →",
        point: { x: TUTORIAL_DODGE_WAVE_X, y: 0 },
      };
    case "melee":
      if (!t.spawnedMeleeEnemies)
        return {
          cue: "interact",
          delay: 0,
          hint: "G  ·  Katana",
          point: g.weaponPickups?.find(
            (w) => w.baseId === TUTORIAL_MELEE_WEAPON_ID,
          )?.point ?? { x: -6.8, y: 0 },
        };
      return { cue: "attack", delay: 0.5, hint: "Left click", point: target };
    case "ranged":
      if (!t.pickedRangedWeapon)
        return {
          cue: "interact",
          delay: 0,
          hint: "G  ·  Equip bow",
          point: g.weaponPickups?.find(
            (w) => w.baseId === TUTORIAL_RANGED_WEAPON_ID,
          )?.point ?? { x: 5.8, y: 0 },
        };
      return { cue: "attack", delay: 1, hint: "Left click", point: target };
    case "gem":
      if (!t.pickedRangedWeapon)
        return {
          cue: "interact",
          delay: 0,
          hint: "G  ·  Equip bow",
          point: { x: 18, y: 0 },
        };
      if (!t.socketedGem)
        return {
          cue: "interact",
          delay: 0,
          hint: "G",
          point: g.gemPickups?.find((gem) => gem.gemId === TUTORIAL_GEM_ID)
            ?.point ?? { x: 19, y: 0 },
        };
      return { cue: "attack", delay: 2, hint: "Left click", point: target };
    case "level":
      return {
        cue: "level",
        delay: 0,
        hint: "C  ·  Stats",
        point: player,
      };
    case "evolve":
      return {
        cue: t.triggeredEvolutionPreview ? "interact" : "none",
        delay: 0,
        hint: "",
        point: { x: TUTORIAL_EVOLVE_SHRINE_X, y: 0 },
      };
    case "exit":
      return {
        cue: "none",
        delay: 0,
        hint: "",
        point: TUTORIAL_EXIT_PORTAL_POS,
      };
  }
}

/**
 * Advances the tutorial state machine safely every frame (pure function).
 * Guarantees a safe 1-HP floor inside the tutorial so new players can experiment freely.
 * @param current - Current tutorial state
 * @param gameplay - Current gameplay state
 * @param wanderer - Current wanderer state
 * @param dt - Frame delta in seconds
 * @returns Updated tutorial state, gameplay state, wanderer state, and optional milestone event
 */
export function stepTutorialProgress(
  current: TutorialState,
  gameplay: GameplayState,
  wanderer: WandererState,
  dt: number,
): {
  completedNow: boolean;
  gameplay: GameplayState;
  stageChanged: boolean;
  tutorial: TutorialState;
  wanderer: WandererState;
} {
  // Safety floor: players can never die during the tutorial
  const safeWanderer: WandererState =
    wanderer.health < Math.max(12, wanderer.maxHealth * 0.25)
      ? {
          ...wanderer,
          health: Math.max(12, Math.round(wanderer.maxHealth * 0.45)),
        }
      : wanderer;

  if (current.introOpen) {
    return {
      completedNow: false,
      gameplay,
      stageChanged: false,
      tutorial: current,
      wanderer: safeWanderer,
    };
  }

  let nextTutorial: TutorialState = {
    ...current,
    stageElapsedSeconds: current.stageElapsedSeconds + dt,
  };
  // Clear incidental tower rewards and swapped gear, not the active lesson's find.
  let nextGameplay = gameplay;
  const keepStatPoints = current.stage === "level";
  if (
    gameplay.lootPickups?.length ||
    gameplay.gemPickups?.some((g) => g.id !== "tut-gem-cone-triple") ||
    gameplay.weaponPickups?.some((w) => !w.id.startsWith("tut-wpn-")) ||
    (!keepStatPoints && gameplay.unspentStatPoints) ||
    gameplay.toast
  ) {
    nextGameplay = {
      ...gameplay,
      gemPickups: gameplay.gemPickups?.filter(
        (g) => g.id === "tut-gem-cone-triple",
      ),
      lootPickups: [],
      toast: null,
      unspentStatPoints: keepStatPoints ? gameplay.unspentStatPoints : 0,
      weaponPickups: gameplay.weaponPickups?.filter((w) =>
        w.id.startsWith("tut-wpn-"),
      ),
    };
  }
  const equipped = gameplay.weaponArsenal?.weapons.find(
    (w) => w.equippedSlot === 0,
  );
  const pickedMeleeWeapon = equipped?.baseId === TUTORIAL_MELEE_WEAPON_ID;
  const pickedRangedWeapon = equipped?.baseId === TUTORIAL_RANGED_WEAPON_ID;
  const socketedGem =
    pickedRangedWeapon &&
    Boolean(equipped?.sockets.some((g) => g?.gemId === TUTORIAL_GEM_ID));
  // Practice gear is renewable, even after dropping or dismantling the only sword or bow.
  if (
    current.stage === "melee" &&
    !pickedMeleeWeapon &&
    !nextGameplay.weaponPickups?.some(
      (w) => w.baseId === TUTORIAL_MELEE_WEAPON_ID,
    )
  ) {
    nextGameplay = {
      ...nextGameplay,
      weaponPickups: [
        ...(nextGameplay.weaponPickups ?? []),
        {
          baseId: TUTORIAL_MELEE_WEAPON_ID,
          id: "tut-wpn-katana",
          point: { x: -6.8, y: 0 },
        },
      ],
    };
  }
  if (
    (current.stage === "ranged" || current.stage === "gem") &&
    !pickedRangedWeapon &&
    !nextGameplay.weaponPickups?.some(
      (w) => w.baseId === TUTORIAL_RANGED_WEAPON_ID,
    )
  ) {
    nextGameplay = {
      ...nextGameplay,
      weaponPickups: [
        ...(nextGameplay.weaponPickups ?? []),
        {
          baseId: TUTORIAL_RANGED_WEAPON_ID,
          id: "tut-wpn-bow",
          point: { x: current.stage === "gem" ? 18 : 5.8, y: 0 },
        },
      ],
    };
  }
  if (
    current.stage === "gem" &&
    !socketedGem &&
    !nextGameplay.gemPickups?.some((g) => g.gemId === TUTORIAL_GEM_ID)
  )
    nextGameplay = {
      ...nextGameplay,
      gemPickups: [
        {
          gemId: TUTORIAL_GEM_ID,
          id: "tut-gem-cone-triple",
          point: { x: 19, y: 0 },
        },
      ],
    };

  // Spawn chamber enemies on demand after equipping the lesson's weapon/gem
  if (
    nextTutorial.stage === "melee" &&
    pickedMeleeWeapon &&
    !nextTutorial.spawnedMeleeEnemies
  ) {
    nextGameplay = addTutorialEnemy(nextGameplay, {
      id: TUTORIAL_ENEMY_IDS.meleePuffA,
      kind: "slime",
      maxHealth: 22,
      name: "Ink Puff",
      point: { x: -2.4, y: 1.5 },
      visualKey: "moss-slime",
    });
    nextGameplay = addTutorialEnemy(nextGameplay, {
      id: TUTORIAL_ENEMY_IDS.meleePuffB,
      kind: "slime",
      maxHealth: 22,
      name: "Ink Puff",
      point: { x: -1.2, y: -1.6 },
      visualKey: "moss-slime",
    });
    nextTutorial = { ...nextTutorial, spawnedMeleeEnemies: true };
  }
  if (
    nextTutorial.stage === "ranged" &&
    pickedRangedWeapon &&
    !nextTutorial.spawnedRangedEnemies
  ) {
    nextGameplay = addTutorialEnemy(nextGameplay, {
      id: TUTORIAL_ENEMY_IDS.rangedSporeA,
      kind: "sprite",
      maxHealth: 20,
      name: "Hover Spore",
      point: { x: 12.6, y: 1.9 },
      visualKey: "frost-slime",
    });
    nextGameplay = addTutorialEnemy(nextGameplay, {
      id: TUTORIAL_ENEMY_IDS.rangedSporeB,
      kind: "sprite",
      maxHealth: 20,
      name: "Hover Spore",
      point: { x: 13.0, y: -1.9 },
      visualKey: "frost-slime",
    });
    nextTutorial = { ...nextTutorial, spawnedRangedEnemies: true };
  }
  if (
    nextTutorial.stage === "gem" &&
    socketedGem &&
    !nextTutorial.spawnedGemEnemy
  ) {
    nextGameplay = addTutorialEnemy(nextGameplay, {
      footprintRadius: 0.72,
      id: TUTORIAL_ENEMY_IDS.gemBrute,
      isAlpha: true,
      kind: "slime",
      maxHealth: 62,
      name: "Ink Brute",
      point: { x: 24.4, y: 0 },
      visualKey: "ember-slime",
    });
    // Frame the brute with two fragile targets in the new bow's fan.
    for (const side of [-1, 1])
      nextGameplay = addTutorialEnemy(nextGameplay, {
        footprintRadius: 0.32,
        id: side === 1 ? "tut-cinder-north" : "tut-cinder-south",
        kind: "slime",
        maxHealth: 6,
        name: "Cinder",
        point: { x: 24, y: side * 1.35 },
        visualKey: "ember-slime",
      });
    nextTutorial = { ...nextTutorial, spawnedGemEnemy: true };
  }

  nextGameplay = clampTutorialEnemiesToChambers(nextGameplay);

  const livingIds = new Set(nextGameplay.enemies.map((e) => e.id));
  const meleeDefeated = nextTutorial.spawnedMeleeEnemies
    ? (livingIds.has(TUTORIAL_ENEMY_IDS.meleePuffA) ? 0 : 1) +
      (livingIds.has(TUTORIAL_ENEMY_IDS.meleePuffB) ? 0 : 1)
    : 0;
  const rangedDefeated = nextTutorial.spawnedRangedEnemies
    ? (livingIds.has(TUTORIAL_ENEMY_IDS.rangedSporeA) ? 0 : 1) +
      (livingIds.has(TUTORIAL_ENEMY_IDS.rangedSporeB) ? 0 : 1)
    : 0;
  const gemBruteDefeated =
    nextTutorial.spawnedGemEnemy && !livingIds.has(TUTORIAL_ENEMY_IDS.gemBrute);
  const dodgedInChamber =
    current.dodgedInChamber ||
    (current.stage === "dodge" &&
      safeWanderer.position.x >= TUTORIAL_DODGE_WAVE_X &&
      safeWanderer.dodgeRemainingSeconds > 0);

  const prevPos = current.lastPosition;
  const moveDx = prevPos ? safeWanderer.position.x - prevPos.x : 0;
  const moveDy = prevPos ? safeWanderer.position.y - prevPos.y : 0;
  const movedDirs =
    current.stage === "move"
      ? {
          a:
            current.movedDirs.a ||
            moveDx < -0.02 ||
            safeWanderer.velocity.x < -0.25,
          d:
            current.movedDirs.d ||
            moveDx > 0.02 ||
            safeWanderer.velocity.x > 0.25,
          s:
            current.movedDirs.s ||
            moveDy < -0.02 ||
            safeWanderer.velocity.y < -0.25,
          w:
            current.movedDirs.w ||
            moveDy > 0.02 ||
            safeWanderer.velocity.y > 0.25,
        }
      : current.movedDirs;
  const allDirsMoved = movedDirs.w && movedDirs.a && movedDirs.s && movedDirs.d;

  nextTutorial = {
    ...nextTutorial,
    dodgedInChamber,
    gemBruteDefeated,
    lastPosition: { ...safeWanderer.position },
    meleeDefeated,
    movedDirs,
    pickedRangedWeapon,

    rangedDefeated,
    socketedGem,
  };

  let stageChanged = false;
  let completedNow = false;
  /** Open the passage and restart the local hint delay. */
  const advanceTo = (nextStage: TutorialStage) => {
    if (nextTutorial.stage === nextStage) return;
    nextTutorial = {
      ...nextTutorial,
      stage: nextStage,
      stageElapsedSeconds: 0,
    };
    nextGameplay = { ...nextGameplay, gemPickups: [], weaponPickups: [] };
    if (nextStage === "melee")
      nextGameplay.weaponPickups = [
        {
          baseId: TUTORIAL_MELEE_WEAPON_ID,
          id: "tut-wpn-katana",
          point: { x: -6.8, y: 0 },
        },
      ];
    stageChanged = true;
  };

  switch (nextTutorial.stage) {
    case "move":
      if (allDirsMoved && safeWanderer.position.x >= -25.2) {
        advanceTo("dodge");
      }
      break;
    case "dodge":
      if (dodgedInChamber) {
        advanceTo("melee");
      }
      break;
    case "melee":
      if (meleeDefeated >= 2) {
        advanceTo("ranged");
      }
      break;
    case "ranged":
      if (rangedDefeated >= 2) {
        advanceTo("gem");
      }
      break;
    case "gem":
      if (socketedGem && gemBruteDefeated && !nextGameplay.enemies.length) {
        nextGameplay = {
          ...nextGameplay,
          level: Math.max(2, nextGameplay.level),
          unspentStatPoints: Math.max(2, nextGameplay.unspentStatPoints),
        };
        advanceTo("level");
      }
      break;
    case "level": {
      const alloc = nextGameplay.allocatedStats;
      const spentPoints =
        alloc.attack + alloc.defense + alloc.health + alloc.mana + alloc.speed;
      if (spentPoints > 0) {
        advanceTo("evolve");
      }
      break;
    }
    case "evolve":
      if (
        !nextTutorial.triggeredEvolutionPreview &&
        Math.hypot(
          safeWanderer.position.x - TUTORIAL_EVOLVE_SHRINE_X,
          safeWanderer.position.y,
        ) < 1.55
      ) {
        nextTutorial = {
          ...nextTutorial,
          triggeredEvolutionPreview: true,
        };
        nextGameplay = advanceToNextEvolutionMilestone(
          nextGameplay,
          { x: TUTORIAL_EVOLVE_SHRINE_X, y: 0 },
          (p) => clampTutorialPosition(p, nextTutorial),
        ).gameplay;
      }
      if (
        nextTutorial.triggeredEvolutionPreview &&
        (nextGameplay.evolutionTier ?? 0) >= 1
      ) {
        nextGameplay = {
          ...nextGameplay,
          npcs: [createTutorialExitPortalNpc()],
        };
        advanceTo("exit");
      }
      break;
    case "exit": {
      const dist = Math.hypot(
        safeWanderer.position.x - TUTORIAL_EXIT_PORTAL_POS.x,
        safeWanderer.position.y - TUTORIAL_EXIT_PORTAL_POS.y,
      );
      if (dist <= 1.85) {
        completedNow = true;
      }
      break;
    }
  }

  return {
    completedNow,
    gameplay: nextGameplay,
    stageChanged,
    tutorial: nextTutorial,
    wanderer: safeWanderer,
  };
}
