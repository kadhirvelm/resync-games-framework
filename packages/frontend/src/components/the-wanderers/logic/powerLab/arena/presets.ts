import { ENEMY_ARCHETYPES } from "../../../data/regionContent";
import {
  COMPANION_MODIFIER_PRESETS,
  type CompanionModifier,
} from "../../companions";
import {
  getCoopEnemyHealthMultiplier,
  getCoopPlayerColor,
} from "../../coopMultiplayer";
import {
  activateAura,
  addAuraModifiers,
  addCompanionModifiers,
  applyCompanionBuff,
  createInitialGameplayState,
  type EnemyInstance,
  type GameplayState,
  setEquippedAbilityAtSlot,
  summonCompanion,
} from "../../gameplayLoop";
import { buildStatusPayload } from "../../sandboxBuilder";
import { createSpatialEntity } from "../../spatialFields";
import {
  applyExtendedStatus,
  type ExtendedStatusId,
} from "../../statusReactions";
import {
  clampToBounds,
  createInitialWandererState,
  DEFAULT_GRID_BOUNDS,
  type GridBounds,
  type GridPoint,
  type WandererState,
} from "../../wandererSimulation";
import { createInitialPowerLabRuntime } from "../dispatcher";
import {
  createConductThreeTargetScenario,
  DEFAULT_ARENA_SCENARIO_CONFIG,
} from "../fixtures";
import type { PowerLabRuntimeState, WorldCollisionAdapter } from "../types";
import type {
  ArenaAllyLoadout,
  ArenaPresetId,
  ArenaScenarioOptions,
  BuiltArenaPreset,
  SimulatedCoopAllyDescriptor,
} from "./types";

/** Tight walls used by the `confined-arena` preset. */
export const CONFINED_ARENA_BOUNDS: GridBounds = {
  maxX: 5.5,
  maxY: 4,
  minX: -5.5,
  minY: -4,
};

/** Infinite-HP dummy baseline pool (restored each tick in driver). */
export const INFINITE_DUMMY_HP = 1_000_000;

/** Canonical metadata catalog for all 13 Arena presets. */
export const ARENA_PRESET_CATALOG: ReadonlyArray<{
  description: string;
  id: ArenaPresetId;
  label: string;
}> = [
  {
    description: "One stationary dummy at configured distance.",
    id: "single-dummy",
    label: "Single Dummy",
  },
  {
    description: "Unkillable dummy that logs cumulative damage every tick.",
    id: "infinite-dummy",
    label: "Infinite Dummy",
  },
  {
    description:
      "Enemies arranged along +X for piercing and line-attack tests.",
    id: "line",
    label: "Line",
  },
  {
    description: "Tight group for AoE, reaction chains, and splash tests.",
    id: "cluster",
    label: "Cluster",
  },
  {
    description: "Ring of enemies surrounding the player at configured radius.",
    id: "surround",
    label: "Surround",
  },
  {
    description:
      "Unlocked moving targets for homing, leading, and sweep checks.",
    id: "moving-targets",
    label: "Moving Targets",
  },
  {
    description:
      "Ranged Bramble Sprites lined up to test evasion and barriers.",
    id: "firing-squad",
    label: "Firing Squad",
  },
  {
    description: "Single Meadow Golem boss for telegraph, CC, and TTK checks.",
    id: "boss",
    label: "Boss",
  },
  {
    description:
      "Tight walled arena for wall-bounce, collision, and knockback.",
    id: "confined-arena",
    label: "Confined Arena",
  },
  {
    description:
      "Pre-seeded fire, frost, and lightning combo fields with targets.",
    id: "elemental-arena",
    label: "Elemental Arena",
  },
  {
    description: "Targets plus pre-summoned companion pack loadout.",
    id: "companion-pack",
    label: "Companion Pack",
  },
  {
    description:
      "Local-only simulated 1-4 player co-op scaling & allies (zero network writes).",
    id: "simulated-coop",
    label: "Simulated Co-op",
  },
  {
    description:
      "Canonical Wet/Shock Conduct 3-target setup plus 1 dry control dummy.",
    id: "conduct-triad",
    label: "Conduct Triad",
  },
  {
    description:
      "Slimes rushing the front line while Bramble Sprites shoot from behind.",
    id: "ambush",
    label: "Mixed Ambush",
  },
  {
    description:
      "Meadow Golem boss flanked by three Slimes for cleave and add-clear tests.",
    id: "boss-with-adds",
    label: "Boss + Adds",
  },
  {
    description:
      "Pack of wounded enemies at 25% HP for execute, on-kill, and reset checks.",
    id: "low-hp-executes",
    label: "Wounded Pack",
  },
  {
    description: "Two packs closing in from left and right simultaneously.",
    id: "flank-pincer",
    label: "Pincer Flank",
  },
  {
    description:
      "Single Bramble Sprite parked near max range for reach and homing checks.",
    id: "long-range-sniper",
    label: "Far Target",
  },
  {
    description:
      "Three tough 2.5× HP elites for sustained DPS, DoT, and status stacking.",
    id: "elite-pack",
    label: "Elite Pack",
  },
];

