import {
  createDefaultPowerRegistry,
  type PowerNodeRegistry,
} from "../registry";
import { stepDeterministicCombat } from "../simulationAdapter";
import type {
  ArenaScenarioConfig,
  PowerLabRuntimeState,
  PowerRecipe,
  SeededRng,
  WanderersCombatCommand,
  WanderersDomainEvent,
  WorldCollisionAdapter,
} from "../types";
import { createSeededRng } from "../types";
import {
  buildArenaPreset,
  createArenaEnemy,
  createArenaWorldAdapter,
  getTargetDamageResistance,
  INFINITE_DUMMY_HP,
  isTargetImmuneToStatus,
} from "./presets";
import type {
  ArenaCheckpoint,
  ArenaCombatRules,
  ArenaCommandLogEntry,
  ArenaDisplayFlags,
  ArenaFrameView,
  ArenaPlaybackSpeed,
  ArenaPresetId,
  ArenaScenarioOptions,
  ArenaStateSnapshot,
  BuiltArenaPreset,
} from "./types";

/** Fixed default simulation step (matches `STUDY_FPS = 30`). */
export const DEFAULT_ARENA_FIXED_DT = 1 / 30;

/** Default ticks between bounded checkpoints. */
export const DEFAULT_CHECKPOINT_INTERVAL_TICKS = 10;

/** Default upper bound on retained checkpoints for bounded memory. */
export const DEFAULT_MAX_CHECKPOINTS = 24;

/** Default upper bound on retained command & respawn log entries. */
export const DEFAULT_MAX_COMMAND_LOG_ENTRIES = 512;

/** Default upper bound on retained per-tick event buckets. */
export const DEFAULT_MAX_EVENT_TICKS = 360;

/** Default upper bound on total retained domain events across all ticks. */
export const DEFAULT_MAX_RECORDED_EVENTS = 2000;

/** Default upper bound on retained status immunity block log entries. */
export const DEFAULT_MAX_IMMUNITY_BLOCKS = 256;

/** Default crit multiplier applied by `forcedCrit` on non-crit hits. */
export const ARENA_FORCED_CRIT_MULTIPLIER = 1.75;

const VALID_PLAYBACK_SPEEDS = new Set<number>([0.25, 0.5, 1]);

type RuntimeWithArenaRules = PowerLabRuntimeState & {
  arenaRules?: ArenaCombatRules;
};

/**
 * Builds the `runtime.arenaRules` payload passed to authoritative combat resolution.
 * @param options - Active Arena scenario options
 * @returns Normalized `{ forcedCrit, damageResistance, statusImmunities }` rules
 */
export function buildArenaCombatRules(
  options: Pick<
    ArenaScenarioOptions,
    "forcedCrit" | "statusImmunities" | "targetResistances"
  >,
): ArenaCombatRules {
  return {
    damageResistance: getTargetDamageResistance(options, "*"),
    forcedCrit: Boolean(options.forcedCrit),
    statusImmunities: [...(options.statusImmunities?.["*"] ?? [])],
  };
}

function attachArenaRules(
  runtime: PowerLabRuntimeState,
  rules: ArenaCombatRules,
): PowerLabRuntimeState {
  const next: RuntimeWithArenaRules = {
    ...runtime,
    arenaRules: {
      damageResistance: rules.damageResistance,
      forcedCrit: rules.forcedCrit,
      statusImmunities: [...rules.statusImmunities],
    },
  };
  return next;
}

function cloneValue<T>(value: T): T {
  if (typeof structuredClone === "function") {
    return structuredClone(value);
  }
  return JSON.parse(JSON.stringify(value)) as T;
}

function createTrackedRng(
  seed: number,
  initialCalls = 0,
): { getCalls: () => number; rng: SeededRng } {
  const base = createSeededRng(seed);
  let calls = 0;
  for (let i = 0; i < initialCalls; i += 1) {
    base();
    calls += 1;
  }
  return {
    getCalls: () => calls,
    rng: () => {
      calls += 1;
      return base();
    },
  };
}

function normalizeDisplayFlags(
  display?: Partial<ArenaDisplayFlags>,
): ArenaDisplayFlags {
  return {
    manualControl: display?.manualControl ?? false,
    showHitboxes: display?.showHitboxes ?? false,
    showPaths: display?.showPaths ?? false,
  };
}

/**
 * Pure coordinator helper for debouncing expensive arena rebuilds and
 * cancelling stale tokens cleanly when inputs change or the view closes.
 */
export interface RebuildCoordinator {
  cancelPending: () => void;
  getLatestToken: () => number;
  isCurrent: (token: number) => boolean;
  requestRebuild: () => number;
}

/**
 * Creates a deterministic, timer-free rebuild cancellation coordinator.
 * @returns Coordinator tracking monotonic rebuild tokens
 */
export function createRebuildCoordinator(): RebuildCoordinator {
  let latest = 0;
  let cancelledBelow = 0;
  return {
    cancelPending: () => {
      latest += 1;
      cancelledBelow = latest;
    },
    getLatestToken: () => latest,
    isCurrent: (token: number) => token === latest && token > cancelledBelow,
    requestRebuild: () => {
      latest += 1;
      return latest;
    },
  };
}

/**
 * Deterministic headless Arena scenario driver supporting all 13 presets,
 * bounded periodic checkpoints, exact replay-based seek/scrub, playback speed
 * invariant to simulation math, and strict isolation (zero network writes,
 * zero real progression, zero persistent loot, zero audio side effects).
 */