/**
 * Builds a pure bounded `WorldCollisionAdapter` for a given `GridBounds`.
 * @param bounds - Walkable world bounds
 * @returns Collision and surface adapter
 */
export function createArenaWorldAdapter(
  bounds: GridBounds = DEFAULT_GRID_BOUNDS,
): WorldCollisionAdapter {
  return {
    bounds: { ...bounds },
    getSurface: () => "stone",
    isWalkable: (p) =>
      p.x >= bounds.minX &&
      p.x <= bounds.maxX &&
      p.y >= bounds.minY &&
      p.y <= bounds.maxY,
    resolveCollision: (p) => clampToBounds(p, bounds),
  };
}

/**
 * Creates a single deterministic Arena enemy instance.
 * @param id - Stable enemy ID
 * @param kind - Enemy archetype kind
 * @param position - Spawn world coordinates
 * @param options - Optional HP, facing, and stun overrides
 * @returns Initialized `EnemyInstance`
 */
export function createArenaEnemy(
  id: string,
  kind: EnemyInstance["kind"],
  position: GridPoint,
  options?: {
    facing?: -1 | 1;
    freezeMovement?: boolean;
    hp?: number;
    partySize?: number;
  },
): EnemyInstance {
  const arch = ENEMY_ARCHETYPES[kind];
  const partyMult = getCoopEnemyHealthMultiplier(options?.partySize ?? 1);
  const maxHealth = Math.max(
    1,
    Math.round((options?.hp ?? arch.maxHealth) * partyMult),
  );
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
    facing: options?.facing ?? -1,
    health: maxHealth,
    hitFlashSeconds: 0,
    hitRecoilDir: { x: 0, y: 0 },
    homePoint: { ...position },
    id,
    isAlpha: false,
    isBoss: arch.isBoss,
    kind,
    marks: [],
    maxHealth,
    name: arch.name,
    patrolPhase: 0,
    poisonDamagePerSecond: 0,
    poisonRemainingSeconds: 0,
    poisonStacks: 0,
    poisonTickAccumulator: 0,
    position: { ...position },
    ring: arch.ring,
    stunRemainingSeconds: options?.freezeMovement ? 99 : 0,
    telegraphRemainingSeconds: 0,
    telegraphTarget: null,
    velocity: { x: 0, y: 0 },
  };
}

/**
 * Checks whether a status ID is blocked for a specific target by `statusImmunities`.
 * @param options - Arena options containing `statusImmunities`
 * @param enemyId - Target enemy ID
 * @param statusId - Status to check
 * @returns True if target is immune to this status
 */
export function isTargetImmuneToStatus(
  options: Pick<ArenaScenarioOptions, "statusImmunities">,
  enemyId: string,
  statusId: ExtendedStatusId,
): boolean {
  const specific = options.statusImmunities?.[enemyId] ?? [];
  const wildcard = options.statusImmunities?.["*"] ?? [];
  return specific.includes(statusId) || wildcard.includes(statusId);
}

/**
 * Resolves numeric damage resistance in `[-1, 1]` for a target (`1` = immune, `0` = normal, `< 0` = weak).
 * @param options - Arena options containing `targetResistances`
 * @param enemyId - Target enemy ID
 * @returns Clamped resistance scalar
 */
export function getTargetDamageResistance(
  options: Pick<ArenaScenarioOptions, "targetResistances">,
  enemyId: string,
): number {
  const raw =
    options.targetResistances?.[enemyId] ??
    options.targetResistances?.["*"] ??
    0;
  if (!Number.isFinite(raw)) return 0;
  return Math.max(-1, Math.min(1, raw));
}

function applyPreAppliedStatuses(
  runtime: PowerLabRuntimeState,
  enemyIds: readonly string[],
  options: ArenaScenarioOptions,
): PowerLabRuntimeState {
  if (options.preAppliedStatuses.length === 0) return runtime;
  const nextEnemyRuntime = { ...runtime.enemyRuntime };
  for (const enemyId of enemyIds) {
    const existing = nextEnemyRuntime[enemyId] ?? {
      airborne: null,
      airborneCastId: null,
      airborneSourceActorId: null,
      extendedStatuses: [],
      facing: options.targetFacing ?? -1,
      pendingBounceBaseDamage: 0,
      pendingBounceDamageMultiplier: null,
      pendingBounceRadius: null,
    };
    let nextStatuses = [...existing.extendedStatuses];
    for (const statusId of options.preAppliedStatuses) {
      if (isTargetImmuneToStatus(options, enemyId, statusId)) continue;
      const stacks = options.initialStatusStacks?.[statusId] ?? 1;
      nextStatuses = applyExtendedStatus(nextStatuses, statusId, { stacks });
    }
    nextEnemyRuntime[enemyId] = {
      ...existing,
      extendedStatuses: nextStatuses,
    };
  }
  return { ...runtime, enemyRuntime: nextEnemyRuntime };
}

function applyGearLoadout(
  gameplay: GameplayState,
  options: ArenaScenarioOptions,
): GameplayState {
  let next = gameplay;
  const gear = options.gear;
  if (gear) {
    if (gear.meleeModifiers?.length) {
      next = {
        ...next,
        meleeModifiers: [...next.meleeModifiers, ...gear.meleeModifiers],
      };
    }
    if (gear.rangedModifiers?.length) {
      next = {
        ...next,
        rangedModifiers: [...next.rangedModifiers, ...gear.rangedModifiers],
      };
    }
    if (gear.passives?.length) {
      next = {
        ...next,
        passives: [...next.passives, ...gear.passives],
      };
    }
    if (gear.auraModifiers?.length) {
      next = addAuraModifiers(next, gear.auraModifiers);
    }
    if (gear.auraIds?.length) {
      for (const auraId of gear.auraIds) {
        next = activateAura(next, auraId);
      }
    }
    if (gear.abilities?.length) {
      gear.abilities.slice(0, 3).forEach((ability, index) => {
        next = setEquippedAbilityAtSlot(next, index as 0 | 1 | 2, ability);
      });
    }
    if (gear.itemEffects?.length) {
      for (const eff of gear.itemEffects) {
        if (eff.meleeModifiers?.length) {
          next = {
            ...next,
            meleeModifiers: [...next.meleeModifiers, ...eff.meleeModifiers],
          };
        }
        if (eff.rangedModifiers?.length) {
          next = {
            ...next,
            rangedModifiers: [...next.rangedModifiers, ...eff.rangedModifiers],
          };
        }
        if (eff.passives?.length) {
          next = {
            ...next,
            passives: [...next.passives, ...eff.passives],
          };
        }
        if (eff.auraModifiers?.length) {
          next = addAuraModifiers(next, eff.auraModifiers);
        }
        if (eff.auraIds?.length) {
          for (const auraId of eff.auraIds) {
            next = activateAura(next, auraId);
          }
        }
      }
    }
  }
  return next;
}