export class ArenaScenarioDriver {
  private options: ArenaScenarioOptions;
  private preset: BuiltArenaPreset;
  private world: WorldCollisionAdapter;
  private registry: PowerNodeRegistry;
  private fixedDtSeconds: number;
  private checkpointIntervalTicks: number;
  private maxCheckpoints: number;
  private maxCommandLogEntries: number;
  private maxEventTicks: number;
  private maxRecordedEvents: number;
  private maxImmunityBlocks: number;
  private display: ArenaDisplayFlags;
  private playbackSpeed: ArenaPlaybackSpeed = 1;
  private playbackAccumulator = 0;
  private isPausedFlag = false;
  private isStoppedFlag = false;
  private isVisibleFlag = true;

  private currentSnapshot: ArenaStateSnapshot;
  private initialEnemiesTemplate: ArenaStateSnapshot["gameplay"]["enemies"];
  private checkpoints: ArenaCheckpoint[] = [];
  private commandLog: ArenaCommandLogEntry[] = [];
  private respawnTicks: number[] = [];
  private eventsByTick = new Map<number, WanderersDomainEvent[]>();
  private totalRetainedEvents = 0;
  private statusImmunityBlocks: ArenaFrameView["statusImmunityBlocks"] = [];
  private lastCastCommand: WanderersCombatCommand | null = null;
  private nextCommandSeq = 1;
  private maxRecordedTick = 0;

  constructor(
    options: ArenaScenarioOptions,
    registry: PowerNodeRegistry = createDefaultPowerRegistry(),
  ) {
    this.registry = registry;
    this.options = cloneValue(options);
    this.fixedDtSeconds = Math.max(
      1 / 240,
      Math.min(0.1, options.fixedDtSeconds ?? DEFAULT_ARENA_FIXED_DT),
    );
    this.checkpointIntervalTicks = Math.max(
      1,
      Math.floor(
        options.checkpointIntervalTicks ?? DEFAULT_CHECKPOINT_INTERVAL_TICKS,
      ),
    );
    this.maxCheckpoints = Math.max(
      2,
      Math.floor(options.maxCheckpoints ?? DEFAULT_MAX_CHECKPOINTS),
    );
    this.maxCommandLogEntries = Math.max(
      16,
      Math.floor(
        options.maxCommandLogEntries ?? DEFAULT_MAX_COMMAND_LOG_ENTRIES,
      ),
    );
    this.maxEventTicks = Math.max(
      16,
      Math.floor(options.maxEventTicks ?? DEFAULT_MAX_EVENT_TICKS),
    );
    this.maxRecordedEvents = Math.max(
      32,
      Math.floor(options.maxRecordedEvents ?? DEFAULT_MAX_RECORDED_EVENTS),
    );
    this.maxImmunityBlocks = Math.max(
      8,
      Math.floor(options.maxImmunityBlocks ?? DEFAULT_MAX_IMMUNITY_BLOCKS),
    );
    this.display = normalizeDisplayFlags(options.display);

    this.preset = buildArenaPreset(this.options);
    this.world = createArenaWorldAdapter(this.preset.bounds);
    this.initialEnemiesTemplate = cloneValue(this.preset.gameplay.enemies);
    this.currentSnapshot = this.makeInitialSnapshot();
    this.storeCheckpoint(this.currentSnapshot);
  }

  private makeInitialSnapshot(): ArenaStateSnapshot {
    const rules = buildArenaCombatRules(this.options);
    const runtime = attachArenaRules(cloneValue(this.preset.runtime), rules);
    return {
      allEventsCount: 0,
      gameplay: {
        ...cloneValue(this.preset.gameplay),
        powerLab: cloneValue(runtime),
      },
      playerDamagePrevented: 0,
      rngCalls: 0,
      runtime,
      targetDamageTakenById: {},
      tick: 0,
      wanderer: cloneValue(this.preset.wanderer),
    };
  }

  private recordImmunityBlock(entry: {
    enemyId: string;
    statusId: ArenaFrameView["statusImmunityBlocks"][number]["statusId"];
    tick: number;
  }): void {
    this.statusImmunityBlocks.push(entry);
    if (this.statusImmunityBlocks.length > this.maxImmunityBlocks) {
      const overflow =
        this.statusImmunityBlocks.length - this.maxImmunityBlocks;
      this.statusImmunityBlocks.splice(0, overflow);
    }
  }

  private recordEventsForTick(
    tick: number,
    events: readonly WanderersDomainEvent[],
  ): void {
    const prev = this.eventsByTick.get(tick);
    if (prev) {
      this.totalRetainedEvents = Math.max(
        0,
        this.totalRetainedEvents - prev.length,
      );
    }
    const cloned = cloneValue([...events]);
    this.eventsByTick.set(tick, cloned);
    this.totalRetainedEvents += cloned.length;

    while (
      this.eventsByTick.size > this.maxEventTicks ||
      this.totalRetainedEvents > this.maxRecordedEvents
    ) {
      const oldestKey = this.eventsByTick.keys().next().value;
      if (oldestKey === undefined || oldestKey === tick) break;
      const oldestEvents = this.eventsByTick.get(oldestKey);
      this.eventsByTick.delete(oldestKey);
      if (oldestEvents) {
        this.totalRetainedEvents = Math.max(
          0,
          this.totalRetainedEvents - oldestEvents.length,
        );
      }
    }
  }