function applyAllyLoadouts(
  gameplay: GameplayState,
  allies: readonly ArenaAllyLoadout[],
): GameplayState {
  let next = gameplay;
  for (const ally of allies) {
    const mods: CompanionModifier[] = [...(ally.modifiers ?? [])];
    for (const modKey of ally.modKeys ?? []) {
      const preset = COMPANION_MODIFIER_PRESETS[modKey];
      if (preset) mods.push(preset);
    }
    for (const status of ally.statuses ?? []) {
      mods.push({ effect: buildStatusPayload(status), kind: "status" });
    }
    if (next.companions.length >= next.maxCompanions) {
      mods.push({ bonusSlots: 1, kind: "capacity" });
    }
    const offset = ally.positionOffset ?? { x: -1.1, y: 0.9 };
    next = summonCompanion(
      addCompanionModifiers(next, mods),
      ally.archetypeId,
      offset,
    );
    if (ally.buffKind) {
      next = applyCompanionBuff(next, {
        durationSeconds: 8,
        kind: ally.buffKind,
        magnitude: 0.45,
      });
    }
  }
  return next;
}

function buildSimulatedCoopAllies(
  partySize: 1 | 2 | 3 | 4,
): SimulatedCoopAllyDescriptor[] {
  const allies: SimulatedCoopAllyDescriptor[] = [];
  for (let seat = 1; seat < partySize; seat += 1) {
    const angle =
      ((seat - 1) / Math.max(1, partySize - 1)) * Math.PI - Math.PI / 2;
    allies.push({
      color: getCoopPlayerColor(seat),
      id: `sim-ally-${seat + 1}`,
      isSimulated: true,
      label: `Simulated Ally ${seat + 1} (local, no network)`,
      position: {
        x: Number((-1.6 + Math.cos(angle) * 0.4).toFixed(2)),
        y: Number((Math.sin(angle) * 1.4).toFixed(2)),
      },
      seatIndex: seat,
    });
  }
  return allies;
}

/**
 * Creates canonical preset-appropriate `ArenaScenarioOptions` defaults.
 * Ensures `moving-targets` starts unfrozen, `infinite-dummy` starts unkillable,
 * `firing-squad` enables ranged sprite attacks, and `simulated-coop` defaults to 4 seats.
 * @param presetId - Target Arena preset
 * @param overrides - Optional option overrides
 * @returns Complete `ArenaScenarioOptions`
 */
export function createDefaultArenaOptions(
  presetId: ArenaPresetId = DEFAULT_ARENA_SCENARIO_CONFIG.presetId,
  overrides?: Partial<ArenaScenarioOptions>,
): ArenaScenarioOptions {
  const base: ArenaScenarioOptions = {
    ...DEFAULT_ARENA_SCENARIO_CONFIG,
    preAppliedStatuses: [...DEFAULT_ARENA_SCENARIO_CONFIG.preAppliedStatuses],
    presetId,
  };
  if (presetId === "moving-targets") {
    base.freezeEnemyMovement = false;
  } else if (presetId === "infinite-dummy") {
    base.infiniteTargetHp = true;
  } else if (presetId === "firing-squad") {
    base.disableEnemyAttacks = false;
    base.allowFiringSquadAttacks = true;
  } else if (presetId === "boss") {
    base.enemyArchetype = "meadow-boss";
    base.targetCount = 1;
  } else if (presetId === "long-range-sniper") {
    base.enemyArchetype = "sprite";
    base.targetCount = 1;
    base.distanceUnits = 7.5;
  } else if (presetId === "boss-with-adds") {
    base.enemyArchetype = "slime";
    base.targetCount = 4;
  } else if (presetId === "ambush") {
    base.disableEnemyAttacks = false;
    base.allowFiringSquadAttacks = true;
  } else if (presetId === "simulated-coop") {
    base.simulatedPartySize = 4;
  }
  return { ...base, ...overrides };
}