  private recordRespawnTick(tick: number): void {
    if (!this.respawnTicks.includes(tick)) {
      this.respawnTicks.push(tick);
      this.respawnTicks.sort((a, b) => a - b);
    }
    while (this.respawnTicks.length > this.maxCommandLogEntries) {
      this.respawnTicks.shift();
    }
  }

  private truncateFutureFromTick(cutoffTick: number): void {
    this.commandLog = this.commandLog.filter((e) => e.tick < cutoffTick);
    this.respawnTicks = this.respawnTicks.filter((t) => t <= cutoffTick);
    this.checkpoints = this.checkpoints.filter((cp) => cp.tick <= cutoffTick);
    for (const [tickKey, evs] of this.eventsByTick.entries()) {
      if (tickKey > cutoffTick) {
        this.eventsByTick.delete(tickKey);
        this.totalRetainedEvents = Math.max(
          0,
          this.totalRetainedEvents - evs.length,
        );
      }
    }
    this.maxRecordedTick = cutoffTick;
  }

  private applyRespawnToSnapshot(
    snapshot: ArenaStateSnapshot,
  ): ArenaStateSnapshot {
    const isInfinite =
      this.options.infiniteTargetHp ||
      this.options.presetId === "infinite-dummy";
    const respawned = cloneValue(this.initialEnemiesTemplate).map((e) => {
      if (isInfinite) {
        return {
          ...e,
          health: Math.max(INFINITE_DUMMY_HP, e.maxHealth),
          maxHealth: Math.max(INFINITE_DUMMY_HP, e.maxHealth),
        };
      }
      return {
        ...e,
        health: e.maxHealth,
        hitFlashSeconds: 0,
        telegraphRemainingSeconds: 0,
        telegraphTarget: null,
      };
    });

    if (respawned.length === 0) {
      respawned.push(
        createArenaEnemy("dummy-respawn-1", this.options.enemyArchetype, {
          x: this.options.distanceUnits,
          y: 0,
        }),
      );
    }

    const nextEnemyRuntime = { ...snapshot.runtime.enemyRuntime };
    const nextDefeated = { ...snapshot.runtime.defeatedEnemyIds };
    for (const enemy of respawned) {
      delete nextDefeated[enemy.id];
      const initialRt = this.preset.runtime.enemyRuntime[enemy.id];
      if (initialRt) {
        nextEnemyRuntime[enemy.id] = cloneValue(initialRt);
      } else {
        delete nextEnemyRuntime[enemy.id];
      }
    }

    const nextRuntime: PowerLabRuntimeState = {
      ...snapshot.runtime,
      defeatedEnemyIds: nextDefeated,
      enemyRuntime: nextEnemyRuntime,
    };

    return {
      ...snapshot,
      gameplay: {
        ...snapshot.gameplay,
        dyingEnemies: [],
        enemies: respawned,
        powerLab: cloneValue(nextRuntime),
      },
      runtime: nextRuntime,
    };
  }

  private buildCommandLookup(): Map<number, WanderersCombatCommand[]> {
    const map = new Map<number, WanderersCombatCommand[]>();
    for (const entry of this.commandLog) {
      map.set(entry.tick, entry.commands);
    }
    return map;
  }

  private storeCheckpoint(snapshot: ArenaStateSnapshot): void {
    const tick = snapshot.tick;
    const existingIdx = this.checkpoints.findIndex((cp) => cp.tick === tick);
    const entry: ArenaCheckpoint = {
      rngCalls: snapshot.rngCalls,
      snapshot: cloneValue(snapshot),
      tick,
    };
    if (existingIdx !== -1) {
      this.checkpoints[existingIdx] = entry;
      return;
    }
    this.checkpoints.push(entry);
    this.checkpoints.sort((a, b) => a.tick - b.tick);

    // Enforce bounded checkpoint memory while always keeping tick 0 for exact replay
    while (this.checkpoints.length > this.maxCheckpoints) {
      this.checkpoints.splice(1, 1);
    }
  }

  private findNearestCheckpoint(targetTick: number): ArenaCheckpoint {
    let best = this.checkpoints[0];
    if (!best) {
      throw new Error("ArenaScenarioDriver missing base checkpoint at tick 0.");
    }
    for (const cp of this.checkpoints) {
      if (cp.tick <= targetTick && cp.tick >= best.tick) {
        best = cp;
      }
    }
    return best;
  }