/**
 * Builds an isolated, deterministic Arena preset with zero network writes,
 * zero real progression, zero persistent loot, and zero audio side effects.
 * @param options - Full Arena scenario options
 * @returns Initialized `BuiltArenaPreset` ready for `ArenaScenarioDriver`
 */
export function buildArenaPreset(
  options: ArenaScenarioOptions,
): BuiltArenaPreset {
  const dist = Math.max(0.8, options.distanceUnits);
  const spacing = Math.max(0.6, options.targetSpacingUnits);
  const count = Math.max(1, Math.min(24, Math.floor(options.targetCount)));
  const presetMeta =
    ARENA_PRESET_CATALOG.find((p) => p.id === options.presetId) ??
    ARENA_PRESET_CATALOG[0];

  const isConfined = options.presetId === "confined-arena";
  const bounds = isConfined ? CONFINED_ARENA_BOUNDS : DEFAULT_GRID_BOUNDS;
  const partySize =
    options.presetId === "simulated-coop" ? options.simulatedPartySize : 1;

  // Base clean state
  let wanderer: WandererState = {
    ...createInitialWandererState(),
    facing: options.playerFacing ?? 1,
    mana: 100,
    maxMana: 100,
    mode: "paused",
    position: { x: 0, y: 0 },
  };
  let runtime: PowerLabRuntimeState = createInitialPowerLabRuntime();
  let gameplay: GameplayState = {
    ...createInitialGameplayState(),
    boostPickups: [],
    enemies: [],
    foragePickups: [],
    itemPickups: [],
    powerLab: runtime,
  };
  let simulatedAllies: SimulatedCoopAllyDescriptor[] = [];

  const freezeForPreset =
    options.presetId === "moving-targets" ? false : options.freezeEnemyMovement;
  const targetHp = options.infiniteTargetHp
    ? INFINITE_DUMMY_HP
    : options.targetHpOverride;

  switch (options.presetId) {
    case "conduct-triad": {
      const scenario = createConductThreeTargetScenario();
      wanderer = { ...scenario.wanderer, facing: options.playerFacing ?? 1 };
      runtime = scenario.runtime;
      gameplay = { ...scenario.gameplay };
      if (!options.includeDryControlTarget) {
        gameplay.enemies = gameplay.enemies.filter(
          (e) => e.id !== "target-dry-control",
        );
      }
      if (targetHp !== undefined) {
        gameplay.enemies = gameplay.enemies.map((e) => ({
          ...e,
          health: targetHp,
          maxHealth: targetHp,
        }));
      }
      break;
    }
    case "single-dummy": {
      gameplay.enemies = [
        createArenaEnemy(
          "dummy-1",
          options.enemyArchetype,
          { x: dist, y: 0 },
          {
            facing: options.targetFacing,
            freezeMovement: freezeForPreset,
            hp: targetHp ?? 160,
          },
        ),
      ];
      break;
    }
    case "infinite-dummy": {
      gameplay.enemies = [
        createArenaEnemy(
          "infinite-dummy-1",
          options.enemyArchetype,
          { x: dist, y: 0 },
          {
            facing: options.targetFacing,
            freezeMovement: freezeForPreset,
            hp: INFINITE_DUMMY_HP,
          },
        ),
      ];
      break;
    }
    case "line": {
      gameplay.enemies = Array.from({ length: count }, (_, i) =>
        createArenaEnemy(
          `line-${i + 1}`,
          options.enemyArchetype,
          { x: dist + i * spacing, y: 0 },
          {
            facing: options.targetFacing,
            freezeMovement: freezeForPreset,
            hp: targetHp,
          },
        ),
      );
      break;
    }
    case "cluster": {
      const cols = Math.max(1, Math.ceil(Math.sqrt(count)));
      const rows = Math.ceil(count / cols);
      gameplay.enemies = Array.from({ length: count }, (_, i) => {
        const col = i % cols;
        const row = Math.floor(i / cols);
        return createArenaEnemy(
          `cluster-${i + 1}`,
          options.enemyArchetype,
          {
            x: dist + (col - (cols - 1) / 2) * spacing,
            y: (row - (rows - 1) / 2) * spacing,
          },
          {
            facing: options.targetFacing,
            freezeMovement: freezeForPreset,
            hp: targetHp,
          },
        );
      });
      break;
    }
    case "surround": {
      gameplay.enemies = Array.from({ length: count }, (_, i) => {
        const angle = (i / count) * Math.PI * 2;
        const x = Math.cos(angle) * dist;
        const y = Math.sin(angle) * dist;
        return createArenaEnemy(
          `surround-${i + 1}`,
          options.enemyArchetype,
          { x, y },
          {
            facing: x >= 0 ? -1 : 1,
            freezeMovement: freezeForPreset,
            hp: targetHp,
          },
        );
      });
      break;
    }
    case "moving-targets": {
      gameplay.enemies = Array.from({ length: count }, (_, i) => {
        const y = (i - (count - 1) / 2) * spacing;
        const e = createArenaEnemy(
          `moving-${i + 1}`,
          options.enemyArchetype,
          { x: dist, y },
          {
            facing: options.targetFacing,
            freezeMovement: false,
            hp: targetHp,
          },
        );
        return {
          ...e,
          patrolPhase: i * 1.1,
          velocity: { x: 0, y: i % 2 === 0 ? 1.4 : -1.4 },
        };
      });
      break;
    }
    case "firing-squad": {
      gameplay.enemies = Array.from({ length: count }, (_, i) => {
        const y = (i - (count - 1) / 2) * spacing;
        const e = createArenaEnemy(
          `shooter-${i + 1}`,
          "sprite",
          { x: Math.max(dist, 4.2), y },
          {
            facing: -1,
            freezeMovement: true,
            hp: targetHp,
          },
        );
        return {
          ...e,
          attackCooldownSeconds: options.allowFiringSquadAttacks
            ? 0.35 + i * 0.25
            : 99,
          stunRemainingSeconds: options.allowFiringSquadAttacks ? 0 : 99,
        };
      });
      break;
    }
    case "boss": {
      gameplay.enemies = [
        createArenaEnemy(
          "arena-boss-1",
          "meadow-boss",
          { x: Math.max(dist, 3.2), y: 0 },
          {
            facing: -1,
            freezeMovement: freezeForPreset,
            hp: targetHp,
          },
        ),
      ];
      break;
    }
    case "confined-arena": {
      gameplay.enemies = Array.from({ length: count }, (_, i) => {
        const y = (i - (count - 1) / 2) * Math.min(spacing, 1.8);
        const clamped = clampToBounds({ x: Math.min(dist, 4.2), y }, bounds);
        return createArenaEnemy(
          `confined-${i + 1}`,
          options.enemyArchetype,
          clamped,
          {
            facing: options.targetFacing,
            freezeMovement: freezeForPreset,
            hp: targetHp,
          },
        );
      });
      break;
    }
    case "elemental-arena": {
      gameplay.enemies = Array.from({ length: count }, (_, i) => {
        const y = (i - (count - 1) / 2) * spacing;
        return createArenaEnemy(
          `elemental-${i + 1}`,
          options.enemyArchetype,
          { x: dist, y },
          {
            facing: options.targetFacing,
            freezeMovement: freezeForPreset,
            hp: targetHp,
          },
        );
      });
      runtime = {
        ...runtime,
        spatialEntities: [
          createSpatialEntity(
            "elemental-field",
            "arena-field-fire",
            { x: dist - 1.5, y: 1.5 },
            {
              durationSeconds: 30,
              fieldElement: "fire",
              radius: 2.0,
              team: "player",
            },
          ),
          createSpatialEntity(
            "elemental-field",
            "arena-field-frost",
            { x: dist - 1.5, y: -1.5 },
            {
              durationSeconds: 30,
              fieldElement: "frost",
              radius: 2.0,
              team: "player",
            },
          ),
          createSpatialEntity(
            "elemental-field",
            "arena-field-lightning",
            { x: dist + 1.0, y: 0 },
            {
              durationSeconds: 30,
              fieldElement: "lightning",
              radius: 2.2,
              team: "player",
            },
          ),
        ],
      };
      break;
    }
    case "companion-pack": {
      gameplay.enemies = Array.from({ length: count }, (_, i) => {
        const y = (i - (count - 1) / 2) * spacing;
        return createArenaEnemy(
          `pack-target-${i + 1}`,
          options.enemyArchetype,
          { x: dist, y },
          {
            facing: options.targetFacing,
            freezeMovement: freezeForPreset,
            hp: targetHp,
          },
        );
      });
      const defaultPack: ArenaAllyLoadout[] = options.allies?.length
        ? [...options.allies]
        : [
            { archetypeId: "meadow-pup", positionOffset: { x: -1.2, y: 0.9 } },
            { archetypeId: "ember-wisp", positionOffset: { x: -1.2, y: -0.9 } },
          ];
      gameplay = applyAllyLoadouts(gameplay, defaultPack);
      break;
    }
    case "simulated-coop": {
      simulatedAllies = buildSimulatedCoopAllies(options.simulatedPartySize);
      gameplay.enemies = Array.from({ length: count }, (_, i) => {
        const y = (i - (count - 1) / 2) * spacing;
        return createArenaEnemy(
          `coop-target-${i + 1}`,
          options.enemyArchetype,
          { x: dist, y },
          {
            facing: options.targetFacing,
            freezeMovement: freezeForPreset,
            hp: targetHp,
            partySize,
          },
        );
      });
      break;
    }
    case "ambush": {
      const frontCount = Math.max(1, Math.ceil(count / 2));
      const backCount = Math.max(1, count - frontCount);
      const frontX = Math.max(1.8, dist - 0.8);
      const backX = Math.max(frontX + 2.4, dist + 2.2);
      const frontline = Array.from({ length: frontCount }, (_, i) =>
        createArenaEnemy(
          `ambush-front-${i + 1}`,
          "slime",
          { x: frontX, y: (i - (frontCount - 1) / 2) * spacing },
          {
            facing: -1,
            freezeMovement: freezeForPreset,
            hp: targetHp,
          },
        ),
      );
      const backline = Array.from({ length: backCount }, (_, i) => {
        const e = createArenaEnemy(
          `ambush-back-${i + 1}`,
          "sprite",
          { x: backX, y: (i - (backCount - 1) / 2) * Math.max(spacing, 1.8) },
          {
            facing: -1,
            freezeMovement: true,
            hp: targetHp,
          },
        );
        return {
          ...e,
          attackCooldownSeconds: options.allowFiringSquadAttacks
            ? 0.55 + i * 0.25
            : 99,
          stunRemainingSeconds: options.allowFiringSquadAttacks ? 0 : 99,
        };
      });
      gameplay.enemies = [...frontline, ...backline];
      break;
    }
    case "boss-with-adds": {
      const bossX = Math.max(dist, 3.6);
      const boss = createArenaEnemy(
        "boss-adds-boss",
        "meadow-boss",
        { x: bossX, y: 0 },
        {
          facing: -1,
          freezeMovement: freezeForPreset,
          hp: targetHp,
        },
      );
      const addOffsets: GridPoint[] = [
        { x: -1.4, y: -1.7 },
        { x: -1.4, y: 1.7 },
        { x: 1.5, y: 0 },
      ];
      const adds = addOffsets.map((offset, i) =>
        createArenaEnemy(
          `boss-adds-slime-${i + 1}`,
          "slime",
          { x: bossX + offset.x, y: offset.y },
          {
            facing: -1,
            freezeMovement: freezeForPreset,
            hp: targetHp,
          },
        ),
      );
      gameplay.enemies = [boss, ...adds];
      break;
    }
    case "low-hp-executes": {
      const packCount = Math.max(3, count);
      const cols = Math.max(1, Math.ceil(Math.sqrt(packCount)));
      const rows = Math.ceil(packCount / cols);
      gameplay.enemies = Array.from({ length: packCount }, (_, i) => {
        const col = i % cols;
        const row = Math.floor(i / cols);
        const e = createArenaEnemy(
          `wounded-${i + 1}`,
          options.enemyArchetype,
          {
            x: dist + (col - (cols - 1) / 2) * spacing,
            y: (row - (rows - 1) / 2) * spacing,
          },
          {
            facing: options.targetFacing,
            freezeMovement: freezeForPreset,
            hp: targetHp,
          },
        );
        return {
          ...e,
          health: Math.max(1, Math.round(e.maxHealth * 0.25)),
        };
      });
      break;
    }
    case "flank-pincer": {
      const sideCount = Math.max(2, count);
      const half = Math.ceil(sideCount / 2);
      const rightSide = Array.from({ length: half }, (_, i) =>
        createArenaEnemy(
          `pincer-right-${i + 1}`,
          options.enemyArchetype,
          { x: dist, y: (i - (half - 1) / 2) * spacing },
          {
            facing: -1,
            freezeMovement: freezeForPreset,
            hp: targetHp,
          },
        ),
      );
      const leftCount = Math.max(1, sideCount - half);
      const leftSide = Array.from({ length: leftCount }, (_, i) =>
        createArenaEnemy(
          `pincer-left-${i + 1}`,
          options.enemyArchetype,
          { x: -dist, y: (i - (leftCount - 1) / 2) * spacing },
          {
            facing: 1,
            freezeMovement: freezeForPreset,
            hp: targetHp,
          },
        ),
      );
      gameplay.enemies = [...rightSide, ...leftSide];
      break;
    }
    case "long-range-sniper": {
      gameplay.enemies = [
        createArenaEnemy(
          "sniper-target-1",
          "sprite",
          { x: Math.max(dist, 7.5), y: 0 },
          {
            facing: -1,
            freezeMovement: freezeForPreset,
            hp: targetHp,
          },
        ),
      ];
      break;
    }
    case "elite-pack": {
      const eliteHp =
        targetHp ??
        Math.round(ENEMY_ARCHETYPES[options.enemyArchetype].maxHealth * 2.5);
      const eliteCount = 3;
      gameplay.enemies = Array.from({ length: eliteCount }, (_, i) =>
        createArenaEnemy(
          `elite-${i + 1}`,
          options.enemyArchetype,
          { x: dist, y: (i - (eliteCount - 1) / 2) * Math.max(spacing, 1.8) },
          {
            facing: options.targetFacing,
            freezeMovement: freezeForPreset,
            hp: eliteHp,
          },
        ),
      );
      break;
    }
  }

  // Apply configured optional gear & allies on any preset (unless companion-pack already applied its list)
  gameplay = applyGearLoadout(gameplay, options);
  if (options.presetId !== "companion-pack" && options.allies?.length) {
    gameplay = applyAllyLoadouts(gameplay, options.allies);
  }

  // Pre-applied statuses & optional dry control target (conduct-triad already handled its control dummy)
  if (
    options.presetId !== "conduct-triad" &&
    options.includeDryControlTarget &&
    options.preAppliedStatuses.length > 0
  ) {
    gameplay.enemies.push(
      createArenaEnemy(
        "target-dry-control",
        options.enemyArchetype,
        { x: dist - 1.1, y: -2.6 },
        {
          facing: options.targetFacing,
          freezeMovement: true,
          hp: targetHp ?? 160,
          partySize,
        },
      ),
    );
  }

  const statusEligibleIds = gameplay.enemies
    .map((e) => e.id)
    .filter((id) => id !== "target-dry-control");
  runtime = applyPreAppliedStatuses(runtime, statusEligibleIds, options);
  gameplay = { ...gameplay, powerLab: runtime };

  return {
    bounds,
    description: presetMeta?.description ?? "",
    gameplay,
    label: presetMeta?.label ?? options.presetId,
    networkWrites: 0,
    presetId: options.presetId,
    runtime,
    simulatedAllies,
    wanderer,
  };
}