  private executeSingleStepInternal(
    inputSnapshot: ArenaStateSnapshot,
    commands: readonly WanderersCombatCommand[],
    recordImmunityBlocks: boolean,
  ): {
    domainEvents: WanderersDomainEvent[];
    nextSnapshot: ArenaStateSnapshot;
  } {
    const snapshot = cloneValue(inputSnapshot);
    const arenaRules = buildArenaCombatRules(this.options);
    const runtimeWithRules = attachArenaRules(snapshot.runtime, arenaRules);

    // Pre-step toggles
    const prevPlayerHp = snapshot.wanderer.health;
    const prevEnemyById = new Map(
      snapshot.gameplay.enemies.map((e) => [e.id, e]),
    );

    if (this.options.unlimitedMana) {
      snapshot.wanderer = {
        ...snapshot.wanderer,
        mana: snapshot.wanderer.maxMana,
      };
    }

    if (this.options.cooldownBypass) {
      const fullCharges: typeof snapshot.gameplay.abilityCharges = {};
      for (const [key, state] of Object.entries(
        snapshot.gameplay.abilityCharges,
      )) {
        fullCharges[key] = {
          ...state,
          charges: state.maxCharges,
          rechargeRemainingSeconds: 0,
        };
      }
      snapshot.gameplay = {
        ...snapshot.gameplay,
        abilityCharges: fullCharges,
        abilityCooldowns: {},
        attackCooldownSeconds: 0,
        novaCooldownSeconds: 0,
        rangedCooldownSeconds: 0,
      };
      snapshot.wanderer = {
        ...snapshot.wanderer,
        dodgeCooldownRemainingSeconds: 0,
      };
    }

    const tracked = createTrackedRng(this.options.seed, snapshot.rngCalls);
    const stepRes = stepDeterministicCombat(
      {
        gameplay: snapshot.gameplay,
        runtime: runtimeWithRules,
        wanderer: snapshot.wanderer,
      },
      commands,
      this.fixedDtSeconds,
      tracked.rng,
      this.world,
      this.registry,
    );

    let nextWanderer = stepRes.wanderer;
    let nextGameplay = stepRes.gameplay;
    let nextRuntime: PowerLabRuntimeState = attachArenaRules(
      stepRes.runtime,
      arenaRules,
    );
    const nextTick = snapshot.tick + 1;
    let playerDamagePrevented = snapshot.playerDamagePrevented;
    const nextDamageMap = { ...snapshot.targetDamageTakenById };

    // Post-step toggle: invincible player
    if (this.options.invinciblePlayer) {
      const hpLoss = Math.max(0, prevPlayerHp - nextWanderer.health);
      if (
        hpLoss > 0 ||
        nextGameplay.runStatus === "dead" ||
        nextGameplay.runStatus === "downed"
      ) {
        playerDamagePrevented += hpLoss;
        nextWanderer = {
          ...nextWanderer,
          health: Math.max(prevPlayerHp, nextWanderer.maxHealth),
        };
        if (
          nextGameplay.runStatus === "dead" ||
          nextGameplay.runStatus === "downed"
        ) {
          nextGameplay = {
            ...nextGameplay,
            runStatus: "playing",
          };
        }
      }
    }

    // Post-step toggle: unlimited mana
    if (this.options.unlimitedMana) {
      nextWanderer = {
        ...nextWanderer,
        mana: nextWanderer.maxMana,
      };
    }

    // Post-step toggle: cooldown bypass
    if (this.options.cooldownBypass) {
      const fullCharges: typeof nextGameplay.abilityCharges = {};
      for (const [key, state] of Object.entries(nextGameplay.abilityCharges)) {
        fullCharges[key] = {
          ...state,
          charges: state.maxCharges,
          rechargeRemainingSeconds: 0,
        };
      }
      nextGameplay = {
        ...nextGameplay,
        abilityCharges: fullCharges,
        abilityCooldowns: {},
        attackCooldownSeconds: 0,
        novaCooldownSeconds: 0,
        rangedCooldownSeconds: 0,
      };
      nextWanderer = {
        ...nextWanderer,
        dodgeCooldownRemainingSeconds: 0,
      };
    }

    // Post-step toggle: status immunities (bounded log; combat lane also enforces wildcard arenaRules.statusImmunities)
    if (this.options.statusImmunities) {
      const nextEnemyRt = { ...nextRuntime.enemyRuntime };
      for (const enemy of nextGameplay.enemies) {
        const rt = nextEnemyRt[enemy.id];
        if (!rt) continue;
        const kept = rt.extendedStatuses.filter((status) => {
          const immune = isTargetImmuneToStatus(
            this.options,
            enemy.id,
            status.id,
          );
          if (immune && recordImmunityBlocks) {
            this.recordImmunityBlock({
              enemyId: enemy.id,
              statusId: status.id,
              tick: nextTick,
            });
          }
          return !immune;
        });
        if (kept.length !== rt.extendedStatuses.length) {
          nextEnemyRt[enemy.id] = { ...rt, extendedStatuses: kept };
        }
      }
      nextRuntime = { ...nextRuntime, enemyRuntime: nextEnemyRt };
    }

    // Post-step fallback: forced crit upgrade only if combat lane did not already mark hit as crit
    const domainEvents: WanderersDomainEvent[] = stepRes.domainEvents.map(
      (ev) => {
        if (
          this.options.forcedCrit &&
          ev.kind === "damage-dealt" &&
          ev.isCrit === false &&
          typeof ev.damage === "number" &&
          ev.damage > 0 &&
          ev.targetId
        ) {
          const upgraded = Math.round(ev.damage * ARENA_FORCED_CRIT_MULTIPLIER);
          const extra = Math.max(0, upgraded - ev.damage);
          if (extra > 0) {
            nextGameplay = {
              ...nextGameplay,
              enemies: nextGameplay.enemies.map((e) => {
                if (e.id !== ev.targetId) return e;
                const isDummy = Boolean(
                  e.construct?.interactionTraits.includes("target-dummy"),
                );
                return {
                  ...e,
                  health: Math.max(isDummy ? 1 : 0, e.health - extra),
                };
              }),
            };
          }
          return {
            ...ev,
            damage: upgraded,
            isCrit: true,
            tags: [...ev.tags, "arena-forced-crit"],
          };
        }
        return ev;
      },
    );

    // Post-step toggles: target-specific resistances (wildcard "*" is forwarded in runtime.arenaRules
    // and never double-mitigated here), infinite HP, freeze movement, disable enemy attacks
    const allowAttacks =
      this.options.presetId === "firing-squad" &&
      Boolean(this.options.allowFiringSquadAttacks) &&
      !this.options.disableEnemyAttacks;
    const freezeForPreset = this.options.freezeEnemyMovement;
    const isInfinitePreset =
      this.options.infiniteTargetHp ||
      this.options.presetId === "infinite-dummy";
    const hasWildcardResistance =
      this.options.targetResistances !== undefined &&
      Object.hasOwn(this.options.targetResistances, "*");

    const adjustedEnemies = nextGameplay.enemies.map((enemy) => {
      const prev = prevEnemyById.get(enemy.id);
      let nextEnemy = enemy;

      if (prev) {
        const rawLoss = Math.max(0, prev.health - enemy.health);
        if (rawLoss > 0) {
          const hasSpecificResistance =
            this.options.targetResistances !== undefined &&
            Object.hasOwn(this.options.targetResistances, enemy.id);
          if (hasSpecificResistance && !hasWildcardResistance) {
            const resistance = getTargetDamageResistance(
              this.options,
              enemy.id,
            );
            const effectiveLoss = Math.max(
              0,
              Math.round(rawLoss * (1 - resistance)),
            );
            nextDamageMap[enemy.id] =
              (nextDamageMap[enemy.id] ?? 0) + effectiveLoss;
            const correctedHealth = Math.max(
              0,
              Math.min(enemy.maxHealth, prev.health - effectiveLoss),
            );
            nextEnemy = { ...nextEnemy, health: correctedHealth };
          } else {
            nextDamageMap[enemy.id] = (nextDamageMap[enemy.id] ?? 0) + rawLoss;
          }
        }
      }

      if (isInfinitePreset) {
        nextEnemy = {
          ...nextEnemy,
          health: Math.max(INFINITE_DUMMY_HP, nextEnemy.maxHealth),
          maxHealth: Math.max(INFINITE_DUMMY_HP, nextEnemy.maxHealth),
        };
      }

      if (freezeForPreset && prev) {
        const wasDisplacedByHit = domainEvents.some(
          (ev) =>
            ev.targetId === enemy.id &&
            (ev.kind === "damage-dealt" ||
              ev.kind === "movement-executed" ||
              ev.kind === "airborne-launched"),
        );
        nextEnemy = wasDisplacedByHit
          ? {
              ...nextEnemy,
              homePoint: { ...nextEnemy.position },
              velocity: { x: 0, y: 0 },
            }
          : {
              ...nextEnemy,
              position: { ...prev.position },
              velocity: { x: 0, y: 0 },
            };
      }

      if (!allowAttacks && this.options.disableEnemyAttacks) {
        nextEnemy = {
          ...nextEnemy,
          attackCooldownSeconds: 999,
          telegraphRemainingSeconds: 0,
          telegraphTarget: null,
        };
      }

      return nextEnemy;
    });

    // If infinite target HP prevented a death, clear defeatedEnemyIds/dyingEnemies for live dummies
    if (isInfinitePreset) {
      const nextDefeated = { ...nextRuntime.defeatedEnemyIds };
      for (const e of adjustedEnemies) {
        delete nextDefeated[e.id];
      }
      nextRuntime = { ...nextRuntime, defeatedEnemyIds: nextDefeated };
    }

    nextGameplay = {
      ...nextGameplay,
      dyingEnemies: isInfinitePreset ? [] : nextGameplay.dyingEnemies,
      enemies: adjustedEnemies,
      powerLab: nextRuntime,
      projectiles:
        !allowAttacks && this.options.disableEnemyAttacks
          ? []
          : nextGameplay.projectiles,
    };

    return {
      domainEvents,
      nextSnapshot: {
        allEventsCount: snapshot.allEventsCount + domainEvents.length,
        gameplay: nextGameplay,
        playerDamagePrevented,
        rngCalls: tracked.getCalls(),
        runtime: nextRuntime,
        targetDamageTakenById: nextDamageMap,
        tick: nextTick,
        wanderer: nextWanderer,
      },
    };
  }

  private buildFrameView(
    snapshot: ArenaStateSnapshot,
    domainEvents?: readonly WanderersDomainEvent[],
  ): ArenaFrameView {
    const events = domainEvents ?? this.eventsByTick.get(snapshot.tick) ?? [];
    return {
      arenaBounds: { ...this.preset.bounds },
      checkpointsRetained: this.checkpoints.length,
      currentTick: snapshot.tick,
      display: { ...this.display },
      domainEvents: cloneValue([...events]),
      elapsedSeconds: snapshot.runtime.elapsedSeconds,
      gameplay: {
        ...cloneValue(snapshot.gameplay),
        studyPosition: { ...snapshot.wanderer.position },
      },
      isPaused: this.isPausedFlag,
      isStopped: this.isStoppedFlag,
      isVisible: this.isVisibleFlag,
      maxRecordedTick: this.maxRecordedTick,
      networkWrites: 0,
      playbackSpeed: this.playbackSpeed,
      playerDamagePrevented: snapshot.playerDamagePrevented,
      presetId: this.preset.presetId,
      presetLabel: this.preset.label,
      runtime: cloneValue(snapshot.runtime),
      simulatedAllies: cloneValue(this.preset.simulatedAllies),
      statusImmunityBlocks: cloneValue(this.statusImmunityBlocks),
      targetDamageTakenById: { ...snapshot.targetDamageTakenById },
      visualCues: cloneValue(snapshot.runtime.visualCues),
      wanderer: cloneValue(snapshot.wanderer),
    };
  }

  /**
   * Executes one deterministic fixed-dt simulation step and records commands/checkpoints.
   * @param commands - Optional commands scheduled for this tick
   * @returns Immutable frame view for the resulting tick
   */
  public step(
    commands: readonly WanderersCombatCommand[] = [],
  ): ArenaFrameView {
    if (this.currentSnapshot.tick < this.maxRecordedTick) {
      // Branch cleanly when stepping from a seeked past tick
      this.truncateFutureFromTick(this.currentSnapshot.tick);
    }

    const recordedCommands = cloneValue([...commands]);
    for (const cmd of recordedCommands) {
      if (
        "kind" in cmd &&
        (cmd.kind === "test-cast" || cmd.kind === "cast-slot")
      ) {
        this.lastCastCommand = cloneValue(cmd);
      }
    }

    const commandTick = this.currentSnapshot.tick;
    if (recordedCommands.length > 0) {
      this.commandLog.push({ commands: recordedCommands, tick: commandTick });
      if (this.commandLog.length > this.maxCommandLogEntries) {
        this.commandLog.splice(
          0,
          this.commandLog.length - this.maxCommandLogEntries,
        );
      }
    }

    const { domainEvents, nextSnapshot } = this.executeSingleStepInternal(
      this.currentSnapshot,
      recordedCommands,
      true,
    );
    this.currentSnapshot = nextSnapshot;
    this.recordEventsForTick(nextSnapshot.tick, domainEvents);
    this.maxRecordedTick = Math.max(this.maxRecordedTick, nextSnapshot.tick);

    if (nextSnapshot.tick % this.checkpointIntervalTicks === 0) {
      this.storeCheckpoint(nextSnapshot);
    }

    return this.buildFrameView(this.currentSnapshot, domainEvents);
  }

  /**
   * Runs `count` consecutive fixed-dt steps.
   * @param count - Number of fixed steps to execute
   * @returns Final frame view after all steps
   */
  public stepMany(count: number): ArenaFrameView {
    const safeCount = Math.max(0, Math.floor(count));
    let view = this.getFrameView();
    for (let i = 0; i < safeCount; i += 1) {
      view = this.step();
    }
    return view;
  }

  /**
   * Repeats the last recorded cast command (or `options.repeatCastRecipe` / override)
   * at the current tick.
   * @param recipeOverride - Optional explicit recipe to test-cast
   * @param options - Optional cast options such as hold-to-charge ratio
   * @returns Frame view after the cast step
   */
  public repeatCast(
    recipeOverride?: PowerRecipe,
    options?: { chargeRatio?: number },
  ): ArenaFrameView {
    const recipe = recipeOverride ?? this.options.repeatCastRecipe;
    const seq = this.nextCommandSeq;
    this.nextCommandSeq += 1;

    if (recipe) {
      return this.step([
        {
          actorId: "player",
          aim: { x: this.currentSnapshot.wanderer.facing, y: 0 },
          chargeRatio: options?.chargeRatio ?? 0,
          clientTick: this.currentSnapshot.tick,
          kind: "test-cast",
          recipe,
          seq,
        },
      ]);
    }

    if (this.lastCastCommand) {
      const cloned = cloneValue(this.lastCastCommand);
      if ("seq" in cloned) {
        return this.step([
          {
            ...cloned,
            clientTick: this.currentSnapshot.tick,
            seq,
          },
        ]);
      }
    }

    return this.step();
  }

  private replayToTick(targetTick: number): {
    events: WanderersDomainEvent[];
    snapshot: ArenaStateSnapshot;
  } {
    const clampedTick = Math.max(
      0,
      Math.min(this.maxRecordedTick, Math.floor(targetTick)),
    );
    const checkpoint = this.findNearestCheckpoint(clampedTick);
    let working = cloneValue(checkpoint.snapshot);
    let lastEvents: WanderersDomainEvent[] =
      this.eventsByTick.get(working.tick) ?? [];
    const commandLookup = this.buildCommandLookup();
    const respawnSet = new Set(this.respawnTicks);

    while (working.tick < clampedTick) {
      if (respawnSet.has(working.tick)) {
        working = this.applyRespawnToSnapshot(working);
      }
      const stepRes = this.executeSingleStepInternal(
        working,
        commandLookup.get(working.tick) ?? [],
        false,
      );
      working = stepRes.nextSnapshot;
      lastEvents = stepRes.domainEvents;
    }

    if (respawnSet.has(working.tick)) {
      working = this.applyRespawnToSnapshot(working);
    }

    const rules = buildArenaCombatRules(this.options);
    working = {
      ...working,
      runtime: attachArenaRules(working.runtime, rules),
    };
    return { events: lastEvents, snapshot: working };
  }

  /**
   * Replays deterministically from the nearest bounded checkpoint `<= targetTick`
   * without mutating any live run state or discarding recorded future ticks.
   * @param targetTick - Non-negative tick to inspect
   * @returns Immutable frame view at `targetTick`
   */
  public previewSeek(targetTick: number): ArenaFrameView {
    const { events, snapshot } = this.replayToTick(targetTick);
    return this.buildFrameView(snapshot, events);
  }

  /**
   * Moves the driver's active cursor to `targetTick` via bounded checkpoint replay.
   * Recorded ticks beyond `targetTick` remain intact so scrubbing forward works cleanly.
   * @param targetTick - Target tick index
   * @returns Frame view at `targetTick`
   */
  public seek(targetTick: number): ArenaFrameView {
    const { events, snapshot } = this.replayToTick(targetTick);
    this.currentSnapshot = snapshot;
    return this.buildFrameView(this.currentSnapshot, events);
  }

  /** Alias for `seek` matching scrub UI terminology. */
  public scrub(targetTick: number): ArenaFrameView {
    return this.seek(targetTick);
  }

  /**
   * Sets playback speed (`0.25 | 0.5 | 1`). Affects playback rate ONLY — never
   * modifies `fixedDtSeconds` or simulation math.
   * @param speed - Playback multiplier
   */
  public setPlaybackSpeed(speed: ArenaPlaybackSpeed): void {
    if (!VALID_PLAYBACK_SPEEDS.has(speed)) {
      throw new Error(`Unsupported playback speed: ${String(speed)}`);
    }
    this.playbackSpeed = speed;
  }

  /** Returns active playback speed multiplier. */
  public getPlaybackSpeed(): ArenaPlaybackSpeed {
    return this.playbackSpeed;
  }

  /** Returns the fixed simulation timestep (independent of playback speed). */
  public getFixedDtSeconds(): number {
    return this.fixedDtSeconds;
  }

  /**
   * Advances playback using real wall-clock elapsed seconds scaled by `playbackSpeed`.
   * Produces zero steps while paused, stopped, or hidden.
   * @param wallClockDtSeconds - Wall-clock elapsed time since last frame
   * @returns Number of fixed simulation ticks executed and latest frame view
   */
  public advancePlayback(wallClockDtSeconds: number): {
    frame: ArenaFrameView;
    stepsExecuted: number;
  } {
    if (
      this.isPausedFlag ||
      this.isStoppedFlag ||
      !this.isVisibleFlag ||
      !Number.isFinite(wallClockDtSeconds) ||
      wallClockDtSeconds <= 0
    ) {
      return { frame: this.getFrameView(), stepsExecuted: 0 };
    }

    const clampedWall = Math.min(0.25, wallClockDtSeconds);
    this.playbackAccumulator += clampedWall * this.playbackSpeed;
    let stepsExecuted = 0;

    while (this.playbackAccumulator >= this.fixedDtSeconds - 1e-9) {
      this.playbackAccumulator = Math.max(
        0,
        this.playbackAccumulator - this.fixedDtSeconds,
      );
      this.step();
      stepsExecuted += 1;
    }

    return { frame: this.getFrameView(), stepsExecuted };
  }

  /**
   * Respawns all initial targets with full HP, clears defeated tracking, and
   * records the respawn tick so checkpoint-evicted seek/replay stays exact.
   */
  public respawnTargets(): ArenaFrameView {
    if (this.currentSnapshot.tick < this.maxRecordedTick) {
      this.truncateFutureFromTick(this.currentSnapshot.tick);
    }
    this.currentSnapshot = this.applyRespawnToSnapshot(this.currentSnapshot);
    this.recordRespawnTick(this.currentSnapshot.tick);
    this.storeCheckpoint(this.currentSnapshot);
    return this.getFrameView();
  }

  /** Updates display toggles (`showHitboxes`, `showPaths`, `manualControl`). */
  public setDisplayFlags(patch: Partial<ArenaDisplayFlags>): ArenaFrameView {
    this.display = { ...this.display, ...patch };
    return this.getFrameView();
  }

  /** Updates runtime options (invincible, mana, cooldowns, etc.) without rebuilding unless requested. */
  public updateOptions(
    patch: Partial<ArenaScenarioOptions>,
    resetAfterUpdate = false,
  ): ArenaFrameView {
    this.options = cloneValue({ ...this.options, ...patch });
    if (patch.display) {
      this.display = normalizeDisplayFlags({
        ...this.display,
        ...patch.display,
      });
    }
    if (resetAfterUpdate) {
      return this.reset();
    }
    const rules = buildArenaCombatRules(this.options);
    const nextRuntime = attachArenaRules(this.currentSnapshot.runtime, rules);
    this.currentSnapshot = {
      ...this.currentSnapshot,
      gameplay: {
        ...this.currentSnapshot.gameplay,
        powerLab: cloneValue(nextRuntime),
      },
      runtime: nextRuntime,
    };
    return this.getFrameView();
  }

  /** Pauses playback progression. */
  public pause(): void {
    this.isPausedFlag = true;
  }

  /** Resumes playback progression (unless stopped). */
  public resume(): void {
    if (!this.isStoppedFlag) {
      this.isPausedFlag = false;
    }
  }

  /** Stops all playback and clears accumulator (e.g. when drawer closes). */
  public stop(): void {
    this.isStoppedFlag = true;
    this.isPausedFlag = true;
    this.playbackAccumulator = 0;
  }

  /** Updates visibility flag; hiding halts playback accumulation immediately. */
  public setVisible(visible: boolean): void {
    this.isVisibleFlag = visible;
    if (!visible) {
      this.playbackAccumulator = 0;
    }
  }

  /** Fully resets scenario state, checkpoints, command log, and accumulator. */
  public reset(nextOptions?: ArenaScenarioOptions): ArenaFrameView {
    if (nextOptions) {
      this.options = cloneValue(nextOptions);
      this.display = normalizeDisplayFlags(nextOptions.display);
      if (nextOptions.fixedDtSeconds !== undefined) {
        this.fixedDtSeconds = Math.max(
          1 / 240,
          Math.min(0.1, nextOptions.fixedDtSeconds),
        );
      }
      if (nextOptions.checkpointIntervalTicks !== undefined) {
        this.checkpointIntervalTicks = Math.max(
          1,
          Math.floor(nextOptions.checkpointIntervalTicks),
        );
      }
      if (nextOptions.maxCheckpoints !== undefined) {
        this.maxCheckpoints = Math.max(
          2,
          Math.floor(nextOptions.maxCheckpoints),
        );
      }
      if (nextOptions.maxCommandLogEntries !== undefined) {
        this.maxCommandLogEntries = Math.max(
          16,
          Math.floor(nextOptions.maxCommandLogEntries),
        );
      }
      if (nextOptions.maxEventTicks !== undefined) {
        this.maxEventTicks = Math.max(
          16,
          Math.floor(nextOptions.maxEventTicks),
        );
      }
      if (nextOptions.maxRecordedEvents !== undefined) {
        this.maxRecordedEvents = Math.max(
          32,
          Math.floor(nextOptions.maxRecordedEvents),
        );
      }
      if (nextOptions.maxImmunityBlocks !== undefined) {
        this.maxImmunityBlocks = Math.max(
          8,
          Math.floor(nextOptions.maxImmunityBlocks),
        );
      }
    }
    this.preset = buildArenaPreset(this.options);
    this.world = createArenaWorldAdapter(this.preset.bounds);
    this.initialEnemiesTemplate = cloneValue(this.preset.gameplay.enemies);
    this.playbackAccumulator = 0;
    this.isPausedFlag = false;
    this.isStoppedFlag = false;
    this.checkpoints = [];
    this.commandLog = [];
    this.respawnTicks = [];
    this.eventsByTick.clear();
    this.totalRetainedEvents = 0;
    this.statusImmunityBlocks = [];
    this.lastCastCommand = null;
    this.nextCommandSeq = 1;
    this.maxRecordedTick = 0;
    this.currentSnapshot = this.makeInitialSnapshot();
    this.storeCheckpoint(this.currentSnapshot);
    return this.getFrameView();
  }

  /** Returns the current immutable frame view. */
  public getFrameView(): ArenaFrameView {
    return this.buildFrameView(this.currentSnapshot);
  }

  /** Returns the current `ArenaScenarioConfig` slice (safe for D3 props). */
  public getScenarioConfig(): ArenaScenarioConfig {
    return {
      cooldownBypass: this.options.cooldownBypass,
      disableEnemyAttacks: this.options.disableEnemyAttacks,
      distanceUnits: this.options.distanceUnits,
      enemyArchetype: this.options.enemyArchetype,
      forcedCrit: this.options.forcedCrit,
      freezeEnemyMovement: this.options.freezeEnemyMovement,
      includeDryControlTarget: this.options.includeDryControlTarget,
      infiniteTargetHp: this.options.infiniteTargetHp,
      invinciblePlayer: this.options.invinciblePlayer,
      preAppliedStatuses: [...this.options.preAppliedStatuses],
      presetId: this.options.presetId,
      seed: this.options.seed,
      simulatedPartySize: this.options.simulatedPartySize,
      targetCount: this.options.targetCount,
      targetHpOverride: this.options.targetHpOverride,
      targetSpacingUnits: this.options.targetSpacingUnits,
      unlimitedMana: this.options.unlimitedMana,
    };
  }

  /** Returns retained checkpoint tick indices (always bounded by `maxCheckpoints`). */
  public getCheckpointTicks(): number[] {
    return this.checkpoints.map((cp) => cp.tick);
  }

  /** Returns retained command log entry count (bounded by `maxCommandLogEntries`). */
  public getCommandLogLength(): number {
    return this.commandLog.length;
  }

  /** Returns retained respawn tick indices (bounded by `maxCommandLogEntries`). */
  public getRespawnTicks(): number[] {
    return [...this.respawnTicks];
  }

  /** Returns retained event bucket count (bounded by `maxEventTicks`). */
  public getRecordedEventTickCount(): number {
    return this.eventsByTick.size;
  }

  /** Returns preset identifier. */
  public getPresetId(): ArenaPresetId {
    return this.preset.presetId;
  }

  /** Returns all recorded domain events in tick order. */
  public getAllRecordedEvents(): WanderersDomainEvent[] {
    const out: WanderersDomainEvent[] = [];
    const sortedTicks = Array.from(this.eventsByTick.keys()).sort(
      (a, b) => a - b,
    );
    for (const tick of sortedTicks) {
      const evs = this.eventsByTick.get(tick);
      if (evs) out.push(...cloneValue(evs));
    }
    return out;
  }
}
