import { ENEMY_ARCHETYPES } from "../../../data/regionContent";
import {
  AURA_CATALOG,
  type AuraModifier,
  createAuraInstance,
} from "../../auras";
import {
  type ActiveBeamState,
  applyChargeToBeamSpec,
  BASE_BEAM_SKILL_SPEC,
  type BeamSkillSpec,
  composeBeamSpec,
  computeBeamRayDirections,
  evaluateBeamRamp,
  getLiveBeamCuePrefix,
  MAX_ACTIVE_BEAMS,
  stepActiveBeamState,
} from "../../beamSkills";
import {
  COMPANION_ARCHETYPES,
  type CompanionArchetypeId,
  type CompanionInstance,
  createCompanionInstance,
  hydrateCompanionRelations,
} from "../../companions";
import type { GameplayState } from "../../gameplayLoop";
import type { ExtendedMeleeBehavior } from "../../meleeBehaviors";
import type { MeleeSkillSpec } from "../../meleeSkills";
import { pickMovementTarget } from "../../movementAim";
import {
  type ActiveMovementEffect,
  type BurrowState,
  computeChargedLeapStats,
  type LeapState,
  launchChargingLeap,
  MAX_DASH_CLONES,
  MAX_MOVEMENT_TRAIL_SEGMENTS,
  type MovementDashClone,
  type MovementMechanicKind,
  type MovementTrailSegment,
  PHOENIX_TOUCHDOWN_PROGRESS,
  stepBurrowState,
  stepLeapState,
  stepMovementDashClones,
  stepMovementTrailSegments,
} from "../../movementMechanics";
import {
  type ComboFieldElement,
  createSpatialEntity,
  getConstructPlacement,
  getElementalFieldColor,
  type SpatialEntityKind,
} from "../../spatialFields";
import { type ExtendedStatusId, STATUS_CATALOG } from "../../statusReactions";
import type { GridPoint, WandererState } from "../../wandererSimulation";
import { computeDefenseScaledBarrier } from "../../weaponGems/scaling";
import { createInitialCompanionRelationState } from "../companions/runtime";
import {
  createInitialPowerLabRuntime,
  type DomainEventBuffer,
  emitDomainEvent,
  pushVisualCue,
  resolveAuthoritativeEnemyHit,
  type WorkingCombatArena,
} from "../dispatcher";
import {
  createInitialExtendedMeleeRuntime,
  type ExtendedMeleeRuntimeState,
  executeExtendedMeleeStrike,
  startMeleeChannel,
  stepExtendedMeleeRuntime,
  stepMeleeChannel,
} from "../melee/runtime";
import { executeMovementMechanic } from "../movement/executor";
import { resolveMovementRay } from "../movement/raycast";
import {
  recordKillForResources,
  stepResourceMechanics,
  validateAndExecuteResourceCast,
} from "../resources/transactions";
import type {
  ResourceAccountState,
  ResourceCastTransactionResult,
  ResourceModifierConfig,
  ResourceRuntimeSlice,
} from "../resources/types";
import { executeFieldComboOutcome } from "../spatial/combos";
import { resolveReactionGameplayOutcomes } from "../statuses/reactions";
import { registerReactionResolver } from "./statusesAndReactions";

registerReactionResolver(resolveReactionGameplayOutcomes);

import { resolveBeamHits } from "../spatial/geometry";
import {
  createSpatialRuntimeState,
  type SpatialActorSnapshot,
  stepSpatialEntitiesWithCollisions,
} from "../spatial/runtime";
import {
  dispatchUnifiedTriggerEvent,
  stepDelayedTriggers,
} from "../triggers/dispatcher";
import {
  type CompiledPowerStats,
  type CompiledPowerStatusSpec,
  normalizePoint,
  type PowerLabRangedStepSnapshot,
  type PowerLabRuntimeState,
  type PowerRecipe,
  type PowerVisualCue,
  type SeededRng,
  type TickActivationBudgets,
  type WorldCollisionAdapter,
} from "../types";

/**
 * Extracts a `ResourceAccountState` snapshot from live gameplay/wanderer state
 * for atomic B6 cost transactions.
 */
export function buildResourceAccount(
  gameplay: GameplayState,
  wanderer: WandererState | undefined,
  attackDamage: number,
): ResourceAccountState {
  return {
    attackDamage: Math.max(1, attackDamage),
    barrier: Math.max(0, gameplay.playerBarrier.amount),
    health: wanderer ? wanderer.health : gameplay.stats.maxHealth,
    mana: wanderer ? wanderer.mana : Number.POSITIVE_INFINITY,
    maxHealth: Math.max(1, gameplay.stats.maxHealth),
    maxMana: wanderer ? wanderer.maxMana : Number.POSITIVE_INFINITY,
  };
}

/** Extracts the B6 `ResourceRuntimeSlice` from `PowerLabRuntimeState`. */
export function extractResourceSlice(
  runtime: PowerLabRuntimeState,
): ResourceRuntimeSlice {
  return {
    comboMeter: runtime.comboMeter,
    elapsedSeconds: runtime.elapsedSeconds,
    heat: runtime.heat,
    killStacks: runtime.killStacks,
    lastAttackKind: runtime.lastAttackKind,
    lastAttackTimeSeconds: runtime.lastAttackTimeSeconds,
    storedDamage: runtime.storedDamage,
  };
}

/** Writes an updated B6 `ResourceRuntimeSlice` back onto `PowerLabRuntimeState`. */
export function mergeResourceSlice(
  runtime: PowerLabRuntimeState,
  slice: ResourceRuntimeSlice,
): PowerLabRuntimeState {
  return {
    ...runtime,
    comboMeter: slice.comboMeter,
    heat: slice.heat,
    killStacks: slice.killStacks,
    lastAttackKind: slice.lastAttackKind,
    lastAttackTimeSeconds: slice.lastAttackTimeSeconds,
    storedDamage: slice.storedDamage,
  };
}

/**
 * Runs an atomic B6 resource cast transaction when a recipe has resource
 * mechanics (blood-magic, overcharge, heat, combo-meter, shield-conversion, etc.).
 */
export function runResourceCastTransaction(
  gameplay: GameplayState,
  runtime: PowerLabRuntimeState,
  wanderer: WandererState | undefined,
  compiled: CompiledPowerStats,
  chargeRatio: number,
  authoredManaCost?: number,
): ResourceCastTransactionResult | null {
  const modifiers = compiled.resourceModifiers;
  if (!modifiers || Object.keys(modifiers).length === 0) return null;

  const account = buildResourceAccount(
    gameplay,
    wanderer,
    compiled.modifiedDamage,
  );
  const slice = extractResourceSlice(runtime);
  const attackKind = compiled.delivery === "melee" ? "melee" : "ranged";

  // Use authored mana cost when blood-magic is active so its compileStep zeroing
  // of compiled.manaCost does not turn Blood Magic into a 0-HP free cast!
  const effectiveCost =
    modifiers["blood-magic"] && authoredManaCost !== undefined
      ? authoredManaCost
      : compiled.manaCost;

  return validateAndExecuteResourceCast(account, slice, {
    attackKind,
    chargeRatio,
    manaCost: effectiveCost,
    modifiers,
  });
}

/**
 * Advances B6 time-decaying resources (`heat`, `comboMeter`, `killStacks`,
 * `storedDamage`) and emits kill-stack updates when enemies die.
 */
export function stepResourcesForTick(
  runtime: PowerLabRuntimeState,
  dtSeconds: number,
  killsThisTick: number,
  attackDamage: number,
  maxHealth: number,
): PowerLabRuntimeState {
  const modifiers: ResourceModifierConfig =
    runtime.activeResourceModifiers ?? {};
  const account: ResourceAccountState = {
    attackDamage: Math.max(1, attackDamage),
    barrier: 0,
    health: maxHealth,
    mana: 0,
    maxHealth: Math.max(1, maxHealth),
    maxMana: 0,
  };
  let slice = extractResourceSlice(runtime);
  if (killsThisTick > 0) {
    for (let i = 0; i < killsThisTick; i += 1) {
      const kRes = recordKillForResources(account, slice, modifiers);
      slice = kRes.nextRuntime;
    }
  }
  const stepped = stepResourceMechanics(account, slice, dtSeconds, modifiers);
  return mergeResourceSlice(runtime, stepped.nextRuntime);
}

/**
 * Consumes extended Wave B1 `rangedStep` outputs (`explosions`, `trails`,
 * `satelliteHits`, `lingerTicks`, `payloadActivations`,
 * `payloadBudgetExhaustedCount`, `interceptedEnemyProjectileIds`) through the
 * authoritative hit resolver and shared tick budgets.
 */
export function consumeRangedStepEvents(
  arena: WorkingCombatArena,
  runtime: PowerLabRuntimeState,
  rangedStep: PowerLabRangedStepSnapshot | undefined,
  resolveCollision: (point: GridPoint) => GridPoint,
  rng: SeededRng,
): { interceptedEnemyProjectileIds: string[] } {
  if (!rangedStep) return { interceptedEnemyProjectileIds: [] };

  // Delayed explosions
  for (const exp of rangedStep.explosions ?? []) {
    const owner = {
      actorId: exp.ownerActorId ?? "player",
      castId: exp.castId ?? "ranged-exp",
      depth: exp.depth ?? 0,
      statuses: [] as ExtendedStatusId[],
      statusSpecs: [] as CompiledPowerStatusSpec[],
    };
    const dmg = Math.max(1, Math.round(exp.damage));
    if (
      owner.depth + 1 > arena.budgets.maxDepth ||
      arena.budgets.payloadRemaining <= 0
    ) {
      emitDomainEvent(arena.eventBuffer, {
        actorId: owner.actorId,
        castId: owner.castId,
        depth: owner.depth + 1,
        kind: "budget-exhausted",
        origin: { ...exp.position },
        originEntityKind: "projectile",
        rejectedReason:
          owner.depth + 1 > arena.budgets.maxDepth
            ? "max-depth-exceeded"
            : "payload-budget-exhausted",
        tags: ["proj-behavior:delayed-explosion"],
        team: "player",
      });
      continue;
    }
    arena.budgets.payloadRemaining -= 1;
    pushVisualCue(
      arena.visualCues,
      arena.nextCueRef,
      arena.budgets.maxVisualCues,
      {
        color: "#f97316",
        durationSeconds: 0.4,
        kind: "aftershock-ring",
        label: "Explosion",
        layer: "hit",
        origin: { ...exp.position },
        radius: exp.radius,
        remainingSeconds: 0.4,
      },
    );
    const hitIds = arena.enemies
      .filter((e) => {
        const arch = ENEMY_ARCHETYPES[e.kind];
        return (
          Math.hypot(
            e.position.x - exp.position.x,
            e.position.y - exp.position.y,
          ) <=
          exp.radius + arch.radius * (e.isAlpha ? 1.28 : 1)
        );
      })
      .map((e) => e.id);
    for (const enemyId of hitIds) {
      const target = arena.enemies.find((e) => e.id === enemyId);
      const dx = (target?.position.x ?? exp.position.x) - exp.position.x;
      const dy = (target?.position.y ?? exp.position.y) - exp.position.y;
      const dist = Math.hypot(dx, dy);
      const knockbackDir =
        dist > 0.01 ? { x: dx / dist, y: dy / dist } : { x: 1, y: 0 };
      const expStatuses: ExtendedStatusId[] = [
        ...owner.statuses,
        ...(exp.statusEffects ?? []).map(
          (s) => s.kind as unknown as ExtendedStatusId,
        ),
      ];
      resolveAuthoritativeEnemyHit(arena, {
        actorId: owner.actorId,
        castId: owner.castId,
        critChance: 0,
        critMultiplier: 1,
        depth: owner.depth + 1,
        impactStatuses: expStatuses,
        impactStatusSpecs: owner.statusSpecs,
        knockbackDir,
        knockbackDist: exp.knockbackDist ?? 0.45,
        origin: { ...exp.position },
        originEntityKind: "projectile",
        rawDamage: dmg,
        resolveCollision,
        rng,
        tags: ["proj-behavior:delayed-explosion"],
        targetEnemyId: enemyId,
        team: "player",
      });
    }
  }

  // Satellite hits
  for (const sat of rangedStep.satelliteHits ?? []) {
    const actorId = sat.ownerActorId ?? "player";
    const castId = sat.castId ?? "ranged-sat";
    pushVisualCue(
      arena.visualCues,
      arena.nextCueRef,
      arena.budgets.maxVisualCues,
      {
        color: "#a78bfa",
        durationSeconds: 0.22,
        kind: "reaction-pop",
        layer: "hit",
        origin: { ...sat.orbPosition },
        radius: 0.45,
        remainingSeconds: 0.22,
      },
    );
    resolveAuthoritativeEnemyHit(arena, {
      actorId,
      castId,
      critChance: 0,
      critMultiplier: 1,
      depth: 1,
      impactStatuses: [],
      knockbackDir: { x: 1, y: 0 },
      knockbackDist: 0.15,
      origin: { ...sat.orbPosition },
      originEntityKind: "projectile",
      rawDamage: Math.max(1, Math.round(sat.damage)),
      resolveCollision,
      rng,
      tags: ["proj-behavior:satellite"],
      targetEnemyId: sat.enemyId,
      team: "player",
    });
  }

  // Lingering ticks
  for (const linger of rangedStep.lingerTicks ?? []) {
    const rt = runtime.projectileRuntime[linger.projectileId];
    const actorId = rt?.ownerActorId ?? "player";
    const castId = rt?.castId ?? "ranged-linger";
    const depth = rt?.depth ?? 0;
    const hitIds = arena.enemies
      .filter((e) => {
        const arch = ENEMY_ARCHETYPES[e.kind];
        return (
          Math.hypot(
            e.position.x - linger.position.x,
            e.position.y - linger.position.y,
          ) <=
          linger.radius + arch.radius * (e.isAlpha ? 1.28 : 1)
        );
      })
      .map((e) => e.id);
    for (const enemyId of hitIds) {
      resolveAuthoritativeEnemyHit(arena, {
        actorId,
        castId,
        critChance: 0,
        critMultiplier: 1,
        depth: depth + 1,
        impactStatuses: rt?.orderedStatuses ?? [],
        impactStatusSpecs: rt?.orderedStatusSpecs ?? [],
        knockbackDir: { x: 0, y: 0 },
        knockbackDist: 0,
        origin: { ...linger.position },
        originEntityKind: "projectile",
        rawDamage: Math.max(1, Math.round(linger.damage)),
        resolveCollision,
        rng,
        tags: ["proj-behavior:lingering"],
        targetEnemyId: enemyId,
        team: "player",
      });
    }
  }

  // Trail emissions -> visual cues
  for (const trail of rangedStep.trails ?? []) {
    pushVisualCue(
      arena.visualCues,
      arena.nextCueRef,
      arena.budgets.maxVisualCues,
      {
        color:
          trail.hazardKind === "frost"
            ? "#38bdf8"
            : trail.hazardKind === "poison"
              ? "#84cc16"
              : "#f97316",
        durationSeconds: 0.75,
        kind: "trail-segment",
        layer: "trail",
        origin: { ...trail.position },
        radius: Math.max(0.25, trail.radius),
        remainingSeconds: 0.75,
      },
    );
  }

  // Payload activations -> emit events & apply status/damage bursts
  for (const act of rangedStep.payloadActivations ?? []) {
    if (
      act.depth > arena.budgets.maxDepth ||
      arena.budgets.payloadRemaining <= 0
    ) {
      emitDomainEvent(arena.eventBuffer, {
        actorId: act.ownerActorId ?? "player",
        castId: act.castId ?? "payload",
        depth: act.depth,
        kind: "budget-exhausted",
        origin: { ...act.position },
        originEntityKind: "projectile",
        rejectedReason:
          act.depth > arena.budgets.maxDepth
            ? "max-depth-exceeded"
            : "payload-budget-exhausted",
        tags: ["proj-behavior:payload", act.hook],
        team: "player",
      });
      continue;
    }
    arena.budgets.payloadRemaining -= 1;
    emitDomainEvent(arena.eventBuffer, {
      actorId: act.ownerActorId ?? "player",
      castId: act.castId ?? "payload",
      depth: act.depth,
      kind: "trigger-fired",
      origin: { ...act.position },
      originEntityKind: "projectile",
      tags: ["proj-behavior:payload", act.hook, act.effectId],
      team: "player",
    });
    const statusMap: Record<string, ExtendedStatusId> = {
      "ember-burst": "burn",
      "frost-nova": "chill",
      "poison-cloud": "poison",
      "spark-arc": "shock",
    };
    const payloadStatus = statusMap[act.effectId];
    const hitIds = arena.enemies
      .filter(
        (e) =>
          Math.hypot(
            e.position.x - act.position.x,
            e.position.y - act.position.y,
          ) <= Math.max(0.5, act.radius),
      )
      .map((e) => e.id);
    for (const enemyId of hitIds) {
      resolveAuthoritativeEnemyHit(arena, {
        actorId: act.ownerActorId ?? "player",
        castId: act.castId ?? "payload",
        critChance: 0,
        critMultiplier: 1,
        depth: act.depth,
        impactStatuses: payloadStatus ? [payloadStatus] : [],
        knockbackDir: { x: 1, y: 0 },
        knockbackDist: 0.25,
        origin: { ...act.position },
        originEntityKind: "projectile",
        rawDamage: Math.max(4, Math.round(10 * act.damageRatio)),
        resolveCollision,
        rng,
        tags: ["proj-behavior:payload", act.effectId],
        targetEnemyId: enemyId,
        team: "player",
      });
    }
  }

  // Forward exhausted diagnostics from stepPlayerProjectiles
  const exhausted = rangedStep.payloadBudgetExhaustedCount ?? 0;
  for (let i = 0; i < exhausted; i += 1) {
    emitDomainEvent(arena.eventBuffer, {
      actorId: "player",
      castId: "payload",
      depth: arena.budgets.maxDepth,
      kind: "budget-exhausted",
      origin: { x: 0, y: 0 },
      originEntityKind: "projectile",
      rejectedReason: "payload-budget-exhausted",
      tags: ["proj-behavior:payload"],
      team: "player",
    });
  }

  return {
    interceptedEnemyProjectileIds: [
      ...(rangedStep.interceptedEnemyProjectileIds ?? []),
    ],
  };
}

/**
 * Checks whether a recipe uses any extended B2 melee behavior beyond the
 * first-slice trio (`launch`, `ground-bounce`, `aftershock`).
 */
export function hasExtendedMeleeBehaviors(
  behaviors: readonly ExtendedMeleeBehavior[],
): boolean {
  return behaviors.some(
    (b) =>
      b.kind !== "launch" &&
      b.kind !== "ground-bounce" &&
      b.kind !== "aftershock",
  );
}

/**
 * Executes a melee recipe containing any of the 14 B2 `melee-behavior:*`
 * mechanics via `executeExtendedMeleeStrike`, keeping `PowerLabRuntimeState`
 * synchronized with `ExtendedMeleeRuntimeState`.
 */
export function executeExtendedMeleeViaLane(
  arena: WorkingCombatArena,
  runtime: PowerLabRuntimeState,
  input: {
    actorId: string;
    aimDir: GridPoint;
    baseDamage: number;
    baseReach: number;
    behaviors: readonly ExtendedMeleeBehavior[];
    castId: string;
    chargeRatio: number;
    impactStatuses: readonly ExtendedStatusId[];
    playerPos: GridPoint;
    rng: SeededRng;
    spec: MeleeSkillSpec;
    world: WorldCollisionAdapter;
  },
): {
  channelingMelee: PowerLabRuntimeState["channelingMelee"];
  meleeShockwaves: NonNullable<PowerLabRuntimeState["meleeShockwaves"]>;
  scheduledMeleeStrikes: PowerLabRuntimeState["scheduledMeleeStrikes"];
} {
  let meleeRt: ExtendedMeleeRuntimeState = {
    ...createInitialExtendedMeleeRuntime(),
    channeling: runtime.channelingMelee,
    shockwaves: [...(runtime.meleeShockwaves ?? [])],
  };
  if (input.behaviors.some((b) => b.kind === "channeling")) {
    meleeRt = startMeleeChannel(meleeRt);
  }
  const res = executeExtendedMeleeStrike(arena, meleeRt, {
    actorId: input.actorId,
    aimDir: input.aimDir,
    attackerPos: input.playerPos,
    attackerVelocity: { x: 0, y: 0 },
    baseDamage: input.baseDamage,
    baseReach: input.baseReach,
    behaviors: input.behaviors,
    castId: input.castId,
    chargeRatio: input.chargeRatio,
    depth: 0,
    impactStatuses: input.impactStatuses,
    rng: input.rng,
    spec: input.spec,
    world: input.world,
  });

  const extraScheduled: PowerLabRuntimeState["scheduledMeleeStrikes"] = [
    ...runtime.scheduledMeleeStrikes,
    ...res.meleeRuntime.scheduledStrikes.map((s) => ({
      actorId: s.snapshot.actorId,
      baseDamage: s.snapshot.baseDamage,
      castId: s.snapshot.castId,
      damageRatio: s.damageRatio,
      delayRemainingSeconds: s.delayRemainingSeconds,
      depth: s.snapshot.depth,
      id: s.id,
      kind: s.kind,
      position: { ...s.position },
      radius: s.radius,
      statuses: [...input.impactStatuses],
    })),
  ];

  return {
    channelingMelee: res.meleeRuntime.channeling,
    meleeShockwaves: res.meleeRuntime.shockwaves,
    scheduledMeleeStrikes: extraScheduled,
  };
}

/**
 * Steps active B2 melee channel state and traveling shockwaves inside `stepPowerLabTick`.
 */
export function stepExtendedMeleeForTick(
  arena: WorkingCombatArena,
  runtime: PowerLabRuntimeState,
  playerPos: GridPoint,
  dtSeconds: number,
  rng: SeededRng,
  world: WorldCollisionAdapter,
  availableMana: number,
): {
  manaSpent: number;
  channelingMelee: PowerLabRuntimeState["channelingMelee"];
  meleeShockwaves: NonNullable<PowerLabRuntimeState["meleeShockwaves"]>;
} {
  let meleeRt: ExtendedMeleeRuntimeState = {
    ...createInitialExtendedMeleeRuntime(),
    channeling: runtime.channelingMelee,
    shockwaves: [...(runtime.meleeShockwaves ?? [])],
  };
  let manaSpent = 0;
  if (meleeRt.channeling.active && runtime.channelConfig) {
    const chanRes = stepMeleeChannel(
      arena,
      meleeRt,
      "player",
      playerPos,
      availableMana,
      dtSeconds,
      runtime.channelConfig,
      {},
      "channel-tick",
    );
    meleeRt = chanRes.meleeRuntime;
    manaSpent = chanRes.manaSpent;
    if (chanRes.tickFired) {
      const rawAim = runtime.channelAimDir ?? { x: 1, y: 0 };
      const aimLen = Math.hypot(rawAim.x, rawAim.y) || 1;
      const aimX = rawAim.x / aimLen;
      const aimY = rawAim.y / aimLen;
      const aimAngle = Math.atan2(aimY, aimX);
      const reach = Math.max(1.8, runtime.channelReach ?? 2.5);

      arena.activeEffects.push({
        affinity: null,
        angle: aimAngle,
        color: runtime.channelColor ?? "#f59e0b",
        durationSeconds: Math.min(
          0.22,
          Math.max(0.14, runtime.channelConfig.tickIntervalSeconds * 0.9),
        ),
        id: `channel-slash-${arena.nextEffectIdRef.value++}`,
        kind: "slash",
        origin: { ...playerPos },
        radius: reach,
        remainingSeconds: Math.min(
          0.22,
          Math.max(0.14, runtime.channelConfig.tickIntervalSeconds * 0.9),
        ),
        sweepDirection:
          Math.floor(
            meleeRt.channeling.elapsedSeconds /
              Math.max(0.08, runtime.channelConfig.tickIntervalSeconds),
          ) %
            2 ===
          0
            ? 1
            : -1,
        weaponKind: runtime.channelWeaponKind ?? "punch",
      });

      for (const enemy of [...arena.enemies]) {
        const dx = enemy.position.x - playerPos.x;
        const dy = enemy.position.y - playerPos.y;
        const dist = Math.hypot(dx, dy);
        if (dist > reach + 0.55) continue;
        // Directional check along aimed vector (still hits enemies overlapping player).
        if (dist > 1.15) {
          const forwardDot = (dx * aimX + dy * aimY) / dist;
          if (forwardDot < 0.2) continue;
        }
        resolveAuthoritativeEnemyHit(arena, {
          actorId: "player",
          castId: "channel-tick",
          critChance: 0,
          critMultiplier: 1,
          depth: 0,
          impactStatuses: [],
          knockbackDir: { x: aimX, y: aimY },
          knockbackDist: 0.2,
          origin: playerPos,
          originEntityKind: "player",
          rawDamage: runtime.channelDamage ?? 1,
          resolveCollision: world.resolveCollision,
          rng,
          tags: ["channel"],
          targetEnemyId: enemy.id,
          team: "player",
        });
      }
    }
  }
  const stepped = stepExtendedMeleeRuntime(
    arena,
    meleeRt,
    dtSeconds,
    rng,
    world,
  );
  return {
    channelingMelee: stepped.meleeRuntime.channeling,
    manaSpent,
    meleeShockwaves: stepped.meleeRuntime.shockwaves,
  };
}

/**
 * Spawns recipe-authored B4 `SpatialEntity` constructs up to
 * `budgets.maxSpatialEntities` (`32`).
 */
export function spawnRecipeSpatialEntities(
  runtime: PowerLabRuntimeState,
  compiled: CompiledPowerStats,
  origin: GridPoint,
  aimDir: GridPoint,
  castId: string,
  budgets: TickActivationBudgets,
  eventBuffer: DomainEventBuffer,
): {
  nextCueCounter: number;
  spatialEntities: PowerLabRuntimeState["spatialEntities"];
  visualCues: PowerLabRuntimeState["visualCues"];
} {
  if (compiled.spatialEntities.length === 0) {
    return {
      nextCueCounter: runtime.nextCueCounter,
      spatialEntities: runtime.spatialEntities,
      visualCues: runtime.visualCues,
    };
  }
  const next = [...runtime.spatialEntities];
  const nextCues = [...runtime.visualCues];
  const nextCueRef = { value: runtime.nextCueCounter };
  const normalizedAim = normalizePoint(aimDir);
  const configs = compiled.spatialEntityConfigs ?? [];

  for (let i = 0; i < compiled.spatialEntities.length; i += 1) {
    const kind = compiled.spatialEntities[i] as SpatialEntityKind;
    if (next.length >= budgets.maxSpatialEntities) {
      emitDomainEvent(eventBuffer, {
        actorId: "player",
        castId,
        depth: 0,
        kind: "budget-exhausted",
        origin: { ...origin },
        originEntityKind: "world",
        rejectedReason: "max-spatial-entities-exceeded",
        tags: [`spatial:${kind}`],
        team: "player",
      });
      break;
    }
    const cfgNode = configs[i]?.node;
    const radius =
      typeof cfgNode?.params.radius === "number"
        ? Math.max(0.5, cfgNode.params.radius)
        : undefined;
    const durationSeconds =
      typeof cfgNode?.params.durationSeconds === "number"
        ? Math.max(0.5, cfgNode.params.durationSeconds)
        : undefined;
    const fieldElement =
      typeof cfgNode?.params.fieldElement === "string"
        ? (cfgNode.params.fieldElement as ComboFieldElement)
        : compiled.spatialFieldElement;
    const placement = getConstructPlacement(
      kind,
      origin,
      normalizedAim,
      radius,
      i,
      compiled.spatialEntities.length,
    );
    const colorOverride =
      kind === "elemental-field"
        ? getElementalFieldColor(fieldElement)
        : undefined;
    const ent = createSpatialEntity(
      kind,
      `sp-${castId}-${i}`,
      placement.position,
      {
        anchorB: placement.anchorB,
        color: colorOverride,
        damage: Math.max(4, Math.round(compiled.modifiedDamage * 0.6)),
        durationSeconds,
        fieldElement,
        radius,
        velocity: placement.velocity,
      },
    );
    next.push(ent);
    pushVisualCue(nextCues, nextCueRef, budgets.maxVisualCues, {
      color: ent.color,
      durationSeconds: 0.45,
      kind: "field-ring",
      label: kind,
      layer: "cast",
      origin: { ...ent.position },
      radius: Math.min(2.2, ent.radius),
      remainingSeconds: 0.45,
    });
  }

  return {
    nextCueCounter: nextCueRef.value,
    spatialEntities: next,
    visualCues: nextCues,
  };
}

/**
 * Advances B4 spatial entities, turret shots, tether damage, tripwires,
 * expiration bursts, totem pulses, sanctuary heals, and projectile field combos.
 */
export function stepSpatialIntegration(
  arena: WorkingCombatArena,
  runtime: PowerLabRuntimeState,
  playerPos: GridPoint,
  dtSeconds: number,
  world: WorldCollisionAdapter,
  rng: SeededRng,
  dodging = false,
): {
  playerHealAmount: number;
  playerShieldAmount: number;
  spatialEntities: PowerLabRuntimeState["spatialEntities"];
  spatialRuntimeState: NonNullable<PowerLabRuntimeState["spatialRuntimeState"]>;
} {
  const spRt = runtime.spatialRuntimeState ?? createSpatialRuntimeState();
  if (runtime.spatialEntities.length === 0) {
    return {
      playerHealAmount: 0,
      playerShieldAmount: 0,
      spatialEntities: runtime.spatialEntities,
      spatialRuntimeState: spRt,
    };
  }

  const actors: SpatialActorSnapshot[] = [
    {
      id: "player",
      position: playerPos,
      radius: 0.45,
      team: "player",
    },
    ...arena.enemies.map((e) => ({
      hp: e.health,
      id: e.id,
      maxHp: e.maxHealth,
      position: e.position,
      radius: ENEMY_ARCHETYPES[e.kind].radius * (e.isAlpha ? 1.28 : 1),
      team: "enemy" as const,
    })),
  ];

  const stepped = stepSpatialEntitiesWithCollisions(
    runtime.spatialEntities,
    actors,
    dtSeconds,
    spRt,
    world,
  );
  // Apply spatial actor displacements (gravity-well/black-hole pulls, temp-wall blocks, portal warps).
  const movedById = new Map(
    stepped.actors
      .filter((a) => a.team === "enemy")
      .map((a) => [a.id, a.position]),
  );
  if (movedById.size > 0) {
    for (let i = 0; i < arena.enemies.length; i += 1) {
      const enemy = arena.enemies[i];
      if (!enemy) continue;
      const moved = movedById.get(enemy.id);
      if (!moved) continue;
      if (moved.x !== enemy.position.x || moved.y !== enemy.position.y) {
        arena.enemies[i] = { ...enemy, position: { ...moved } };
      }
    }
  }
  let playerHealAmount = 0;
  let playerShieldAmount = 0;

  for (const cue of stepped.visualCues) {
    pushVisualCue(
      arena.visualCues,
      arena.nextCueRef,
      arena.budgets.maxVisualCues,
      cue,
    );
  }
  for (const ev of stepped.events) {
    emitDomainEvent(arena.eventBuffer, {
      actorId: "world",
      castId: "spatial-tick",
      depth: 1,
      kind: ev.kind,
      origin: { ...playerPos },
      originEntityKind: "field",
      tags: ev.tags,
      targetId: ev.targetId,
      team: "player",
    });
  }

  // Totem pulses
  for (const pulse of stepped.totemPulses) {
    for (const enemyId of pulse.hitEnemyIds) {
      resolveAuthoritativeEnemyHit(arena, {
        actorId: "world",
        castId: pulse.totemId,
        critChance: 0,
        critMultiplier: 1,
        depth: 1,
        impactStatuses: [],
        knockbackDir: { x: 0, y: 0 },
        knockbackDist: 0,
        origin: { ...pulse.position },
        originEntityKind: "field",
        rawDamage: Math.max(1, Math.round(pulse.damage)),
        resolveCollision: world.resolveCollision,
        rng,
        tags: ["spatial:totem"],
        targetEnemyId: enemyId,
        team: "player",
      });
    }
  }

  // Sanctuary heals & shields
  for (const heal of stepped.sanctuaryPulses) {
    if (heal.healedAllyIds.includes("player")) {
      playerHealAmount += heal.healAmount;
      playerShieldAmount += heal.shieldAmount;
    }
  }

  // Tether damage
  for (const td of stepped.tetherHits) {
    pushVisualCue(
      arena.visualCues,
      arena.nextCueRef,
      arena.budgets.maxVisualCues,
      {
        color: "#ec4899",
        durationSeconds: 0.25,
        kind: "reaction-pop",
        label: "ZAP",
        layer: "hit",
        origin: { ...td.point },
        radius: 0.55,
        remainingSeconds: 0.25,
      },
    );
    resolveAuthoritativeEnemyHit(arena, {
      actorId: "world",
      castId: td.tetherId,
      critChance: 0,
      critMultiplier: 1,
      depth: 1,
      impactStatuses: [],
      knockbackDir: { x: 0, y: 0 },
      knockbackDist: 0,
      origin: { ...td.point },
      originEntityKind: "field",
      rawDamage: Math.max(1, Math.round(td.damage)),
      resolveCollision: world.resolveCollision,
      rng,
      tags: ["spatial:tether"],
      targetEnemyId: td.targetId,
      team: "player",
    });
  }

  // Tripwire triggers
  for (const tw of stepped.tripwireTriggers) {
    pushVisualCue(
      arena.visualCues,
      arena.nextCueRef,
      arena.budgets.maxVisualCues,
      {
        color: "#ef4444",
        durationSeconds: 0.4,
        kind: "reaction-pop",
        label: "SNARED!",
        layer: "hit",
        origin: { ...tw.crossingPoint },
        radius: 0.85,
        remainingSeconds: 0.4,
      },
    );
    resolveAuthoritativeEnemyHit(arena, {
      actorId: "world",
      castId: tw.tripwireId,
      critChance: 0,
      critMultiplier: 1,
      depth: 1,
      impactStatuses: ["root"],
      knockbackDir: { x: 0, y: 0 },
      knockbackDist: 0,
      origin: { ...tw.crossingPoint },
      originEntityKind: "field",
      rawDamage: Math.max(1, Math.round(tw.damage)),
      resolveCollision: world.resolveCollision,
      rng,
      tags: ["spatial:tripwire"],
      targetEnemyId: tw.entityId,
      team: "player",
    });
  }

  // Expiration bursts (black-hole / decoy)
  for (const burst of stepped.expirationBursts) {
    const hitIds = arena.enemies
      .filter((e) => {
        const enemyRadius =
          ENEMY_ARCHETYPES[e.kind].radius * (e.isAlpha ? 1.28 : 1);
        return (
          Math.hypot(
            e.position.x - burst.position.x,
            e.position.y - burst.position.y,
          ) <=
          burst.radius + enemyRadius
        );
      })
      .map((e) => e.id);
    for (const enemyId of hitIds) {
      resolveAuthoritativeEnemyHit(arena, {
        actorId: "world",
        castId: burst.id,
        critChance: 0,
        critMultiplier: 1,
        depth: 1,
        impactStatuses: [],
        knockbackDir: { x: 1, y: 0 },
        knockbackDist: 0.4,
        origin: { ...burst.position },
        originEntityKind: "field",
        rawDamage: Math.max(1, Math.round(burst.damage)),
        resolveCollision: world.resolveCollision,
        rng,
        tags: [`spatial:${burst.kind}`, "expiration-burst"],
        targetEnemyId: enemyId,
        team: "player",
      });
    }
  }

  // Only an actual swing or a new dodge crossing may activate an elemental field.
  const melee = runtime.pendingCopies?.some(
    (action) => action.kind === "melee",
  );
  for (const ent of stepped.entities) {
    if (ent.kind !== "elemental-field" || !ent.fieldElement) continue;
    const inside =
      Math.hypot(playerPos.x - ent.position.x, playerPos.y - ent.position.y) <=
      ent.radius;
    const prev = runtime.previousPosition ?? playerPos;
    const crossed =
      dodging &&
      inside &&
      (!runtime.dashActive ||
        Math.hypot(prev.x - ent.position.x, prev.y - ent.position.y) >
          ent.radius);
    if (!crossed && (!melee || !inside)) continue;
    const action = crossed ? "dodge" : "melee";
    const comboRes = executeFieldComboOutcome(ent.fieldElement, action, {
      actorId: "world",
      baseDamage: Math.max(1, ent.damage ?? 6),
      position: ent.position,
      targets: arena.enemies
        .filter(
          (e) =>
            Math.hypot(
              e.position.x - ent.position.x,
              e.position.y - ent.position.y,
            ) <= ent.radius,
        )
        .map((e) => ({ id: e.id, position: e.position, team: "enemy" })),
    });
    playerHealAmount += comboRes.healApplied;
    for (const enemyId of comboRes.statusTargetIds) {
      if (!comboRes.appliedStatus) continue;
      resolveAuthoritativeEnemyHit(arena, {
        actorId: "world",
        castId: ent.id,
        critChance: 0,
        critMultiplier: 1,
        depth: 1,
        impactStatuses: [comboRes.appliedStatus as ExtendedStatusId],
        knockbackDir: { x: 0, y: 0 },
        knockbackDist: 0,
        origin: { ...ent.position },
        originEntityKind: "field",
        rawDamage: 1,
        resolveCollision: world.resolveCollision,
        rng,
        tags: [`field-combo:${ent.fieldElement}:${action}`],
        targetEnemyId: enemyId,
        team: "player",
      });
    }
  }

  // Turret shots apply immediate line hits along firing direction
  for (const shot of stepped.turretShots) {
    if (shot.targetEnemyId) {
      resolveAuthoritativeEnemyHit(arena, {
        actorId: "world",
        castId: shot.turretId,
        critChance: 0,
        critMultiplier: 1,
        depth: 1,
        impactStatuses: [],
        knockbackDir: shot.direction,
        knockbackDist: 0.2,
        origin: { ...shot.origin },
        originEntityKind: "construct",
        rawDamage: Math.max(1, Math.round(shot.damage)),
        resolveCollision: world.resolveCollision,
        rng,
        tags: ["spatial:turret"],
        targetEnemyId: shot.targetEnemyId,
        team: "player",
      });
    }
  }

  return {
    playerHealAmount,
    playerShieldAmount,
    spatialEntities: stepped.entities,
    spatialRuntimeState: stepped.state,
  };
}

/**
 * Executes `"area"` delivery recipe via authoritative hit resolver.
 */
export function executeAreaDelivery(
  arena: WorkingCombatArena,
  compiled: CompiledPowerStats,
  recipe: PowerRecipe,
  actorId: string,
  playerPos: GridPoint,
  resolveCollision: (point: GridPoint) => GridPoint,
  rng: SeededRng,
  castId: string,
): void {
  const radius = Math.max(
    0.5,
    compiled.radius || recipe.geometry.radius || 2.5,
  );
  pushVisualCue(
    arena.visualCues,
    arena.nextCueRef,
    arena.budgets.maxVisualCues,
    {
      color: recipe.presentation.accentColor,
      durationSeconds: 0.42,
      kind: "field-ring",
      label: recipe.name,
      layer: "hit",
      origin: { ...playerPos },
      radius,
      remainingSeconds: 0.42,
    },
  );
  arena.activeEffects.push({
    affinity: null,
    angle: 0,
    color: recipe.presentation.accentColor,
    durationSeconds: 0.32,
    id: `area-${arena.nextEffectIdRef.value}`,
    kind: "nova",
    origin: { ...playerPos },
    radius,
    remainingSeconds: 0.32,
  });
  arena.nextEffectIdRef.value += 1;

  const targetIds = arena.enemies
    .filter((enemy) => {
      const arch = ENEMY_ARCHETYPES[enemy.kind];
      return (
        Math.hypot(
          enemy.position.x - playerPos.x,
          enemy.position.y - playerPos.y,
        ) <=
        radius + arch.radius * (enemy.isAlpha ? 1.28 : 1)
      );
    })
    .map((e) => e.id);

  for (const targetEnemyId of targetIds) {
    const enemy = arena.enemies.find((e) => e.id === targetEnemyId);
    const dx = enemy ? enemy.position.x - playerPos.x : 1;
    const dy = enemy ? enemy.position.y - playerPos.y : 0;
    const len = Math.hypot(dx, dy) || 1;
    resolveAuthoritativeEnemyHit(arena, {
      actorId,
      castId,
      critChance: compiled.critChance,
      critMultiplier: compiled.critMultiplier,
      depth: 0,
      impactStatuses: compiled.orderedImpactStatuses,
      impactStatusSpecs: compiled.orderedImpactStatusSpecs,
      knockbackDir: { x: dx / len, y: dy / len },
      knockbackDist: 0.55,
      origin: { ...playerPos },
      originEntityKind: "player",
      rawDamage: compiled.modifiedDamage,
      resolveCollision,
      rng,
      tags: ["area", ...recipe.tags],
      targetEnemyId,
      team: "player",
    });
  }
}

/** Duration of a continuously refreshed sustained-beam visual cue (steady alpha while active, smooth fade on end). */
const LIVE_BEAM_CUE_DURATION_SECONDS = 0.14;

/**
 * Replaces the live visual cue segments for a sustained beam at `elapsedSeconds`
 * so continuous, sweeping, and ramping beams stay solid and smoothly animated
 * every frame without strobing or overlapping ghost rays.
 */
function replaceLiveBeamVisuals(
  arena: WorkingCombatArena,
  spatialEntities: PowerLabRuntimeState["spatialEntities"],
  params: {
    aimDir: GridPoint;
    beamId: string;
    chargeRatio?: number;
    color: string;
    elapsedSeconds: number;
    origin: GridPoint;
    recipeName: string;
    spec: BeamSkillSpec;
    world: WorldCollisionAdapter;
  },
): void {
  const prefix = getLiveBeamCuePrefix(params.beamId);
  for (let i = arena.visualCues.length - 1; i >= 0; i -= 1) {
    if (arena.visualCues[i]?.id.startsWith(prefix)) {
      arena.visualCues.splice(i, 1);
    }
  }

  const ramp = evaluateBeamRamp(params.spec, params.elapsedSeconds);
  const effectiveLength = Math.max(1, params.spec.baseLength);
  const effectiveWidth = Math.max(
    0.35,
    params.spec.baseWidth * ramp.widthMultiplier,
  );
  const intensity = Math.max(
    params.chargeRatio ?? 0,
    params.spec.rampDamageMultiplierMax > 1 ||
      params.spec.rampWidthMultiplierMax > 1
      ? ramp.progress
      : 0,
  );
  const rayDirections = computeBeamRayDirections(
    params.aimDir,
    params.spec,
    params.elapsedSeconds,
  );
  const segColor =
    intensity >= 0.99 && (params.chargeRatio ?? 0) >= 0.99
      ? "#facc15"
      : params.color;

  let segIdx = 0;
  for (const rayDir of rayDirections) {
    let segOrigin: GridPoint = { ...params.origin };
    let segDir: GridPoint = normalizePoint(rayDir);
    let remainingLength = effectiveLength;
    let bounceIndex = 0;

    while (
      bounceIndex <= params.spec.maxWallReflections &&
      remainingLength > 0.2
    ) {
      const res = resolveBeamHits(
        {
          color: segColor,
          direction: segDir,
          durationSeconds: LIVE_BEAM_CUE_DURATION_SECONDS,
          length: remainingLength,
          origin: segOrigin,
          width: effectiveWidth,
        },
        [],
        spatialEntities,
        params.world,
      );

      if (arena.visualCues.length >= arena.budgets.maxVisualCues) {
        arena.visualCues.shift();
      }
      arena.visualCues.push({
        color: segColor,
        durationSeconds: LIVE_BEAM_CUE_DURATION_SECONDS,
        id: `${prefix}${segIdx}`,
        kind: "beam",
        label: params.recipeName,
        layer: "travel",
        origin: { ...res.beam.origin },
        progress: intensity > 0 ? intensity : undefined,
        radius: res.beam.visualCue.radius,
        remainingSeconds: LIVE_BEAM_CUE_DURATION_SECONDS,
        target: { ...res.beam.end },
      });
      segIdx += 1;

      if (!res.beam.reflectedDirection) break;
      remainingLength -= res.beam.length;
      segOrigin = {
        x: res.beam.end.x + res.beam.reflectedDirection.x * 0.08,
        y: res.beam.end.y + res.beam.reflectedDirection.y * 0.08,
      };
      segDir = res.beam.reflectedDirection;
      bounceIndex += 1;
    }
  }
}

/**
 * Fires one synchronized volley of beam rays (with reflective-wall bounces,
 * ramp-scaled width/damage, ordered impact statuses, and optional Static Chain arcs).
 */
function fireBeamVolley(
  arena: WorkingCombatArena,
  spatialEntities: PowerLabRuntimeState["spatialEntities"],
  params: {
    actorId: string;
    aimDir: GridPoint;
    baseDamage: number;
    beamId?: string;
    castId: string;
    chargeRatio?: number;
    color: string;
    critChance: number;
    critMultiplier: number;
    elapsedSeconds: number;
    impactStatusSpecs?: CompiledPowerStatusSpec[];
    impactStatuses: ExtendedStatusId[];
    origin: GridPoint;
    recipeName: string;
    rng: SeededRng;
    spec: BeamSkillSpec;
    tags: string[];
    world: WorldCollisionAdapter;
  },
): void {
  const ramp = evaluateBeamRamp(params.spec, params.elapsedSeconds);
  const effectiveLength = Math.max(1, params.spec.baseLength);
  const effectiveWidth = Math.max(
    0.35,
    params.spec.baseWidth * ramp.widthMultiplier,
  );
  const effectiveDamage = Math.max(
    1,
    Math.round(params.baseDamage * ramp.damageMultiplier),
  );
  const intensity = Math.max(
    params.chargeRatio ?? 0,
    params.spec.rampDamageMultiplierMax > 1 ||
      params.spec.rampWidthMultiplierMax > 1
      ? ramp.progress
      : 0,
  );
  const rayDirections = computeBeamRayDirections(
    params.aimDir,
    params.spec,
    params.elapsedSeconds,
  );
  const hitThisVolley = new Set<string>();
  const beamCueDuration = Math.max(0.28, params.spec.durationSeconds);

  for (const rayDir of rayDirections) {
    let segOrigin: GridPoint = { ...params.origin };
    let segDir: GridPoint = normalizePoint(rayDir);
    let remainingLength = effectiveLength;
    let bounceIndex = 0;

    while (
      bounceIndex <= params.spec.maxWallReflections &&
      remainingLength > 0.2
    ) {
      const segDamage = Math.max(
        1,
        Math.round(
          effectiveDamage *
            (1 + params.spec.reflectionDamageBonus * bounceIndex),
        ),
      );
      const targets = arena.enemies.map((e) => ({
        id: e.id,
        position: e.position,
        radius: ENEMY_ARCHETYPES[e.kind].radius * (e.isAlpha ? 1.28 : 1),
      }));
      const res = resolveBeamHits(
        {
          color: params.color,
          direction: segDir,
          durationSeconds: beamCueDuration,
          length: remainingLength,
          origin: segOrigin,
          width: effectiveWidth,
        },
        targets,
        spatialEntities,
        params.world,
      );

      // Instant beams push fading cues directly; continuous beams refresh via `replaceLiveBeamVisuals`.
      if (!params.beamId) {
        // Guarantee visual half-width strictly matches the hit corridor (`res.beam.visualCue.radius`).
        pushVisualCue(
          arena.visualCues,
          arena.nextCueRef,
          arena.budgets.maxVisualCues,
          {
            color: (params.chargeRatio ?? 0) >= 0.99 ? "#facc15" : params.color,
            durationSeconds: beamCueDuration,
            kind: "beam",
            label: params.recipeName,
            layer: "travel",
            origin: { ...res.beam.origin },
            progress: intensity > 0 ? intensity : undefined,
            radius: res.beam.visualCue.radius,
            remainingSeconds: beamCueDuration,
            target: { ...res.beam.end },
          },
        );
      }

      for (const hit of res.hits) {
        hitThisVolley.add(hit.targetId);
        resolveAuthoritativeEnemyHit(arena, {
          actorId: params.actorId,
          castId: params.castId,
          critChance: params.critChance,
          critMultiplier: params.critMultiplier,
          depth: 0,
          impactStatuses: params.impactStatuses,
          impactStatusSpecs: params.impactStatusSpecs,
          knockbackDir: segDir,
          knockbackDist: params.spec.isContinuous ? 0.14 : 0.35,
          origin: { ...res.beam.origin },
          originEntityKind: "player",
          rawDamage: segDamage,
          resolveCollision: params.world.resolveCollision,
          rng: params.rng,
          tags: ["beam", ...params.tags],
          targetEnemyId: hit.targetId,
          team: "player",
        });

        // Static Chain (Echoes of Mystralia Static Spread): arc to nearby unhit foes
        if (params.spec.staticArcTargets > 0) {
          const hitEnemy = arena.enemies.find((e) => e.id === hit.targetId);
          if (!hitEnemy) continue;
          const arcCandidates = arena.enemies
            .filter(
              (cand) =>
                cand.id !== hit.targetId &&
                cand.health > 0 &&
                !hitThisVolley.has(cand.id),
            )
            .map((cand) => ({
              dist: Math.hypot(
                cand.position.x - hitEnemy.position.x,
                cand.position.y - hitEnemy.position.y,
              ),
              enemy: cand,
            }))
            .filter((entry) => entry.dist <= params.spec.staticArcRadius)
            .sort((a, b) => a.dist - b.dist)
            .slice(0, params.spec.staticArcTargets);

          for (const arc of arcCandidates) {
            hitThisVolley.add(arc.enemy.id);
            pushVisualCue(
              arena.visualCues,
              arena.nextCueRef,
              arena.budgets.maxVisualCues,
              {
                color: "#38bdf8",
                durationSeconds: 0.22,
                kind: "conduct-arc",
                label: "Static",
                layer: "status",
                origin: { ...hitEnemy.position },
                radius: 0.2,
                remainingSeconds: 0.22,
                target: { ...arc.enemy.position },
              },
            );
            resolveAuthoritativeEnemyHit(arena, {
              actorId: params.actorId,
              castId: params.castId,
              critChance: params.critChance,
              critMultiplier: params.critMultiplier,
              depth: 1,
              impactStatuses: params.impactStatuses,
              impactStatusSpecs: params.impactStatusSpecs,
              knockbackDir: normalizePoint({
                x: arc.enemy.position.x - hitEnemy.position.x,
                y: arc.enemy.position.y - hitEnemy.position.y,
              }),
              knockbackDist: 0.12,
              origin: { ...hitEnemy.position },
              originEntityKind: "player",
              rawDamage: Math.max(
                1,
                Math.round(segDamage * params.spec.staticArcDamageRatio),
              ),
              resolveCollision: params.world.resolveCollision,
              rng: params.rng,
              tags: ["beam", "static-arc", ...params.tags],
              targetEnemyId: arc.enemy.id,
              team: "player",
            });
          }
        }
      }

      if (!res.beam.reflectedDirection) break;
      remainingLength -= res.beam.length;
      segOrigin = {
        x: res.beam.end.x + res.beam.reflectedDirection.x * 0.08,
        y: res.beam.end.y + res.beam.reflectedDirection.y * 0.08,
      };
      segDir = res.beam.reflectedDirection;
      bounceIndex += 1;
    }
  }
}

/**
 * Executes `"beam"` delivery recipe via B4 `resolveBeamHits` line raycast with
 * Echoes of Mystralia-inspired foundations: continuous ticking, power-up ramp,
 * overflow burst, multi-beam cones, sweeping rotation, static chain arcs,
 * reflective-wall bounces, and hold-to-charge scaling.
 */
export function executeBeamDelivery(
  arena: WorkingCombatArena,
  runtime: PowerLabRuntimeState,
  compiled: CompiledPowerStats,
  recipe: PowerRecipe,
  actorId: string,
  playerPos: GridPoint,
  aimDir: GridPoint,
  world: WorldCollisionAdapter,
  rng: SeededRng,
  castId: string,
  chargeRatio = 0,
): ActiveBeamState[] {
  const dir = normalizePoint(aimDir);
  const baseLength = Math.max(
    1,
    recipe.geometry.range ||
      compiled.effectiveRange ||
      BASE_BEAM_SKILL_SPEC.baseLength,
  );
  const baseWidth = Math.max(
    0.35,
    recipe.geometry.radius || BASE_BEAM_SKILL_SPEC.baseWidth,
  );
  const composed = composeBeamSpec(
    { ...BASE_BEAM_SKILL_SPEC, baseLength, baseWidth },
    compiled.beamModifiers ?? [],
  );
  const charged = applyChargeToBeamSpec(
    composed,
    compiled.modifiedDamage,
    chargeRatio,
  );
  const spec = charged.spec;
  const tickDamage = charged.damage;
  const beamId = `beam-${castId}`;

  if (chargeRatio > 0.15) {
    const isFull = chargeRatio >= 0.99;
    pushVisualCue(
      arena.visualCues,
      arena.nextCueRef,
      arena.budgets.maxVisualCues,
      {
        color: isFull ? "#facc15" : recipe.presentation.accentColor,
        durationSeconds: isFull ? 0.42 : 0.3,
        kind: "aftershock-ring",
        label: isFull ? "FULL CHARGE!" : "Charged",
        layer: "hit",
        origin: { ...playerPos },
        progress: chargeRatio,
        radius: Math.max(1.2, spec.baseWidth * 1.45),
        remainingSeconds: isFull ? 0.42 : 0.3,
      },
    );
  }

  fireBeamVolley(arena, runtime.spatialEntities, {
    actorId,
    aimDir: dir,
    baseDamage: tickDamage,
    beamId: spec.isContinuous ? beamId : undefined,
    castId,
    chargeRatio,
    color: recipe.presentation.accentColor,
    critChance: compiled.critChance,
    critMultiplier: compiled.critMultiplier,
    elapsedSeconds: 0,
    impactStatuses: compiled.orderedImpactStatuses,
    impactStatusSpecs: compiled.orderedImpactStatusSpecs,
    origin: playerPos,
    recipeName: recipe.name,
    rng,
    spec,
    tags: recipe.tags,
    world,
  });

  const existing = runtime.activeBeams ?? [];
  if (!spec.isContinuous) {
    return existing;
  }

  replaceLiveBeamVisuals(arena, runtime.spatialEntities, {
    aimDir: dir,
    beamId,
    chargeRatio,
    color: recipe.presentation.accentColor,
    elapsedSeconds: 0,
    origin: playerPos,
    recipeName: recipe.name,
    spec,
    world,
  });

  const nextBeam: ActiveBeamState = {
    actorId,
    aimDir: dir,
    baseDamage: tickDamage,
    castId,
    color: chargeRatio >= 0.99 ? "#facc15" : recipe.presentation.accentColor,
    critChance: compiled.critChance,
    critMultiplier: compiled.critMultiplier,
    elapsedSeconds: 0,
    id: beamId,
    impactStatuses: compiled.orderedImpactStatuses,
    impactStatusSpecs: compiled.orderedImpactStatusSpecs,
    overflowConsumed: false,
    recipeId: recipe.id,
    recipeName: recipe.name,
    spec,
    tags: recipe.tags,
    tickAccumulator: 0,
  };
  return [...existing, nextBeam].slice(-MAX_ACTIVE_BEAMS);
}

/**
 * Advances all active sustained beams for one tick, following the caster,
 * sweeping/ramping over time, emitting chain lightning, and firing the radial
 * Overflow burst when a full beam cycle completes.
 */
export function stepActiveBeamsForTick(
  arena: WorkingCombatArena,
  runtime: PowerLabRuntimeState,
  playerPos: GridPoint,
  dtSeconds: number,
  world: WorldCollisionAdapter,
  rng: SeededRng,
): ActiveBeamState[] {
  const active = runtime.activeBeams ?? [];
  if (active.length === 0) return [];

  const surviving: ActiveBeamState[] = [];
  for (const beam of active) {
    const stepped = stepActiveBeamState(beam, dtSeconds);
    const activeElapsed = stepped.beam
      ? stepped.beam.elapsedSeconds
      : beam.spec.durationSeconds;

    if (stepped.tickFired) {
      fireBeamVolley(arena, runtime.spatialEntities, {
        actorId: beam.actorId,
        aimDir: beam.aimDir,
        baseDamage: beam.baseDamage,
        beamId: beam.id,
        castId: beam.castId,
        color: beam.color,
        critChance: beam.critChance,
        critMultiplier: beam.critMultiplier,
        elapsedSeconds: activeElapsed,
        impactStatuses: beam.impactStatuses,
        impactStatusSpecs: beam.impactStatusSpecs,
        origin: playerPos,
        recipeName: beam.recipeName,
        rng,
        spec: beam.spec,
        tags: beam.tags,
        world,
      });
    }

    if (stepped.beam) {
      replaceLiveBeamVisuals(arena, runtime.spatialEntities, {
        aimDir: beam.aimDir,
        beamId: beam.id,
        chargeRatio: beam.color === "#facc15" ? 1 : 0,
        color: beam.color,
        elapsedSeconds: activeElapsed,
        origin: playerPos,
        recipeName: beam.recipeName,
        spec: beam.spec,
        world,
      });
    }

    if (stepped.overflowTriggered) {
      const burstRadius = Math.max(1.5, beam.spec.overflowBurstRadius);
      const burstDamage = Math.max(
        1,
        Math.round(beam.baseDamage * beam.spec.overflowDamageMultiplier),
      );
      pushVisualCue(
        arena.visualCues,
        arena.nextCueRef,
        arena.budgets.maxVisualCues,
        {
          color: beam.color,
          durationSeconds: 0.55,
          kind: "aftershock-ring",
          label: "Overflow!",
          layer: "hit",
          origin: { ...playerPos },
          progress: 1,
          radius: burstRadius,
          remainingSeconds: 0.55,
        },
      );
      for (const enemy of arena.enemies) {
        if (enemy.health <= 0) continue;
        const enemyRadius =
          ENEMY_ARCHETYPES[enemy.kind].radius * (enemy.isAlpha ? 1.28 : 1);
        const dist = Math.hypot(
          enemy.position.x - playerPos.x,
          enemy.position.y - playerPos.y,
        );
        if (dist > burstRadius + enemyRadius) continue;
        resolveAuthoritativeEnemyHit(arena, {
          actorId: beam.actorId,
          castId: beam.castId,
          critChance: beam.critChance,
          critMultiplier: beam.critMultiplier,
          depth: 1,
          impactStatuses: beam.impactStatuses,
          impactStatusSpecs: beam.impactStatusSpecs,
          knockbackDir: normalizePoint({
            x: enemy.position.x - playerPos.x,
            y: enemy.position.y - playerPos.y,
          }),
          knockbackDist: 0.85,
          origin: { ...playerPos },
          originEntityKind: "player",
          rawDamage: burstDamage,
          resolveCollision: world.resolveCollision,
          rng,
          tags: ["beam", "overflow", ...beam.tags],
          targetEnemyId: enemy.id,
          team: "player",
        });
      }
    }

    if (stepped.beam) {
      surviving.push(stepped.beam);
    }
  }
  return surviving;
}

/**
 * Executes `"defense"` delivery recipe across all 12 defensive archetypes
 * (barrier, fortify, reflect-ward, parry-stance, heal, cleanse, invulnerability,
 * frost-armor, denial-wave, death-ward, evasion-veil, mana-shield).
 */
export function executeDefenseDelivery(
  gameplay: GameplayState,
  compiled: CompiledPowerStats,
  options?: {
    aimDir?: GridPoint;
    playerPos?: GridPoint;
    resolveCollision?: (point: GridPoint) => GridPoint;
  },
): {
  gameplay: GameplayState;
  playerHealAmount: number;
  visualCues: Array<Omit<PowerVisualCue, "id">>;
} {
  const mode = compiled.defenseMode ?? "barrier";
  const playerPos = options?.playerPos ?? { x: 0, y: 0 };
  const aimDir = options?.aimDir ?? { x: 1, y: 0 };
  const resolveCollision = options?.resolveCollision ?? ((p: GridPoint) => p);
  let playerHealAmount = 0;
  let nextBarrier = gameplay.playerBarrier;
  let nextDefense = gameplay.playerDefenseState;
  let nextEnemies = gameplay.enemies;
  let nextEnemyProjectiles = gameplay.projectiles;
  const visualCues: Array<Omit<PowerVisualCue, "id">> = [];

  if (mode === "heal") {
    playerHealAmount = Math.max(
      18,
      Math.round(25 + gameplay.stats.maxHealth * 0.2),
    );
    nextDefense = {
      ...nextDefense,
      regenPerSecond: Math.max(nextDefense.regenPerSecond, 6),
      regenRemainingSeconds: Math.max(nextDefense.regenRemainingSeconds, 4.0),
    };
    visualCues.push({
      color: "#22c55e",
      durationSeconds: 0.45,
      kind: "field-ring",
      label: `+${playerHealAmount} HP`,
      layer: "cast",
      origin: { ...playerPos },
      radius: 1.4,
      remainingSeconds: 0.45,
    });
  } else if (mode === "reflect" || mode === "reflect-ward") {
    nextDefense = {
      ...nextDefense,
      reflectDamageMultiplier: Math.max(
        nextDefense.reflectDamageMultiplier,
        1.5,
      ),
      reflectRemainingSeconds: Math.max(
        nextDefense.reflectRemainingSeconds,
        3.0,
      ),
    };
    visualCues.push({
      color: "#38bdf8",
      durationSeconds: 0.4,
      kind: "field-ring",
      label: "Reflect",
      layer: "cast",
      origin: { ...playerPos },
      radius: 1.6,
      remainingSeconds: 0.4,
    });
  } else if (mode === "fortify") {
    nextBarrier = {
      amount: Math.max(
        nextBarrier.amount,
        computeDefenseScaledBarrier(20, gameplay.stats),
      ),
      remainingSeconds: Math.max(nextBarrier.remainingSeconds, 4.0),
      thornsDamage: nextBarrier.thornsDamage,
    };
    nextDefense = {
      ...nextDefense,
      fortifyDamageReduction: Math.max(
        nextDefense.fortifyDamageReduction,
        0.45,
      ),
      fortifyRemainingSeconds: Math.max(
        nextDefense.fortifyRemainingSeconds,
        4.0,
      ),
    };
    visualCues.push({
      color: "#b45309",
      durationSeconds: 0.4,
      kind: "field-ring",
      label: "Fortify -45%",
      layer: "cast",
      origin: { ...playerPos },
      radius: 1.6,
      remainingSeconds: 0.4,
    });
  } else if (mode === "parry" || mode === "parry-stance") {
    nextDefense = {
      ...nextDefense,
      parryCounterDamageScale: Math.max(
        nextDefense.parryCounterDamageScale,
        1.5,
      ),
      parryManaRefund: Math.max(nextDefense.parryManaRefund, 15),
      parryRemainingSeconds: Math.max(nextDefense.parryRemainingSeconds, 1.2),
    };
    visualCues.push({
      color: "#facc15",
      durationSeconds: 0.35,
      kind: "field-ring",
      label: "Parry",
      layer: "cast",
      origin: { ...playerPos },
      radius: 1.35,
      remainingSeconds: 0.35,
    });
  } else if (mode === "cleanse") {
    playerHealAmount = 16;
    nextDefense = {
      ...nextDefense,
      ailmentImmuneRemainingSeconds: Math.max(
        nextDefense.ailmentImmuneRemainingSeconds ?? 0,
        3.0,
      ),
    };
    visualCues.push({
      color: "#6ee7b7",
      durationSeconds: 0.45,
      kind: "aftershock-ring",
      label: "CLEANSED!",
      layer: "cast",
      origin: { ...playerPos },
      radius: 2.0,
      remainingSeconds: 0.45,
    });
  } else if (mode === "invulnerability") {
    nextDefense = {
      ...nextDefense,
      invulnRemainingSeconds: Math.max(
        nextDefense.invulnRemainingSeconds ?? 0,
        1.8,
      ),
    };
    visualCues.push({
      color: "#facc15",
      durationSeconds: 0.5,
      kind: "aftershock-ring",
      label: "IMMUNE!",
      layer: "cast",
      origin: { ...playerPos },
      radius: 1.8,
      remainingSeconds: 0.5,
    });
  } else if (mode === "frost-armor") {
    nextBarrier = {
      amount: Math.max(
        nextBarrier.amount,
        computeDefenseScaledBarrier(25, gameplay.stats),
      ),
      remainingSeconds: Math.max(nextBarrier.remainingSeconds, 5.0),
      thornsDamage: nextBarrier.thornsDamage,
    };
    nextDefense = {
      ...nextDefense,
      fortifyDamageReduction: Math.max(
        nextDefense.fortifyDamageReduction,
        0.35,
      ),
      fortifyRemainingSeconds: Math.max(
        nextDefense.fortifyRemainingSeconds,
        5.0,
      ),
      frostArmorRemainingSeconds: Math.max(
        nextDefense.frostArmorRemainingSeconds ?? 0,
        5.0,
      ),
    };
    nextEnemies = gameplay.enemies.map((enemy) => {
      const dist = Math.hypot(
        enemy.position.x - playerPos.x,
        enemy.position.y - playerPos.y,
      );
      if (dist > 2.8) return enemy;
      return {
        ...enemy,
        chillRemainingSeconds: Math.max(enemy.chillRemainingSeconds, 3.0),
        hitFlashSeconds: Math.max(enemy.hitFlashSeconds, 0.14),
      };
    });
    visualCues.push({
      color: "#7dd3fc",
      durationSeconds: 0.45,
      kind: "aftershock-ring",
      label: "Ice Shield",
      layer: "cast",
      origin: { ...playerPos },
      radius: 2.8,
      remainingSeconds: 0.45,
    });
  } else if (mode === "denial-wave") {
    const waveRadius = 4.0;
    nextBarrier = {
      amount: Math.max(
        nextBarrier.amount,
        computeDefenseScaledBarrier(15, gameplay.stats),
      ),
      remainingSeconds: Math.max(nextBarrier.remainingSeconds, 3.0),
      thornsDamage: nextBarrier.thornsDamage,
    };
    nextEnemies = gameplay.enemies.map((enemy) => {
      const dx = enemy.position.x - playerPos.x;
      const dy = enemy.position.y - playerPos.y;
      const dist = Math.hypot(dx, dy);
      if (dist > waveRadius || dist < 1e-4) return enemy;
      const nx = dx / dist;
      const ny = dy / dist;
      const pushed = resolveCollision({
        x: enemy.position.x + nx * 2.6,
        y: enemy.position.y + ny * 2.6,
      });
      return {
        ...enemy,
        hitFlashSeconds: Math.max(enemy.hitFlashSeconds, 0.16),
        hitRecoilDir: { x: nx, y: ny },
        position: pushed,
      };
    });
    nextEnemyProjectiles = gameplay.projectiles.filter(
      (proj) =>
        Math.hypot(
          proj.position.x - playerPos.x,
          proj.position.y - playerPos.y,
        ) > waveRadius,
    );
    visualCues.push({
      color: "#06b6d4",
      durationSeconds: 0.5,
      kind: "aftershock-ring",
      label: "PUSHED!",
      layer: "cast",
      origin: { ...playerPos },
      radius: waveRadius,
      remainingSeconds: 0.5,
    });
  } else if (mode === "death-ward") {
    nextDefense = {
      ...nextDefense,
      deathWardRemainingSeconds: Math.max(
        nextDefense.deathWardRemainingSeconds ?? 0,
        8.0,
      ),
    };
    visualCues.push({
      color: "#c084fc",
      durationSeconds: 0.5,
      kind: "field-ring",
      label: "Last Stand",
      layer: "cast",
      origin: { ...playerPos },
      radius: 1.7,
      remainingSeconds: 0.5,
    });
  } else if (mode === "evasion-veil") {
    nextDefense = {
      ...nextDefense,
      evasionBonusRatio: Math.max(nextDefense.evasionBonusRatio ?? 0, 0.5),
      evasionRemainingSeconds: Math.max(
        nextDefense.evasionRemainingSeconds ?? 0,
        4.0,
      ),
    };
    visualCues.push({
      color: "#14b8a6",
      durationSeconds: 0.45,
      kind: "field-ring",
      label: "Dodge Veil",
      layer: "cast",
      origin: { ...playerPos },
      radius: 1.6,
      remainingSeconds: 0.45,
    });
  } else if (mode === "mana-shield") {
    nextDefense = {
      ...nextDefense,
      manaShieldRatio: Math.max(nextDefense.manaShieldRatio ?? 0, 0.5),
      manaShieldRemainingSeconds: Math.max(
        nextDefense.manaShieldRemainingSeconds ?? 0,
        5.0,
      ),
    };
    visualCues.push({
      color: "#3b82f6",
      durationSeconds: 0.45,
      kind: "field-ring",
      label: "Mana Shield",
      layer: "cast",
      origin: { ...playerPos },
      radius: 1.65,
      remainingSeconds: 0.45,
    });
  } else if (mode === "temp-max-hp") {
    const bonusHp = Math.max(40, Math.round(gameplay.stats.maxHealth * 0.35));
    playerHealAmount = bonusHp;
    nextDefense = {
      ...nextDefense,
      tempMaxHealthBonus: Math.max(
        nextDefense.tempMaxHealthBonus ?? 0,
        bonusHp,
      ),
      tempMaxHealthRemainingSeconds: Math.max(
        nextDefense.tempMaxHealthRemainingSeconds ?? 0,
        8.0,
      ),
    };
    visualCues.push({
      color: "#ef4444",
      durationSeconds: 0.5,
      kind: "aftershock-ring",
      label: `+${bonusHp} Max HP`,
      layer: "cast",
      origin: { ...playerPos },
      radius: 1.75,
      remainingSeconds: 0.5,
    });
  } else if (mode === "haste") {
    nextDefense = {
      ...nextDefense,
      tempMoveSpeedMaxSeconds: Math.max(
        (nextDefense.tempMoveSpeedRemainingSeconds ?? 0) > 0
          ? (nextDefense.tempMoveSpeedMaxSeconds ?? 0)
          : 0,
        6.0,
      ),
      tempMoveSpeedRatio: Math.max(nextDefense.tempMoveSpeedRatio ?? 0, 0.5),
      tempMoveSpeedRemainingSeconds: Math.max(
        nextDefense.tempMoveSpeedRemainingSeconds ?? 0,
        6.0,
      ),
    };
    visualCues.push({
      color: "#0ea5e9",
      durationSeconds: 0.45,
      kind: "field-ring",
      label: "+50% Speed",
      layer: "cast",
      origin: { ...playerPos },
      radius: 1.55,
      remainingSeconds: 0.45,
    });
  } else if (mode === "attack-haste") {
    nextDefense = {
      ...nextDefense,
      tempAttackSpeedRatio: Math.max(
        nextDefense.tempAttackSpeedRatio ?? 0,
        0.5,
      ),
      tempAttackSpeedRemainingSeconds: Math.max(
        nextDefense.tempAttackSpeedRemainingSeconds ?? 0,
        6.0,
      ),
    };
    visualCues.push({
      color: "#f59e0b",
      durationSeconds: 0.45,
      kind: "field-ring",
      label: "+50% Atk Spd",
      layer: "cast",
      origin: { ...playerPos },
      radius: 1.55,
      remainingSeconds: 0.45,
    });
  } else if (mode === "berserk") {
    nextDefense = {
      ...nextDefense,
      tempAttackBonusRatio: Math.max(
        nextDefense.tempAttackBonusRatio ?? 0,
        0.4,
      ),
      tempAttackRemainingSeconds: Math.max(
        nextDefense.tempAttackRemainingSeconds ?? 0,
        6.0,
      ),
      tempCritBonus: Math.max(nextDefense.tempCritBonus ?? 0, 0.2),
    };
    visualCues.push({
      color: "#dc2626",
      durationSeconds: 0.5,
      kind: "aftershock-ring",
      label: "+40% ATK",
      layer: "cast",
      origin: { ...playerPos },
      radius: 1.85,
      remainingSeconds: 0.5,
    });
  } else if (mode === "iron-skin") {
    nextDefense = {
      ...nextDefense,
      tempDefenseBonus: Math.max(nextDefense.tempDefenseBonus ?? 0, 12),
      tempDefenseRemainingSeconds: Math.max(
        nextDefense.tempDefenseRemainingSeconds ?? 0,
        6.0,
      ),
    };
    visualCues.push({
      color: "#78716c",
      durationSeconds: 0.45,
      kind: "field-ring",
      label: "+12 DEF",
      layer: "cast",
      origin: { ...playerPos },
      radius: 1.55,
      remainingSeconds: 0.45,
    });
  } else if (mode === "heroic-tonic") {
    const bonusHp = 25;
    playerHealAmount = bonusHp;
    nextDefense = {
      ...nextDefense,
      tempAttackBonusRatio: Math.max(
        nextDefense.tempAttackBonusRatio ?? 0,
        0.2,
      ),
      tempAttackRemainingSeconds: Math.max(
        nextDefense.tempAttackRemainingSeconds ?? 0,
        5.0,
      ),
      tempAttackSpeedRatio: Math.max(
        nextDefense.tempAttackSpeedRatio ?? 0,
        0.25,
      ),
      tempAttackSpeedRemainingSeconds: Math.max(
        nextDefense.tempAttackSpeedRemainingSeconds ?? 0,
        5.0,
      ),
      tempDefenseBonus: Math.max(nextDefense.tempDefenseBonus ?? 0, 6),
      tempDefenseRemainingSeconds: Math.max(
        nextDefense.tempDefenseRemainingSeconds ?? 0,
        5.0,
      ),
      tempMaxHealthBonus: Math.max(
        nextDefense.tempMaxHealthBonus ?? 0,
        bonusHp,
      ),
      tempMaxHealthRemainingSeconds: Math.max(
        nextDefense.tempMaxHealthRemainingSeconds ?? 0,
        5.0,
      ),
      tempMoveSpeedMaxSeconds: Math.max(
        (nextDefense.tempMoveSpeedRemainingSeconds ?? 0) > 0
          ? (nextDefense.tempMoveSpeedMaxSeconds ?? 0)
          : 0,
        5.0,
      ),
      tempMoveSpeedRatio: Math.max(nextDefense.tempMoveSpeedRatio ?? 0, 0.25),
      tempMoveSpeedRemainingSeconds: Math.max(
        nextDefense.tempMoveSpeedRemainingSeconds ?? 0,
        5.0,
      ),
    };
    visualCues.push({
      color: "#10b981",
      durationSeconds: 0.55,
      kind: "aftershock-ring",
      label: "ALL UP!",
      layer: "cast",
      origin: { ...playerPos },
      radius: 2.0,
      remainingSeconds: 0.55,
    });
  } else if (mode === "directional-shield") {
    const shieldAngle = Math.atan2(aimDir.y, aimDir.x);
    const shieldHp = 60;
    nextDefense = {
      ...nextDefense,
      directionalShieldAngleRad: shieldAngle,
      directionalShieldArcRad: 2.1,
      directionalShieldHp: Math.max(
        nextDefense.directionalShieldHp ?? 0,
        shieldHp,
      ),
      directionalShieldMaxHp: Math.max(
        nextDefense.directionalShieldMaxHp ?? 0,
        shieldHp,
      ),
      directionalShieldRemainingSeconds: Math.max(
        nextDefense.directionalShieldRemainingSeconds ?? 0,
        5.0,
      ),
    };
    visualCues.push({
      color: "#38bdf8",
      durationSeconds: 0.45,
      kind: "field-ring",
      label: "Front Shield",
      layer: "cast",
      origin: { ...playerPos },
      radius: 1.5,
      remainingSeconds: 0.45,
    });
  } else if (mode === "orbiting-shields") {
    nextDefense = {
      ...nextDefense,
      orbitShieldAngleRad: Math.atan2(aimDir.y, aimDir.x),
      orbitShieldCount: Math.max(nextDefense.orbitShieldCount ?? 0, 3),
      orbitShieldRadius: 1.25,
      orbitShieldRemainingSeconds: Math.max(
        nextDefense.orbitShieldRemainingSeconds ?? 0,
        7.0,
      ),
    };
    visualCues.push({
      color: "#f59e0b",
      durationSeconds: 0.45,
      kind: "field-ring",
      label: "Spin Shields ×3",
      layer: "cast",
      origin: { ...playerPos },
      radius: 1.55,
      remainingSeconds: 0.45,
    });
  } else {
    const baseBarrier = Math.max(
      35,
      Math.round(gameplay.stats.maxHealth * 0.3),
    );
    const amount = computeDefenseScaledBarrier(baseBarrier, gameplay.stats);
    nextBarrier = {
      amount: Math.max(nextBarrier.amount, amount),
      remainingSeconds: Math.max(nextBarrier.remainingSeconds, 5.0),
      thornsDamage: Math.max(nextBarrier.thornsDamage, 10),
    };
    visualCues.push({
      color: "#22c55e",
      durationSeconds: 0.4,
      kind: "field-ring",
      label: `Barrier +${amount}`,
      layer: "cast",
      origin: { ...playerPos },
      radius: 1.45,
      remainingSeconds: 0.4,
    });
  }

  return {
    gameplay: {
      ...gameplay,
      enemies: nextEnemies,
      playerBarrier: nextBarrier,
      playerDefenseState: nextDefense,
      projectiles: nextEnemyProjectiles,
    },
    playerHealAmount,
    visualCues,
  };
}

/**
 * Executes `"aura"` delivery recipe (activates or refreshes matching aura).
 */
export function executeAuraDelivery(
  gameplay: GameplayState,
  recipe: PowerRecipe,
  compiled: CompiledPowerStats,
): GameplayState {
  const auraNode = recipe.nodes.find((n) => n.featureId.startsWith("aura:"));
  const auraId =
    compiled.auraId ??
    auraNode?.featureId.slice("aura:".length) ??
    "frost-veil-aura";
  const def =
    AURA_CATALOG[auraId as keyof typeof AURA_CATALOG] ??
    Object.values(AURA_CATALOG)[0];
  if (!def) return gameplay;
  const id = `aura-${recipe.id}-${def.id}`;
  const existingIdx = gameplay.activeAuras.findIndex((a) => a.id === id);
  const modifiers: AuraModifier[] = [...gameplay.auraModifiers];
  const nodeParams = auraNode?.params;
  if (nodeParams) {
    if (typeof nodeParams.sizeMult === "number" && nodeParams.sizeMult !== 1) {
      modifiers.push({ kind: "size", multiplier: nodeParams.sizeMult });
    }
    if (
      typeof nodeParams.tickSpeedMult === "number" &&
      nodeParams.tickSpeedMult !== 1
    ) {
      modifiers.push({
        kind: "tick-speed",
        multiplier: nodeParams.tickSpeedMult,
      });
    }
    if (
      typeof nodeParams.potencyMult === "number" &&
      nodeParams.potencyMult !== 1
    ) {
      modifiers.push({
        kind: "potency",
        multiplier: nodeParams.potencyMult,
      });
    }
    if (
      typeof nodeParams.extraStatus === "string" &&
      nodeParams.extraStatus.length > 0
    ) {
      const kind = nodeParams.extraStatus as
        | "bleed"
        | "burn"
        | "chill"
        | "confusion"
        | "poison"
        | "stun";
      modifiers.push({
        effect: { durationSeconds: 2.5, kind, magnitude: 5 },
        kind: "status",
      });
    }
  }
  const instance = createAuraInstance(def, modifiers, id);
  const nextAuras = [...gameplay.activeAuras];
  if (existingIdx >= 0) {
    nextAuras[existingIdx] = instance;
  } else {
    nextAuras.push(instance);
  }
  return {
    ...gameplay,
    activeAuras: nextAuras,
  };
}

/**
 * Executes `"companion"` delivery recipe (summons archetype companion).
 */
export function executeCompanionDelivery(
  gameplay: GameplayState,
  recipe: PowerRecipe,
  compiled: CompiledPowerStats,
  playerPos: GridPoint,
): GameplayState {
  const compNode = recipe.nodes.find((n) =>
    n.featureId.startsWith("companion-archetype:"),
  );
  const archId = (compiled.companionArchetypeId ??
    compNode?.featureId.slice("companion-archetype:".length) ??
    "ember-wisp") as CompanionArchetypeId;
  const archetype =
    COMPANION_ARCHETYPES[archId] ?? Object.values(COMPANION_ARCHETYPES)[0];
  if (!archetype) return gameplay;
  const permanentCount = gameplay.companions.filter(
    (c) => !c.isTemporary,
  ).length;
  if (permanentCount >= Math.max(1, gameplay.maxCompanions)) {
    return gameplay;
  }
  const nextIdRef = { value: gameplay.nextEffectId };
  const inst = hydrateCompanionRelations(
    createCompanionInstance(
      archetype,
      gameplay.companionModifiers,
      playerPos,
      gameplay.companions.length,
      gameplay.companions.length + 1,
      nextIdRef,
    ),
    compiled.companionRelations,
  );
  const nextComp: CompanionInstance = {
    ...inst,
    ownerPlayerId: "player",
  };
  let nextPowerLab = gameplay.powerLab;
  if (
    nextComp.relations?.includes("link") ||
    nextComp.relations?.includes("breeder")
  ) {
    const baseRuntime = nextPowerLab ?? createInitialPowerLabRuntime();
    const baseRel =
      baseRuntime.companionRelationState ??
      createInitialCompanionRelationState();
    const shouldAddLink =
      nextComp.relations.includes("link") &&
      !baseRel.links.some((l) => l.companionId === nextComp.id);
    nextPowerLab = {
      ...baseRuntime,
      companionRelationState: shouldAddLink
        ? {
            ...baseRel,
            links: [
              ...baseRel.links,
              {
                beamHalfWidth: 0.45,
                companionId: nextComp.id,
                damagePerTick: Math.max(
                  6,
                  Math.round(nextComp.stats.attackDamage * 0.65),
                ),
                playerId: "player",
                tickIntervalSeconds: 0.45,
                tickRemainingSeconds: 0.1,
              },
            ],
          }
        : baseRel,
    };
  }
  return {
    ...gameplay,
    companions: [...gameplay.companions, nextComp],
    nextEffectId: nextIdRef.value,
    powerLab: nextPowerLab,
  };
}

export interface InstantMovementHit {
  damageRatio: number;
  enemyId: string;
  knockbackDir: GridPoint;
  knockbackDist: number;
  resetOnKill?: boolean;
  refundOnHitRatio?: number;
  tag: string;
}

/**
 * Executes B5 movement mechanics (or `"movement"` delivery defaulting to `blink`).
 */
export function executeMovementNodes(
  runtime: PowerLabRuntimeState,
  compiled: CompiledPowerStats,
  actorId: string,
  playerPos: GridPoint,
  aimDir: GridPoint,
  actorHealth: number,
  world: WorldCollisionAdapter,
  eventBuffer: DomainEventBuffer,
  castId: string,
  enemies: GameplayState["enemies"] = [],
  enemyProjectiles: GameplayState["projectiles"] = [],
  targetRange = compiled.effectiveRange,
): {
  instantHits?: InstantMovementHit[];
  invulnExtensionSeconds?: number;
  manaRefund?: number;
  targetId?: string;
  targetTo?: GridPoint;
  restoredHealth?: number;
  movedTo: GridPoint;
  runtime: PowerLabRuntimeState;
} {
  const mechanics: MovementMechanicKind[] =
    compiled.movementMechanics.length > 0
      ? compiled.movementMechanics
      : compiled.delivery === "movement"
        ? ["blink"]
        : [];
  if (mechanics.length === 0) {
    return { movedTo: playerPos, runtime };
  }

  const normLen = Math.hypot(aimDir.x, aimDir.y);
  const normAim =
    normLen > 0.0001
      ? { x: aimDir.x / normLen, y: aimDir.y / normLen }
      : { x: 1, y: 0 };

  const target = pickMovementTarget(playerPos, normAim, targetRange, enemies);

  // Nearest incoming threat timing for Perfect Dodge evaluation
  let secondsUntilAttackLands = Number.POSITIVE_INFINITY;
  for (const e of enemies) {
    if (e.telegraphRemainingSeconds > 0) {
      secondsUntilAttackLands = Math.min(
        secondsUntilAttackLands,
        e.telegraphRemainingSeconds,
      );
    }
  }
  for (const proj of enemyProjectiles) {
    const speed = Math.hypot(proj.velocity.x, proj.velocity.y);
    if (speed <= 0.01) continue;
    const dist = Math.max(
      0,
      Math.hypot(proj.position.x - playerPos.x, proj.position.y - playerPos.y) -
        proj.radius,
    );
    secondsUntilAttackLands = Math.min(secondsUntilAttackLands, dist / speed);
  }

  // Order mechanics so displacement/form shifts execute before dash-trail, dash-clone, and momentum-storage
  const hasExplicitDisplacement = mechanics.some(
    (m) =>
      m === "attack-hop" ||
      m === "backstep" ||
      m === "blast-launch" ||
      m === "blink" ||
      m === "bull-rush" ||
      m === "burrow" ||
      m === "cyclone" ||
      m === "dash-slash" ||
      m === "delayed-warp" ||
      m === "flicker-strike" ||
      m === "grapple" ||
      m === "leap" ||
      m === "position-swap" ||
      m === "ramming-roll" ||
      m === "reset-dash" ||
      m === "rewind" ||
      m === "shadow-step",
  );
  const orderedMechanics = [...mechanics].sort((a, b) => {
    const rank = (m: MovementMechanicKind): number => {
      if (m === "phase" || m === "transformation") return 0;
      if (m === "dash-clone") return 1;
      if (m === "dash-trail" || m === "momentum-storage") return 3;
      if (m === "perfect-dodge") return 4;
      return 2;
    };
    return rank(a) - rank(b);
  });

  const startPos = { ...playerPos };
  let targetTo: GridPoint | undefined;
  let restoredHealth: number | undefined;
  let currentPos = { ...playerPos };
  let nextMomentum = runtime.momentumStorage;
  let nextForm = runtime.movementForm;
  let nextRewind = runtime.rewindBuffer;
  let nextLeap: LeapState | null | undefined = runtime.activeLeap;
  let nextBurrow: BurrowState | null | undefined = runtime.activeBurrow;
  const nextActiveEffects: ActiveMovementEffect[] = [
    ...(runtime.activeMovementEffects ?? []),
  ];
  const instantHits: InstantMovementHit[] = [];
  const nextTrailSegments: MovementTrailSegment[] = [
    ...(runtime.movementTrailSegments ?? []),
  ];
  const nextDashClones: MovementDashClone[] = [...(runtime.dashClones ?? [])];
  let nextPendingWindow = runtime.pendingPerfectDodgeWindowSeconds;
  let nextPerfectBonusMult = runtime.perfectDodgeNextHitBonusMult;
  let manaRefund = 0;
  let invulnExtensionSeconds = 0;
  const nextCueRef = { value: runtime.nextCueCounter };
  const nextCues = [...runtime.visualCues];

  // Standalone dash-modifier skills (`dash-trail`, `dash-clone`, `momentum-storage`, `perfect-dodge`,
  // `phase`, `transformation`) perform a short dash forward when cast as an active Movement ability
  // without an explicit displacement node, so the player visibly dashes, leaves trails/clones, and builds momentum.
  let implicitDashEnd: GridPoint | undefined;
  if (!hasExplicitDisplacement && compiled.delivery === "movement") {
    const needsDash = orderedMechanics.some(
      (m) =>
        m === "dash-trail" ||
        m === "dash-clone" ||
        m === "momentum-storage" ||
        m === "perfect-dodge" ||
        m === "phase" ||
        m === "transformation",
    );
    if (needsDash && !orderedMechanics.includes("reverse-grapple")) {
      const dashDist = Math.max(
        1.2,
        Math.min(4.5, compiled.effectiveRange || 3.2),
      );
      const candidate = {
        x: startPos.x + normAim.x * dashDist,
        y: startPos.y + normAim.y * dashDist,
      };
      const phaseActive =
        orderedMechanics.includes("phase") ||
        (orderedMechanics.includes("transformation") &&
          compiled.movementMechanicNodes?.find(
            (n) => n.kind === "transformation",
          )?.node.params.transformKind === "spirit") ||
        nextForm.phaseRemainingSeconds > 0;
      if (phaseActive) {
        const clampedCandidate: GridPoint = {
          x: Math.min(
            world.bounds.maxX,
            Math.max(world.bounds.minX, candidate.x),
          ),
          y: Math.min(
            world.bounds.maxY,
            Math.max(world.bounds.minY, candidate.y),
          ),
        };
        implicitDashEnd = world.resolveHardBoundary
          ? world.resolveHardBoundary(startPos, clampedCandidate)
          : clampedCandidate;
      } else {
        implicitDashEnd = resolveMovementRay(startPos, candidate, {
          collision: world,
        }).position;
      }
    }
  }

  for (const [idx, mechanic] of orderedMechanics.entries()) {
    const nodeParams = compiled.movementMechanicNodes?.find(
      (m) => m.kind === mechanic,
    )?.node.params;
    const isOriginMechanic = mechanic === "dash-clone";
    const isSweptMechanic =
      mechanic === "dash-trail" || mechanic === "momentum-storage";
    const resolvedEnd =
      implicitDashEnd ??
      (Math.hypot(currentPos.x - startPos.x, currentPos.y - startPos.y) > 0.01
        ? currentPos
        : undefined);

    const res = executeMovementMechanic({
      actorHealth,
      actorId,
      actorPosition:
        isOriginMechanic || isSweptMechanic ? startPos : currentPos,
      aimDir: normAim,
      facing: normAim.x < 0 ? -1 : 1,
      mechanic,
      momentumState: nextMomentum,
      movementForm: nextForm,
      nextId: `${castId}-${mechanic}-${runtime.nextCastCounter}-${idx}`,
      params: nodeParams,
      resolvedToPosition: isSweptMechanic ? resolvedEnd : undefined,
      rewindBuffer: nextRewind,
      secondsUntilAttackLands,
      spatialEntities: runtime.spatialEntities,
      targetFacing: target?.facing,
      targetId: target?.id,
      targetPosition: target?.position,
      validation: {
        collision: world,
        occupied: enemies.map((e) => ({
          id: e.id,
          position: e.position,
          radius: ENEMY_ARCHETYPES[e.kind].radius * 0.85,
        })),
      },
    });
    if (res.executed) {
      if (mechanic === "leap" && res.leapState) {
        // Animate smoothly from `from` -> `to` over `leapState.durationSeconds` rather than teleporting on tick 0!
        nextLeap = res.leapState;
        currentPos = { ...res.from };
      } else if (mechanic === "burrow" && res.burrowState) {
        // Tunnel underground across ticks, affecting enemies passed beneath, then erupt with knockback.
        nextBurrow = res.burrowState;
        currentPos = { ...res.from };
      } else if (res.spawnedEffect) {
        nextActiveEffects.push(res.spawnedEffect);
        if (mechanic === "backstep" && res.leapState) {
          nextLeap = res.leapState;
          currentPos = { ...res.from };
        } else if (mechanic === "backstep") {
          currentPos = { ...res.to };
        } else {
          currentPos = { ...res.from };
        }
      } else if (!isOriginMechanic) {
        currentPos = { ...res.to };
      }
      if (mechanic === "dash-slash" || mechanic === "reset-dash") {
        const corridorHalfWidth =
          typeof nodeParams?.radius === "number" ? nodeParams.radius : 0.95;
        const slashDir = {
          x: res.to.x - res.from.x,
          y: res.to.y - res.from.y,
        };
        const len = Math.hypot(slashDir.x, slashDir.y) || 1;
        for (const e of enemies) {
          const arch = ENEMY_ARCHETYPES[e.kind];
          if (
            pointToSegmentDistance(e.position, res.from, res.to) <=
            corridorHalfWidth + arch.radius * (e.isAlpha ? 1.28 : 1)
          ) {
            instantHits.push({
              damageRatio: mechanic === "reset-dash" ? 1.0 : 1.15,
              enemyId: e.id,
              knockbackDir: { x: slashDir.x / len, y: slashDir.y / len },
              knockbackDist: 0.65,
              refundOnHitRatio: mechanic === "reset-dash" ? 0.4 : undefined,
              resetOnKill: mechanic === "reset-dash",
              tag: `movement:${mechanic}`,
            });
          }
        }
      } else if (mechanic === "attack-hop" && target) {
        const dx = target.position.x - res.from.x;
        const dy = target.position.y - res.from.y;
        const len = Math.hypot(dx, dy) || 1;
        instantHits.push({
          damageRatio: 0.85,
          enemyId: target.id,
          knockbackDir: { x: dx / len, y: dy / len },
          knockbackDist: 0.35,
          tag: "movement:attack-hop",
        });
        pushVisualCue(nextCues, nextCueRef, 128, {
          color: "#0ea5e9",
          durationSeconds: 0.25,
          kind: "beam",
          label: "Dart",
          layer: "travel",
          origin: res.from,
          radius: 0.16,
          remainingSeconds: 0.25,
          target: target.position,
        });
      } else if (mechanic === "blast-launch") {
        const blastRadius =
          typeof nodeParams?.radius === "number" ? nodeParams.radius : 2.5;
        for (const e of enemies) {
          const arch = ENEMY_ARCHETYPES[e.kind];
          const dx = e.position.x - res.from.x;
          const dy = e.position.y - res.from.y;
          const dist = Math.hypot(dx, dy);
          if (dist <= blastRadius + arch.radius * (e.isAlpha ? 1.28 : 1)) {
            const len = dist || 1;
            instantHits.push({
              damageRatio: 0.9,
              enemyId: e.id,
              knockbackDir: { x: dx / len, y: dy / len },
              knockbackDist: 2.2,
              tag: "movement:blast-launch",
            });
          }
        }
      }
      targetTo = res.targetTo ?? targetTo;
      restoredHealth = res.rewindRestore?.restoredHealth ?? restoredHealth;
    } else if (mechanic === "perfect-dodge") {
      // Arm a short active counter-dodge window so incoming hits during the dash trigger the Perfect Dodge reward!
      const windowSec =
        typeof nodeParams?.windowSeconds === "number"
          ? nodeParams.windowSeconds
          : 0.35;
      nextPendingWindow = Math.max(nextPendingWindow ?? 0, windowSec);
      pushVisualCue(nextCues, nextCueRef, 128, {
        color: "#facc15",
        durationSeconds: windowSec,
        kind: "field-ring",
        label: "Dodge Window",
        layer: "cast",
        origin: implicitDashEnd ?? currentPos,
        radius: 0.9,
        remainingSeconds: windowSec,
      });
    }
    if (res.perfectDodgeReward?.triggered) {
      manaRefund += res.perfectDodgeReward.manaRefund;
      invulnExtensionSeconds = Math.max(
        invulnExtensionSeconds,
        res.perfectDodgeReward.invulnerabilityExtensionSeconds,
      );
      nextPerfectBonusMult = Math.max(
        nextPerfectBonusMult ?? 1,
        res.perfectDodgeReward.bonusDamageMultiplier,
      );
    }
    if (res.trailSegment) {
      nextTrailSegments.push(res.trailSegment);
      if (nextTrailSegments.length > MAX_MOVEMENT_TRAIL_SEGMENTS) {
        nextTrailSegments.splice(
          0,
          nextTrailSegments.length - MAX_MOVEMENT_TRAIL_SEGMENTS,
        );
      }
    }
    if (res.dashClone) {
      nextDashClones.push(res.dashClone);
      if (nextDashClones.length > MAX_DASH_CLONES) {
        nextDashClones.splice(0, nextDashClones.length - MAX_DASH_CLONES);
      }
    }
    if (res.momentumState) {
      nextMomentum = res.momentumState;
      if (nextMomentum.storedPower > 0) {
        pushVisualCue(nextCues, nextCueRef, 128, {
          color: "#0284c7",
          durationSeconds: 0.45,
          kind: "reaction-pop",
          label: `Momentum ${Math.round(nextMomentum.storedPower)}`,
          layer: "cast",
          origin: implicitDashEnd ?? currentPos,
          radius: 0.85,
          remainingSeconds: 0.45,
        });
      }
    }
    if (res.movementForm) nextForm = res.movementForm;
    if (res.rewindBuffer) nextRewind = res.rewindBuffer;

    for (const ev of res.domainEvents) {
      emitDomainEvent(eventBuffer, {
        actorId,
        amount: ev.amount,
        castId,
        depth: 0,
        kind: ev.kind,
        origin: { ...ev.origin },
        originEntityKind: "player",
        rejectedReason: ev.rejectedReason,
        tags: ev.tags,
        targetId: ev.targetId,
        team: "player",
      });
    }
    for (const cue of res.visualCues) {
      pushVisualCue(nextCues, nextCueRef, 128, cue);
    }
  }

  if (
    implicitDashEnd &&
    !nextLeap &&
    !nextBurrow &&
    Math.hypot(currentPos.x - startPos.x, currentPos.y - startPos.y) < 0.01
  ) {
    currentPos = { ...implicitDashEnd };
    pushVisualCue(nextCues, nextCueRef, 128, {
      color: "#38bdf8",
      durationSeconds: 0.25,
      kind: "trail-segment",
      label: "Dash",
      layer: "trail",
      origin: startPos,
      radius: 0.45,
      remainingSeconds: 0.25,
      target: implicitDashEnd,
    });
  }

  return {
    instantHits: instantHits.length > 0 ? instantHits : undefined,
    invulnExtensionSeconds:
      invulnExtensionSeconds > 0 ? invulnExtensionSeconds : undefined,
    manaRefund: manaRefund > 0 ? manaRefund : undefined,
    movedTo: currentPos,
    restoredHealth,
    runtime: {
      ...runtime,
      activeBurrow: nextBurrow,
      activeLeap: nextLeap,
      activeMovementEffects: nextActiveEffects,
      dashClones: nextDashClones,
      momentumStorage: nextMomentum,
      movementForm: nextForm,
      movementTrailSegments: nextTrailSegments,
      nextCueCounter: nextCueRef.value,
      pendingPerfectDodgeWindowSeconds: nextPendingWindow,
      perfectDodgeNextHitBonusMult: nextPerfectBonusMult,
      rewindBuffer: nextRewind,
      visualCues: nextCues,
    },
    targetId: target?.id,
    targetTo,
  };
}

/**
 * Steps B7 companion relation runtime inside `stepPowerLabTick`.
 */
export function stepCompanionRelationsForTick(
  arena: WorkingCombatArena,
  runtime: PowerLabRuntimeState,
  playerPos: GridPoint,
  stepped:
    | import("../companions/runtime").CompanionRelationStepResult
    | undefined,
  rng: SeededRng,
  resolveCollision: (point: GridPoint) => GridPoint,
) {
  if (!stepped)
    return {
      companionRelationState: runtime.companionRelationState,
      playerHealAmount: 0,
    };
  for (const ev of stepped.domainEvents) emitDomainEvent(arena.eventBuffer, ev);
  for (const cue of stepped.visualCues)
    pushVisualCue(
      arena.visualCues,
      arena.nextCueRef,
      arena.budgets.maxVisualCues,
      cue,
    );
  let heal = 0;
  for (const h of stepped.playerHeals) {
    heal += h.amount;
  }
  for (const hit of stepped.relationHits) {
    resolveAuthoritativeEnemyHit(arena, {
      actorId: hit.ownerCompanionId,
      castId: `comp-${hit.ownerCompanionId}`,
      critChance: 0,
      critMultiplier: 1,
      depth: 1,
      impactStatuses: [],
      knockbackDir: { x: 1, y: 0 },
      knockbackDist: 0.2,
      origin: { ...playerPos },
      originEntityKind: "companion",
      rawDamage: Math.max(1, Math.round(hit.damage)),
      resolveCollision,
      rng,
      tags: ["companion-relation", hit.relation],
      targetEnemyId: hit.enemyId,
      team: "player",
    });
  }
  return {
    companionRelationState: stepped.state,
    playerHealAmount: heal,
  };
}

/**
 * Steps B8 delayed triggers and evaluates conditional rules for domain events
 * emitted on this tick, strictly sharing `arena.budgets` (`conditionalRemaining`,
 * `payloadRemaining`, `maxDepth`).
 */
export function stepAndDispatchConditionalTriggers(
  arena: WorkingCombatArena,
  runtime: PowerLabRuntimeState,
  playerPos: GridPoint,
  dtSeconds: number,
  rng: SeededRng,
  resolveCollision: (point: GridPoint) => GridPoint,
  actor?: WandererState,
  baseAttackDamage = 10,
): {
  conditionalCooldowns: Record<string, number>;
  delayedTriggers: NonNullable<PowerLabRuntimeState["delayedTriggers"]>;
} {
  const nextCooldowns: Record<string, number> = {};
  for (const [k, v] of Object.entries(runtime.conditionalCooldowns)) {
    const rem = v - Math.max(0, dtSeconds);
    if (rem > 0) nextCooldowns[k] = rem;
  }

  let delayed = runtime.delayedTriggers ?? [];
  if (delayed.length > 0) {
    const delayedRes = stepDelayedTriggers(
      delayed,
      dtSeconds,
      arena.budgets,
      arena.eventBuffer.tick,
      undefined,
      arena.eventBuffer,
    );
    delayed = delayedRes.pendingDelayed;
    for (const act of delayedRes.activations) {
      for (const targetId of act.targetIds) {
        resolveAuthoritativeEnemyHit(arena, {
          actorId: act.actorId,
          castId: act.castId,
          critChance: 0,
          critMultiplier: 1,
          depth: act.depth,
          impactStatuses:
            act.effectId.startsWith("status:") &&
            Object.hasOwn(STATUS_CATALOG, act.effectId.slice(7))
              ? [act.effectId.slice(7) as ExtendedStatusId]
              : [],
          knockbackDir: { x: 1, y: 0 },
          knockbackDist: 0.2,
          origin: { ...act.origin },
          originEntityKind: "world",
          parentEventId: act.parentEventId,
          rawDamage: Math.max(
            1,
            Math.round(baseAttackDamage * act.damageRatio),
          ),
          resolveCollision,
          rng,
          tags: ["conditional-trigger", act.ruleId],
          targetEnemyId: targetId,
          team: act.team,
        });
      }
    }
  }

  if (runtime.conditionalRules.length === 0) {
    return { conditionalCooldowns: nextCooldowns, delayedTriggers: delayed };
  }

  // Dispatch rule triggers for events emitted during this tick (snapshot first to avoid feedback loop!)
  const snapshotEvents = [...arena.eventBuffer.events];
  let workingCooldowns = nextCooldowns;

  for (const ev of snapshotEvents) {
    let trigEvent:
      | "on-enemy-kill"
      | "on-proj-impact"
      | "on-status-applied"
      | null = null;
    if (ev.kind === "enemy-killed") trigEvent = "on-enemy-kill";
    else if (ev.kind === "projectile-impact") trigEvent = "on-proj-impact";
    else if (ev.kind === "status-applied") trigEvent = "on-status-applied";
    if (!trigEvent) continue;

    const victim = arena.enemies.find((e) => e.id === ev.targetId);
    const dispRes = dispatchUnifiedTriggerEvent(
      {
        actorId: ev.actorId,
        budgets: arena.budgets,
        castId: ev.castId,
        context: {
          actorId: ev.actorId,
          availableTargets: arena.enemies.map((e) => ({
            id: e.id,
            position: e.position,
          })),
          casterOrigin: playerPos,
          castId: ev.castId,
          impactPoint: ev.origin,
          manaRatio: actor
            ? actor.mana / Math.max(1, actor.maxMana)
            : undefined,
          origin: ev.origin,
          playerHpRatio: actor
            ? actor.health / Math.max(1, actor.maxHealth)
            : undefined,
          targetHpRatio: victim
            ? victim.health / Math.max(1, victim.maxHealth)
            : undefined,
          targetId: ev.targetId,
          targetStatuses: victim
            ? arena.enemyRuntime[victim.id]?.extendedStatuses.map((s) => s.id)
            : undefined,
          victimOrigin: ev.origin,
        },
        cooldowns: workingCooldowns,
        depth: ev.depth,
        event: trigEvent,
        parentEventId: ev.eventId,
        pendingDelayedQueue: delayed,
        rng,
        rules: runtime.conditionalRules,
        team: ev.team,
        tick: arena.eventBuffer.tick,
      },
      arena.eventBuffer,
    );
    workingCooldowns = dispRes.cooldowns;
    delayed = dispRes.pendingDelayed;

    for (const act of dispRes.activations) {
      for (const targetId of act.targetIds) {
        resolveAuthoritativeEnemyHit(arena, {
          actorId: act.actorId,
          castId: act.castId,
          critChance: 0,
          critMultiplier: 1,
          depth: act.depth,
          impactStatuses:
            act.effectId.startsWith("status:") &&
            Object.hasOwn(STATUS_CATALOG, act.effectId.slice(7))
              ? [act.effectId.slice(7) as ExtendedStatusId]
              : [],
          knockbackDir: { x: 1, y: 0 },
          knockbackDist: 0.15,
          origin: { ...act.origin },
          originEntityKind: "world",
          parentEventId: act.parentEventId,
          rawDamage: Math.max(
            1,
            Math.round(baseAttackDamage * act.damageRatio),
          ),
          resolveCollision,
          rng,
          tags: ["conditional-trigger", act.ruleId],
          targetEnemyId: targetId,
          team: act.team,
        });
      }
    }
  }

  return { conditionalCooldowns: workingCooldowns, delayedTriggers: delayed };
}

/**
 * Computes shortest distance from point `p` to segment `a -> b`.
 */
function pointToSegmentDistance(
  p: GridPoint,
  a: GridPoint,
  b: GridPoint,
): number {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const lenSq = vx * vx + vy * vy;
  if (lenSq < 1e-6) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(
    0,
    Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / lenSq),
  );
  return Math.hypot(p.x - (a.x + t * vx), p.y - (a.y + t * vy));
}

/**
 * Sweeps `[from, to]` in `<= 0.18u` increments against `resolveCollision` to
 * enforce unobstructed line-of-sight and stop at walls or sealed gates.
 * @param from - Starting world coordinate
 * @param to - Desired destination world coordinate
 * @param resolveCollision - Single-point collision resolver
 * @returns Whether the segment was blocked and the furthest valid coordinate
 */
function sweepPointWithCollision(
  from: GridPoint,
  to: GridPoint,
  resolveCollision: (point: GridPoint) => GridPoint,
): { blocked: boolean; position: GridPoint } {
  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  const steps = Math.max(1, Math.ceil(dist / 0.18));
  let lastValid: GridPoint = { x: from.x, y: from.y };
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    const sample: GridPoint = {
      x: from.x + (to.x - from.x) * t,
      y: from.y + (to.y - from.y) * t,
    };
    const resolved = resolveCollision(sample);
    if (Math.hypot(resolved.x - sample.x, resolved.y - sample.y) > 0.002) {
      return { blocked: true, position: lastValid };
    }
    lastValid = sample;
  }
  return { blocked: false, position: lastValid };
}

/**
 * Resolves a blink/warp move (`delayed-warp`, `flicker-strike`) allowing
 * passage across interior walls while STILL honoring outer tower boundaries
 * and sealed boss gates via `resolveHardBoundary`.
 */
function resolveTeleportThroughInterior(
  from: GridPoint,
  to: GridPoint,
  resolveCollision: (point: GridPoint) => GridPoint,
  resolveHardBoundary?: (from: GridPoint, to: GridPoint) => GridPoint,
): GridPoint {
  if (!resolveHardBoundary) {
    return sweepPointWithCollision(from, to, resolveCollision).position;
  }
  const hardPos = resolveHardBoundary(from, to);
  const resolved = resolveCollision(hardPos);
  if (Math.hypot(resolved.x - hardPos.x, resolved.y - hardPos.y) < 0.001) {
    return hardPos;
  }
  // Destination fell inside an interior obstacle — keep the snapped spot only
  // if it stays inside hard boundaries.
  return resolveHardBoundary(from, resolved);
}

/**
 * Marks any active `bull-rush` effect as released so hold-to-charge dashes
 * decelerate into their end shockwave slam once past minimum hold duration.
 * @param runtime - Current Power Lab runtime state
 * @returns Updated runtime state (or the same reference when nothing changed)
 */
export function releaseActiveBullRush(
  runtime: PowerLabRuntimeState | undefined,
): PowerLabRuntimeState | undefined {
  if (!runtime?.activeMovementEffects?.length) return runtime;
  let changed = false;
  const nextEffects = runtime.activeMovementEffects.map((fx) => {
    if (fx.kind !== "bull-rush" || fx.releaseRequested) return fx;
    changed = true;
    return { ...fx, releaseRequested: true };
  });
  return changed ? { ...runtime, activeMovementEffects: nextEffects } : runtime;
}

/**
 * Marks any charging hold-to-charge `activeLeap` as released so it launches
 * skyward immediately with its accumulated distance and slam power.
 * @param runtime - Current Power Lab runtime state
 * @returns Updated runtime state (or the same reference when nothing changed)
 */
export function releaseActiveLeap(
  runtime: PowerLabRuntimeState | undefined,
): PowerLabRuntimeState | undefined {
  const leap = runtime?.activeLeap;
  if (!runtime || !leap?.active || !leap.charging || leap.releaseRequested) {
    return runtime;
  }
  return {
    ...runtime,
    activeLeap: { ...leap, releaseRequested: true },
  };
}

/**
 * Marks any charging hold-to-charge `ramming-roll` effect as released so it
 * immediately rolls out in its aimed direction at its accumulated size.
 * @param runtime - Current Power Lab runtime state
 * @returns Updated runtime state (or the same reference when nothing changed)
 */
export function releaseActiveRammingRoll(
  runtime: PowerLabRuntimeState | undefined,
): PowerLabRuntimeState | undefined {
  if (!runtime?.activeMovementEffects?.length) return runtime;
  let changed = false;
  const nextEffects = runtime.activeMovementEffects.map((fx) => {
    if (
      fx.kind !== "ramming-roll" ||
      !fx.heldMode ||
      fx.phase !== "charging" ||
      fx.releaseRequested
    ) {
      return fx;
    }
    changed = true;
    return { ...fx, releaseRequested: true };
  });
  return changed ? { ...runtime, activeMovementEffects: nextEffects } : runtime;
}

/**
 * Flags any active held `cyclone` (e.g. Solar Wheel fire tornado) as released
 * so it ends cleanly and starts its deferred cooldown.
 * @param runtime - Current Power Lab runtime state
 * @returns Updated runtime state (or the same reference when nothing changed)
 */
export function releaseActiveCyclone(
  runtime: PowerLabRuntimeState | undefined,
): PowerLabRuntimeState | undefined {
  if (!runtime?.activeMovementEffects?.length) return runtime;
  let changed = false;
  const nextEffects = runtime.activeMovementEffects.map((fx) => {
    if (fx.kind !== "cyclone" || !fx.heldMode || fx.releaseRequested) {
      return fx;
    }
    changed = true;
    return { ...fx, releaseRequested: true };
  });
  return changed ? { ...runtime, activeMovementEffects: nextEffects } : runtime;
}

/**
 * Smoothly rotates a unit heading toward a non-zero input direction at a bounded turn rate
 * so held bull-rush charges feel weighty yet steerable.
 * @param currentDir - Current unit heading
 * @param targetInput - Live directional input vector
 * @param maxTurnRad - Maximum angular turn in radians for this tick
 * @returns Updated unit heading
 */
function steerChargeHeading(
  currentDir: GridPoint,
  targetInput: GridPoint | undefined,
  maxTurnRad: number,
): GridPoint {
  if (!targetInput) return currentDir;
  const inputLen = Math.hypot(targetInput.x, targetInput.y);
  if (inputLen < 0.15) return currentDir;
  const curAngle = Math.atan2(currentDir.y, currentDir.x);
  const tgtAngle = Math.atan2(
    targetInput.y / inputLen,
    targetInput.x / inputLen,
  );
  let delta = tgtAngle - curAngle;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  const clamped = Math.max(-maxTurnRad, Math.min(maxTurnRad, delta));
  const nextAngle = curAngle + clamped;
  return { x: Math.cos(nextAngle), y: Math.sin(nextAngle) };
}

/** Maximum breadcrumb points kept for curved bull-rush wakes. */
const MAX_BULL_RUSH_PATH_POINTS = 24;

/** Maximum turning speed (radians/sec) while steering a held bull-rush charge. */
const BULL_RUSH_TURN_RATE_RAD_PER_SEC = 2.4;

/**
 * Steps active B5 movement runtime entities (`activeLeap`, `movementTrailSegments`,
 * `dashClones`, and `pendingPerfectDodgeWindowSeconds`) inside `stepPowerLabTick`.
 */
export function stepMovementRuntimeForTick(
  arena: WorkingCombatArena,
  runtime: PowerLabRuntimeState,
  playerPos: GridPoint,
  baseAttackDamage: number,
  dtSeconds: number,
  resolveCollision: (point: GridPoint) => GridPoint,
  rng: SeededRng,
  playerDamageTaken = 0,
  worldBounds?: { maxX: number; maxY: number; minX: number; minY: number },
  resolveHardBoundary?: (from: GridPoint, to: GridPoint) => GridPoint,
  playerMoveInput?: GridPoint,
): {
  activeBurrow: BurrowState | null;
  activeLeap: LeapState | null;
  activeMovementEffects: ActiveMovementEffect[];
  completedCooldowns: Array<{ abilityId: string; cooldownSeconds: number }>;
  dashClones: MovementDashClone[];
  manaRefund: number;
  movementTrailSegments: MovementTrailSegment[];
  movementTrailTickAccumulator: number;
  pendingPerfectDodgeWindowSeconds: number | undefined;
  perfectDodgeNextHitBonusMult: number | undefined;
  playerHealFromPerfectDodge: number;
  playerPositionOverride?: GridPoint;
  playerPositionOverrideIgnoresInterior?: boolean;
} {
  let nextLeap = runtime.activeLeap ?? null;
  let nextBurrow = runtime.activeBurrow ?? null;
  let playerPositionOverride: GridPoint | undefined;
  let playerPositionOverrideIgnoresInterior = false;
  const completedCooldowns: Array<{
    abilityId: string;
    cooldownSeconds: number;
  }> = [];

  // 1. Step active parabolic / hold-to-charge sky-crash Leap arc & trigger landing slam AoE once on touchdown
  if (nextLeap?.active && nextLeap.charging) {
    const maxCharge = Math.max(0.15, nextLeap.maxChargeSeconds ?? 1.25);
    const nextChargeElapsed = Math.min(
      maxCharge,
      (nextLeap.chargeElapsedSeconds ?? 0) + dtSeconds,
    );
    const nextChargeRatio = Math.min(1, nextChargeElapsed / maxCharge);
    const stats = computeChargedLeapStats(nextLeap, nextChargeRatio);
    const rawAim = nextLeap.aimDir ?? {
      x: nextLeap.to.x - nextLeap.from.x,
      y: nextLeap.to.y - nextLeap.from.y,
    };
    const rawLen = Math.hypot(rawAim.x, rawAim.y) || 1;
    const baseDir: GridPoint = { x: rawAim.x / rawLen, y: rawAim.y / rawLen };
    // Track mouse aim direction instantaneously while holding Space.
    const inputLen = playerMoveInput
      ? Math.hypot(playerMoveInput.x, playerMoveInput.y)
      : 0;
    const steeredDir: GridPoint =
      playerMoveInput && inputLen > 0.05
        ? { x: playerMoveInput.x / inputLen, y: playerMoveInput.y / inputLen }
        : baseDir;
    const desiredTarget: GridPoint = {
      x: nextLeap.from.x + steeredDir.x * stats.distance,
      y: nextLeap.from.y + steeredDir.y * stats.distance,
    };
    const clampedTarget = resolveCollision(desiredTarget);
    const isPhoenixCharge = nextLeap.visualTheme === "phoenix";
    const slideDist = isPhoenixCharge ? 4.6 + nextChargeRatio * 2.2 : 0;
    const phoenixSlideEnd = isPhoenixCharge
      ? resolveCollision({
          x: clampedTarget.x + steeredDir.x * slideDist,
          y: clampedTarget.y + steeredDir.y * slideDist,
        })
      : clampedTarget;
    const updatedChargeState: LeapState = {
      ...nextLeap,
      aimDir: steeredDir,
      chargeElapsedSeconds: nextChargeElapsed,
      chargeRatio: nextChargeRatio,
      currentDistance: stats.distance,
      durationSeconds: stats.durationSeconds,
      ...(isPhoenixCharge ? { impactPoint: clampedTarget } : {}),
      peakHeight: stats.peakHeight,
      slamDamageRatio: stats.slamDamageRatio,
      slamRadius: stats.slamRadius,
      to: phoenixSlideEnd,
    };
    playerPositionOverride = { ...nextLeap.from };
    if (nextLeap.releaseRequested) {
      nextLeap = launchChargingLeap(updatedChargeState);
      emitDomainEvent(arena.eventBuffer, {
        actorId: "player",
        amount: nextChargeRatio,
        castId: "leap-launch",
        depth: 0,
        kind: "airborne-launched",
        origin: { ...nextLeap.from },
        originEntityKind: "player",
        tags: [
          "movement:leap",
          ...(nextLeap.visualTheme ? [`visual:${nextLeap.visualTheme}`] : []),
        ],
        team: "player",
      });
      if (nextLeap.visualTheme === "monolith") {
        // Brief ground launch burst right beneath feet as the Monarch rockets skyward
        pushVisualCue(
          arena.visualCues,
          arena.nextCueRef,
          arena.budgets.maxVisualCues,
          {
            color: "#f59e0b",
            durationSeconds: 0.42,
            kind: "ground-bounce-ring",
            label: "Launch!",
            layer: "hit",
            origin: { ...nextLeap.from },
            radius: 1.55 + nextChargeRatio * 0.7,
            remainingSeconds: 0.42,
          },
        );
      } else if (nextLeap.visualTheme === "phoenix") {
        // Fiery wingbeat takeoff ring beneath the Phoenix as it rockets into the sky
        pushVisualCue(
          arena.visualCues,
          arena.nextCueRef,
          arena.budgets.maxVisualCues,
          {
            color: "#f97316",
            durationSeconds: 0.48,
            kind: "ground-bounce-ring",
            label: "Liftoff!",
            layer: "hit",
            origin: { ...nextLeap.from },
            radius: 1.7 + nextChargeRatio * 0.75,
            remainingSeconds: 0.48,
          },
        );
      }
    } else {
      nextLeap = updatedChargeState;
    }
  } else if (nextLeap?.active) {
    const steppedLeap = stepLeapState(nextLeap, dtSeconds);
    nextLeap = steppedLeap.state;
    playerPositionOverride = steppedLeap.position;
    playerPositionOverrideIgnoresInterior = true;

    const isPhoenix = steppedLeap.state.visualTheme === "phoenix";
    const isMonolith = steppedLeap.state.visualTheme === "monolith";
    const chargeRatio = Math.min(
      1,
      Math.max(0, steppedLeap.state.chargeRatio ?? 0),
    );
    const phoenixProgress =
      steppedLeap.state.elapsedSeconds /
      Math.max(0.05, steppedLeap.state.durationSeconds);

    // Phoenix Flight Beat 2: Slam down at the center of `impactPoint`, shake camera, SFX, burn patch & circle AoE!
    if (
      isPhoenix &&
      !nextLeap.touchdownEmitted &&
      phoenixProgress >= PHOENIX_TOUCHDOWN_PROGRESS
    ) {
      const impactPos = nextLeap.impactPoint ?? steppedLeap.position;
      const slideDx = nextLeap.to.x - impactPos.x;
      const slideDy = nextLeap.to.y - impactPos.y;
      const slideLen = Math.hypot(slideDx, slideDy);
      const slideDir =
        slideLen > 0.05
          ? { x: slideDx / slideLen, y: slideDy / slideLen }
          : (nextLeap.aimDir ?? { x: 1, y: 0 });
      const impactAngle = Math.atan2(slideDir.y, slideDir.x);
      const impactRadius = nextLeap.slamRadius;
      const impactDmg = Math.max(
        1,
        Math.round(baseAttackDamage * nextLeap.slamDamageRatio),
      );
      nextLeap = {
        ...nextLeap,
        slideSegmentsEmitted: 1,
        touchdownEmitted: true,
      };
      emitDomainEvent(arena.eventBuffer, {
        actorId: "player",
        amount: chargeRatio,
        castId: "phoenix-impact",
        depth: 0,
        kind: "airborne-landed",
        origin: { ...impactPos },
        originEntityKind: "player",
        tags: ["movement:leap", "landing-slam", "visual:phoenix-impact"],
        team: "player",
      });
      arena.activeEffects.push({
        affinity: "ember",
        angle: impactAngle,
        color: "#f97316",
        durationSeconds: 0.72 + chargeRatio * 0.2,
        id: `phoenix-impact-${arena.nextEffectIdRef.value}`,
        kind: "nova",
        origin: { ...impactPos },
        radius: impactRadius,
        remainingSeconds: 0.72 + chargeRatio * 0.2,
        visualParticleSlot: "evo-phoenix-impact-burst",
        visualSourceKey: "player-ability" as const,
      });
      arena.nextEffectIdRef.value += 1;
      const impactHitIds = arena.enemies
        .filter((e) => {
          const arch = ENEMY_ARCHETYPES[e.kind];
          const enemyRadius = arch.radius * (e.isAlpha ? 1.28 : 1);
          return (
            Math.hypot(
              e.position.x - impactPos.x,
              e.position.y - impactPos.y,
            ) <=
            impactRadius + enemyRadius
          );
        })
        .map((e) => e.id);
      for (const enemyId of impactHitIds) {
        const enemy = arena.enemies.find((e) => e.id === enemyId);
        const dx = enemy ? enemy.position.x - impactPos.x : slideDir.x;
        const dy = enemy ? enemy.position.y - impactPos.y : slideDir.y;
        const len = Math.hypot(dx, dy) || 1;
        resolveAuthoritativeEnemyHit(arena, {
          actorId: "player",
          castId: "phoenix-impact",
          critChance: 0,
          critMultiplier: 1,
          depth: 0,
          impactStatuses: ["burn"],
          knockbackDir: { x: dx / len, y: dy / len },
          knockbackDist: 0.7 + chargeRatio * 0.55,
          origin: { ...impactPos },
          originEntityKind: "player",
          rawDamage: impactDmg,
          resolveCollision,
          rng,
          tags: ["movement:leap", "slam"],
          targetEnemyId: enemyId,
          team: "player",
        });
      }
    } else if (isPhoenix && nextLeap.touchdownEmitted && !steppedLeap.landed) {
      // Phoenix Flight Beat 3: Live burning fire trail dropped strictly from `impactPoint` forward to `to`!
      const slideU = Math.min(
        1,
        (phoenixProgress - PHOENIX_TOUCHDOWN_PROGRESS) /
          (1 - PHOENIX_TOUCHDOWN_PROGRESS),
      );
      const totalSegments = 5;
      const desiredSegments = Math.min(
        totalSegments,
        1 + Math.floor(slideU * (totalSegments - 1) + 0.01),
      );
      const emittedSoFar = nextLeap.slideSegmentsEmitted ?? 1;
      if (desiredSegments > emittedSoFar) {
        const impactPos = nextLeap.impactPoint ?? nextLeap.from;
        const slideDx = nextLeap.to.x - impactPos.x;
        const slideDy = nextLeap.to.y - impactPos.y;
        const slideLen = Math.hypot(slideDx, slideDy);
        const slideDir =
          slideLen > 0.05
            ? { x: slideDx / slideLen, y: slideDy / slideLen }
            : (nextLeap.aimDir ?? { x: 1, y: 0 });
        for (let seg = emittedSoFar + 1; seg <= desiredSegments; seg += 1) {
          const frac = (seg - 1) / (totalSegments - 1);
          const trailPos = {
            x: impactPos.x + (nextLeap.to.x - impactPos.x) * frac,
            y: impactPos.y + (nextLeap.to.y - impactPos.y) * frac,
          };
          emitDomainEvent(arena.eventBuffer, {
            actorId: "player",
            amount: chargeRatio,
            castId: `phoenix-trail-${seg}`,
            depth: 0,
            kind: "movement-executed",
            origin: trailPos,
            originEntityKind: "player",
            tags: ["movement:leap", "visual:phoenix-trail"],
            team: "player",
          });
          // Sweep damage + forward push to enemies caught along the burning slide
          const sweepHitIds = arena.enemies
            .filter((e) => {
              const arch = ENEMY_ARCHETYPES[e.kind];
              return (
                Math.hypot(
                  e.position.x - trailPos.x,
                  e.position.y - trailPos.y,
                ) <=
                1.5 + arch.radius * (e.isAlpha ? 1.28 : 1)
              );
            })
            .map((e) => e.id);
          const sweepDmg = Math.max(1, Math.round(baseAttackDamage * 0.42));
          for (const enemyId of sweepHitIds) {
            resolveAuthoritativeEnemyHit(arena, {
              actorId: "player",
              castId: "phoenix-slide",
              critChance: 0,
              critMultiplier: 1,
              depth: 0,
              impactStatuses: ["burn"],
              knockbackDir: slideDir,
              knockbackDist: 0.75,
              origin: { ...trailPos },
              originEntityKind: "player",
              rawDamage: sweepDmg,
              resolveCollision,
              rng,
              tags: ["movement:leap", "slam"],
              targetEnemyId: enemyId,
              team: "player",
            });
          }
        }
        nextLeap = { ...nextLeap, slideSegmentsEmitted: desiredSegments };
      }
    }

    if (steppedLeap.landed) {
      const landingPos = steppedLeap.position;
      const slamRadius = steppedLeap.state.slamRadius;
      const originRef = isPhoenix
        ? (steppedLeap.state.impactPoint ?? steppedLeap.state.from)
        : steppedLeap.state.from;
      const travelDx = landingPos.x - originRef.x;
      const travelDy = landingPos.y - originRef.y;
      const travelLen = Math.hypot(travelDx, travelDy);
      const swoopDir =
        travelLen > 0.05
          ? { x: travelDx / travelLen, y: travelDy / travelLen }
          : (steppedLeap.state.aimDir ?? { x: 1, y: 0 });
      const swoopAngle = Math.atan2(swoopDir.y, swoopDir.x);
      const slamDmg = Math.max(
        1,
        Math.round(baseAttackDamage * steppedLeap.state.slamDamageRatio),
      );
      emitDomainEvent(arena.eventBuffer, {
        actorId: "player",
        amount: isMonolith || isPhoenix ? chargeRatio : undefined,
        castId: "leap-land",
        depth: 0,
        kind: "airborne-landed",
        origin: { ...landingPos },
        originEntityKind: "player",
        tags: [
          "movement:leap",
          "landing-slam",
          ...(isMonolith ? ["visual:monolith"] : []),
          ...(isPhoenix ? ["visual:phoenix-finish"] : []),
        ],
        team: "player",
      });
      const fxDuration = isMonolith
        ? 1.45 + chargeRatio * 0.35
        : isPhoenix
          ? 0.85 + chargeRatio * 0.2
          : 0.3;
      const fxColor = isMonolith
        ? "#f59e0b"
        : isPhoenix
          ? "#f97316"
          : "#22c55e";
      if (
        !isMonolith &&
        !isPhoenix &&
        slamRadius > 0 &&
        steppedLeap.state.slamDamageRatio > 0
      ) {
        pushVisualCue(
          arena.visualCues,
          arena.nextCueRef,
          arena.budgets.maxVisualCues,
          {
            color: fxColor,
            durationSeconds: 0.4,
            kind: "ground-bounce-ring",
            label: "Leap Slam",
            layer: "hit",
            origin: { ...landingPos },
            radius: slamRadius,
            remainingSeconds: 0.4,
          },
        );
      }
      if (
        isMonolith ||
        isPhoenix ||
        (slamRadius > 0 && steppedLeap.state.slamDamageRatio > 0)
      ) {
        const effectId = isMonolith
          ? `monolith-crash-${arena.nextEffectIdRef.value}`
          : isPhoenix
            ? `phoenix-crash-${arena.nextEffectIdRef.value}`
            : `leap-slam-${arena.nextEffectIdRef.value}`;
        arena.activeEffects.push({
          affinity: isMonolith ? "verdant" : isPhoenix ? "ember" : null,
          angle: isPhoenix ? swoopAngle : 0,
          color: fxColor,
          durationSeconds: fxDuration,
          id: effectId,
          kind: "nova",
          origin: { ...landingPos },
          radius: isPhoenix ? Math.max(2.4, slamRadius * 0.92) : slamRadius,
          remainingSeconds: fxDuration,
          ...(isMonolith
            ? {
                visualParticleSlot: "evo-quake-crater",
                visualSourceKey: "player-ability" as const,
              }
            : isPhoenix
              ? {
                  visualParticleSlot: "evo-phoenix",
                  visualSourceKey: "player-ability" as const,
                }
              : {}),
        });
        arena.nextEffectIdRef.value += 1;
      }

      if (steppedLeap.state.slamDamageRatio > 0) {
        const hitIds = arena.enemies
          .filter((e) => {
            const arch = ENEMY_ARCHETYPES[e.kind];
            const enemyRadius = arch.radius * (e.isAlpha ? 1.28 : 1);
            return (
              Math.hypot(
                e.position.x - landingPos.x,
                e.position.y - landingPos.y,
              ) <=
              (isPhoenix ? slamRadius * 0.9 : slamRadius) + enemyRadius
            );
          })
          .map((e) => e.id);
        for (const enemyId of hitIds) {
          const enemy = arena.enemies.find((e) => e.id === enemyId);
          const dx = isPhoenix
            ? swoopDir.x
            : enemy
              ? enemy.position.x - landingPos.x
              : 1;
          const dy = isPhoenix
            ? swoopDir.y
            : enemy
              ? enemy.position.y - landingPos.y
              : 0;
          const len = Math.hypot(dx, dy) || 1;
          resolveAuthoritativeEnemyHit(arena, {
            actorId: "player",
            castId: "leap-slam",
            critChance: 0,
            critMultiplier: 1,
            depth: 0,
            impactStatuses: isMonolith ? ["stun"] : isPhoenix ? ["burn"] : [],
            knockbackDir: { x: dx / len, y: dy / len },
            knockbackDist:
              isMonolith || isPhoenix ? 0.9 + chargeRatio * 0.95 : 0.45,
            origin: { ...landingPos },
            originEntityKind: "player",
            rawDamage: isPhoenix ? Math.round(slamDmg * 0.72) : slamDmg,
            resolveCollision,
            rng,
            tags: ["movement:leap", "slam"],
            targetEnemyId: enemyId,
            team: "player",
          });
        }
      }
      if (
        steppedLeap.state.deferredCooldownAbilityId &&
        typeof steppedLeap.state.deferredCooldownSeconds === "number" &&
        steppedLeap.state.deferredCooldownSeconds > 0
      ) {
        completedCooldowns.push({
          abilityId: steppedLeap.state.deferredCooldownAbilityId,
          cooldownSeconds: steppedLeap.state.deferredCooldownSeconds,
        });
      }
      nextLeap = null;
    }
  }

  // 1b. Step active underground Burrow tunnel: disrupt enemies passed beneath & erupt with knockback at destination
  if (nextBurrow?.active) {
    const steppedBurrow = stepBurrowState(nextBurrow, dtSeconds);
    nextBurrow = steppedBurrow.state;
    playerPositionOverride = steppedBurrow.position;

    // Spawn branching mycelium offshoots that shoot out sideways and drop Seeds along the tunnel
    if (
      nextBurrow.visualTheme === "mycelium" &&
      steppedBurrow.spawnedOffshoots.length > 0
    ) {
      for (const branch of steppedBurrow.spawnedOffshoots) {
        const bdx = branch.tip.x - branch.origin.x;
        const bdy = branch.tip.y - branch.origin.y;
        const bLen = Math.hypot(bdx, bdy);
        const bAngle = Math.atan2(bdy, bdx);
        emitDomainEvent(arena.eventBuffer, {
          actorId: "player",
          castId: "burrow-offshoot",
          depth: 0,
          kind: "movement-executed",
          origin: { ...branch.tip },
          originEntityKind: "player",
          tags: ["movement:burrow", "mycelium-seed-offshoot"],
          team: "player",
        });
        pushVisualCue(
          arena.visualCues,
          arena.nextCueRef,
          arena.budgets.maxVisualCues,
          {
            color: "#fbbf24",
            durationSeconds: 0.42,
            kind: "field-ring",
            label: "Spore Offshoot",
            layer: "hit",
            origin: { ...branch.tip },
            radius: 0.95,
            remainingSeconds: 0.42,
          },
        );
        arena.activeEffects.push({
          affinity: "verdant",
          angle: bAngle,
          color: "#a855f7",
          durationSeconds: 1.05,
          id: `mycelium-offshoot-${arena.nextEffectIdRef.value}`,
          kind: "nova",
          origin: { ...branch.origin },
          radius: bLen,
          remainingSeconds: 1.05,
          visualParticleSlot: "evo-mycelium-bloom",
          visualSourceKey: "player-ability",
        });
        arena.nextEffectIdRef.value += 1;
      }
    }

    // Disrupt any enemy passed beneath along this tick's tunnel segment (once per enemy per burrow)
    const passedSet = new Set(nextBurrow.passedEnemyIds);
    const newlyPassedIds: string[] = [];
    for (const enemy of arena.enemies) {
      if (passedSet.has(enemy.id)) continue;
      const arch = ENEMY_ARCHETYPES[enemy.kind];
      const hitDist =
        nextBurrow.passRadius + arch.radius * (enemy.isAlpha ? 1.28 : 1);
      if (
        pointToSegmentDistance(
          enemy.position,
          steppedBurrow.prevPosition,
          steppedBurrow.position,
        ) <= hitDist
      ) {
        passedSet.add(enemy.id);
        newlyPassedIds.push(enemy.id);
      }
    }

    if (newlyPassedIds.length > 0) {
      nextBurrow = {
        ...nextBurrow,
        passedEnemyIds: [...passedSet],
      };
      const passDmg = Math.max(
        1,
        Math.round(baseAttackDamage * nextBurrow.passDamageRatio),
      );
      for (const enemyId of newlyPassedIds) {
        const enemy = arena.enemies.find((e) => e.id === enemyId);
        const originPos = enemy
          ? { ...enemy.position }
          : { ...steppedBurrow.position };
        const isWorldtreeBurrow = nextBurrow.visualTheme === "worldtree";
        const isMyceliumBurrow = nextBurrow.visualTheme === "mycelium";
        const isQuakeBurrow =
          nextBurrow.visualTheme === "quake" ||
          nextBurrow.visualTheme === "obelisk";
        let passColor = "#a16207";
        let passLabel = "Rumble";
        if (isWorldtreeBurrow) {
          passColor = "#16a34a";
          passLabel = "Root Surge";
        } else if (isMyceliumBurrow) {
          passColor = "#9333ea";
          passLabel = "Spore Surge";
        } else if (isQuakeBurrow) {
          passColor = "#f59e0b";
          passLabel = "Quake Rumble";
        }
        pushVisualCue(
          arena.visualCues,
          arena.nextCueRef,
          arena.budgets.maxVisualCues,
          {
            color: passColor,
            durationSeconds: 0.3,
            kind: "field-ring",
            label: passLabel,
            layer: "hit",
            origin: originPos,
            radius: 0.9,
            remainingSeconds: 0.3,
          },
        );
        resolveAuthoritativeEnemyHit(arena, {
          actorId: "player",
          castId: "burrow-pass",
          critChance: 0,
          critMultiplier: 1,
          depth: 0,
          impactStatuses: ["chill"],
          knockbackDir: { x: 0, y: 1 },
          knockbackDist: 0.3,
          origin: originPos,
          originEntityKind: "player",
          rawDamage: passDmg,
          resolveCollision,
          rng,
          tags: ["movement:burrow", "underground-pass"],
          targetEnemyId: enemyId,
          team: "player",
        });
      }
    }

    if (steppedBurrow.emerged) {
      const eruptPos = steppedBurrow.position;
      const eruptRadius = steppedBurrow.state.eruptRadius;
      const eruptDmg = Math.max(
        1,
        Math.round(baseAttackDamage * steppedBurrow.state.eruptDamageRatio),
      );
      const knockbackDist = steppedBurrow.state.eruptKnockbackDist;
      const isWorldtreeBurrow = steppedBurrow.state.visualTheme === "worldtree";
      const isMyceliumBurrow = steppedBurrow.state.visualTheme === "mycelium";
      const isQuakeBurrow =
        steppedBurrow.state.visualTheme === "quake" ||
        steppedBurrow.state.visualTheme === "obelisk";
      emitDomainEvent(arena.eventBuffer, {
        actorId: "player",
        castId: "burrow-erupt",
        depth: 0,
        kind: "airborne-landed",
        origin: { ...eruptPos },
        originEntityKind: "player",
        tags: [
          "movement:burrow",
          "erupt",
          ...(isMyceliumBurrow ? ["visual:mycelium"] : []),
        ],
        team: "player",
      });
      let eruptColor = "#a16207";
      let eruptLabel = "Burrow Erupt!";
      let eruptCueSeconds = 0.45;
      let eruptFxSeconds = 0.35;
      if (isWorldtreeBurrow) {
        eruptColor = "#16a34a";
        eruptLabel = "Rootbloom!";
        eruptCueSeconds = 0.55;
        eruptFxSeconds = 0.6;
      } else if (isMyceliumBurrow) {
        eruptColor = "#9333ea";
        eruptLabel = "Royal Bloom!";
        eruptCueSeconds = 0.65;
        eruptFxSeconds = 0.85;
      } else if (isQuakeBurrow) {
        eruptColor = "#f59e0b";
        eruptLabel = "Quake Erupt!";
        eruptCueSeconds = 0.55;
        eruptFxSeconds = 1.05;
      }
      pushVisualCue(
        arena.visualCues,
        arena.nextCueRef,
        arena.budgets.maxVisualCues,
        {
          color: eruptColor,
          durationSeconds: eruptCueSeconds,
          kind: "ground-bounce-ring",
          label: eruptLabel,
          layer: "hit",
          origin: { ...eruptPos },
          radius: eruptRadius,
          remainingSeconds: eruptCueSeconds,
        },
      );
      let eruptParticleSlot: string | undefined;
      if (isWorldtreeBurrow) eruptParticleSlot = "rootway-bloom";
      else if (isMyceliumBurrow) eruptParticleSlot = "evo-mycelium-bloom";
      else if (isQuakeBurrow) eruptParticleSlot = "evo-quake-crater";
      if (isMyceliumBurrow) {
        arena.activeEffects.push({
          affinity: "verdant",
          angle: 0,
          color: "#9333ea",
          durationSeconds: 1.05,
          id: `burrow-mycelium-court-${arena.nextEffectIdRef.value}`,
          kind: "nova",
          origin: { ...eruptPos },
          radius: eruptRadius * 1.12,
          remainingSeconds: 1.05,
          visualParticleSlot: "evo-mycelium-court",
          visualSourceKey: "player-ability",
        });
        arena.nextEffectIdRef.value += 1;
      }
      arena.activeEffects.push({
        affinity:
          isWorldtreeBurrow || isQuakeBurrow || isMyceliumBurrow
            ? "verdant"
            : null,
        angle: 0,
        color: isWorldtreeBurrow ? "#22c55e" : eruptColor,
        durationSeconds: eruptFxSeconds,
        id: `burrow-erupt-${arena.nextEffectIdRef.value}`,
        kind: "nova",
        origin: { ...eruptPos },
        radius: eruptRadius,
        remainingSeconds: eruptFxSeconds,
        ...(eruptParticleSlot
          ? {
              visualParticleSlot: eruptParticleSlot,
              visualSourceKey: "player-ability",
            }
          : {}),
      });
      arena.nextEffectIdRef.value += 1;

      const eruptHitIds = arena.enemies
        .filter((e) => {
          const arch = ENEMY_ARCHETYPES[e.kind];
          return (
            Math.hypot(e.position.x - eruptPos.x, e.position.y - eruptPos.y) <=
            eruptRadius + arch.radius * (e.isAlpha ? 1.28 : 1)
          );
        })
        .map((e) => e.id);
      for (const enemyId of eruptHitIds) {
        const enemy = arena.enemies.find((e) => e.id === enemyId);
        const dx = enemy ? enemy.position.x - eruptPos.x : 1;
        const dy = enemy ? enemy.position.y - eruptPos.y : 0;
        const len = Math.hypot(dx, dy);
        const dir = len > 0.01 ? { x: dx / len, y: dy / len } : { x: 1, y: 0 };
        resolveAuthoritativeEnemyHit(arena, {
          actorId: "player",
          castId: "burrow-erupt",
          critChance: 0,
          critMultiplier: 1,
          depth: 0,
          impactStatuses: [],
          knockbackDir: dir,
          knockbackDist,
          origin: { ...eruptPos },
          originEntityKind: "player",
          rawDamage: eruptDmg,
          resolveCollision,
          rng,
          tags: ["movement:burrow", "erupt", "knockback"],
          targetEnemyId: enemyId,
          team: "player",
        });
      }
      nextBurrow = null;
    }
  }

  // 1c. Step multi-tick movement effects (backstep-bombs, bull-rush, flicker-strike, cyclone, ramming-roll, delayed-warp)
  const survivingEffects: ActiveMovementEffect[] = [];
  for (const fx of runtime.activeMovementEffects ?? []) {
    if (fx.kind === "backstep-bombs") {
      const remaining = fx.remainingSeconds - dtSeconds;
      if (remaining > 0) {
        survivingEffects.push({ ...fx, remainingSeconds: remaining });
        continue;
      }
      const dmg = Math.max(1, Math.round(baseAttackDamage * fx.damageRatio));
      const bombColor = fx.color ?? "#6366f1";
      const bombLabel = fx.label ?? "Shock Bomb";
      const bombStatus = fx.statusId ?? "shock";
      for (const bomb of fx.bombs) {
        pushVisualCue(
          arena.visualCues,
          arena.nextCueRef,
          arena.budgets.maxVisualCues,
          {
            color: bombColor,
            durationSeconds: 0.35,
            kind: "ground-bounce-ring",
            label: bombLabel,
            layer: "hit",
            origin: bomb,
            radius: fx.radius,
            remainingSeconds: 0.35,
          },
        );
        if (fx.explosionVfx) {
          arena.activeEffects.push({
            affinity: bombStatus === "burn" ? "ember" : null,
            angle: 0,
            color: bombColor,
            durationSeconds: 0.42,
            id: `backstep-blast-${arena.nextEffectIdRef.value}`,
            kind: "nova",
            origin: { ...bomb },
            radius: fx.radius * 1.05,
            remainingSeconds: 0.42,
            visualParticleSlot: fx.explosionVfx,
            visualSourceKey: "player-ability" as const,
          });
          arena.nextEffectIdRef.value += 1;
        }
        const hitIds = arena.enemies
          .filter((e) => {
            const arch = ENEMY_ARCHETYPES[e.kind];
            return (
              Math.hypot(e.position.x - bomb.x, e.position.y - bomb.y) <=
              fx.radius + arch.radius * (e.isAlpha ? 1.28 : 1)
            );
          })
          .map((e) => e.id);
        for (const enemyId of hitIds) {
          resolveAuthoritativeEnemyHit(arena, {
            actorId: "player",
            castId: `backstep-${fx.id}`,
            critChance: 0,
            critMultiplier: 1,
            depth: 0,
            impactStatuses: [bombStatus],
            knockbackDir: { x: 1, y: 0 },
            knockbackDist: 0.35,
            origin: bomb,
            originEntityKind: "world",
            rawDamage: dmg,
            resolveCollision,
            rng,
            tags: ["movement:backstep", "bomb"],
            targetEnemyId: enemyId,
            team: "player",
          });
        }
      }
      const firstBomb = fx.bombs[0];
      if (firstBomb && bombStatus === "burn") {
        emitDomainEvent(arena.eventBuffer, {
          actorId: "player",
          castId: `backstep-${fx.id}`,
          depth: 0,
          kind: "movement-executed",
          origin: { ...firstBomb },
          originEntityKind: "world",
          tags: ["movement:backstep", "backstep-bomb-detonate"],
          team: "player",
        });
      }
      continue;
    }

    if (fx.kind === "bull-rush") {
      const nextElapsed = fx.elapsedSeconds + dtSeconds;
      const isHeld = Boolean(fx.heldMode);
      const rawDirX = fx.to.x - fx.from.x;
      const rawDirY = fx.to.y - fx.from.y;
      const rawLen = Math.hypot(rawDirX, rawDirY) || 1;
      const fallbackDir: GridPoint = {
        x: rawDirX / rawLen,
        y: rawDirY / rawLen,
      };

      let pos: GridPoint;
      let aimDir = fx.aimDir ?? fallbackDir;
      let nextSpeed = fx.currentSpeed ?? fx.baseSpeed ?? 8.5;
      let speedRatio = fx.speedRatio ?? 0;
      let shouldSlam = false;
      let pathPoints = fx.pathPoints;

      if (isHeld) {
        const baseSpeed = Math.max(4, fx.baseSpeed ?? 8.5);
        const maxSpeed = Math.max(baseSpeed, fx.maxSpeed ?? 21);
        const accel = Math.max(2, fx.accelPerSecond ?? 12);
        const minHold = Math.max(0.12, fx.minHoldDurationSeconds ?? 0.38);
        const maxHold =
          typeof fx.maxHoldDurationSeconds === "number" &&
          fx.maxHoldDurationSeconds > 0
            ? Math.max(minHold, fx.maxHoldDurationSeconds)
            : undefined;
        aimDir = steerChargeHeading(
          aimDir,
          playerMoveInput,
          BULL_RUSH_TURN_RATE_RAD_PER_SEC * dtSeconds,
        );
        nextSpeed = Math.min(maxSpeed, nextSpeed + accel * dtSeconds);
        speedRatio =
          maxSpeed > baseSpeed
            ? Math.max(
                0,
                Math.min(1, (nextSpeed - baseSpeed) / (maxSpeed - baseSpeed)),
              )
            : 1;
        const stepDist = nextSpeed * dtSeconds;
        const candidate: GridPoint = {
          x: fx.position.x + aimDir.x * stepDist,
          y: fx.position.y + aimDir.y * stepDist,
        };
        const swept = sweepPointWithCollision(
          fx.position,
          candidate,
          resolveCollision,
        );
        pos = swept.position;
        const movedDist = Math.hypot(
          pos.x - fx.position.x,
          pos.y - fx.position.y,
        );
        const hitWall =
          nextElapsed >= 0.14 && stepDist > 0.01 && movedDist < stepDist * 0.18;
        const hitMaxHold = maxHold !== undefined && nextElapsed >= maxHold;
        shouldSlam =
          hitWall ||
          hitMaxHold ||
          (Boolean(fx.releaseRequested) && nextElapsed >= minHold);

        const prevPts = pathPoints ?? [{ ...fx.from }];
        const lastPt = prevPts[prevPts.length - 1];
        if (!lastPt || Math.hypot(pos.x - lastPt.x, pos.y - lastPt.y) >= 0.45) {
          pathPoints =
            prevPts.length >= MAX_BULL_RUSH_PATH_POINTS
              ? [...prevPts.slice(-(MAX_BULL_RUSH_PATH_POINTS - 1)), { ...pos }]
              : [...prevPts, { ...pos }];
        } else {
          pathPoints = prevPts;
        }
      } else {
        const clampedElapsed = Math.min(fx.durationSeconds, nextElapsed);
        const t = clampedElapsed / fx.durationSeconds;
        pos = {
          x: fx.from.x + (fx.to.x - fx.from.x) * t,
          y: fx.from.y + (fx.to.y - fx.from.y) * t,
        };
        speedRatio = Math.min(1, t);
        shouldSlam =
          clampedElapsed >= fx.durationSeconds || Boolean(fx.releaseRequested);
      }

      playerPositionOverride = pos;
      const shouldCarryEnemies = fx.carryEnemies !== false;
      const dragIds = new Set(fx.draggedEnemyIds);
      if (shouldCarryEnemies) {
        for (let i = 0; i < arena.enemies.length; i += 1) {
          const e = arena.enemies[i];
          if (!e) continue;
          const arch = ENEMY_ARCHETYPES[e.kind];
          if (
            dragIds.has(e.id) ||
            Math.hypot(e.position.x - pos.x, e.position.y - pos.y) <=
              fx.radius + arch.radius * (e.isAlpha ? 1.28 : 1)
          ) {
            dragIds.add(e.id);
            arena.enemies[i] = {
              ...e,
              position: resolveCollision({
                x: pos.x + aimDir.x * 0.85,
                y: pos.y + aimDir.y * 0.85,
              }),
            };
          }
        }
      }
      if (!shouldSlam) {
        survivingEffects.push({
          ...fx,
          aimDir,
          currentSpeed: nextSpeed,
          draggedEnemyIds: shouldCarryEnemies ? [...dragIds] : [],
          elapsedSeconds: nextElapsed,
          pathPoints,
          position: pos,
          speedRatio,
          to: isHeld
            ? { x: pos.x + aimDir.x * 2.5, y: pos.y + aimDir.y * 2.5 }
            : fx.to,
        });
        continue;
      }
      // End shockwave slam + stun (and mini explosion + status when configured)
      const isFlameRush = fx.visualTheme === "flame";
      const slamColor = fx.color ?? (isFlameRush ? "#f97316" : "#b45309");
      const slamRadius = fx.shockwaveRadius * (1 + speedRatio * 0.25);
      const slamScale = isHeld ? 1 + speedRatio * 0.65 : 1;
      emitDomainEvent(arena.eventBuffer, {
        actorId: "player",
        amount: speedRatio,
        castId: `rush-${fx.id}`,
        depth: 0,
        kind: "movement-executed",
        origin: { ...pos },
        originEntityKind: "player",
        tags: isFlameRush
          ? ["movement:bull-rush", "bull-rush-slam", "flame-rush"]
          : ["movement:bull-rush", "bull-rush-slam"],
        team: "player",
      });
      let slamLabel = speedRatio >= 0.7 ? "CRASH!" : "SLAM!";
      if (isFlameRush) {
        slamLabel = speedRatio >= 0.7 ? "BOOM!" : "IGNITE!";
      }
      pushVisualCue(
        arena.visualCues,
        arena.nextCueRef,
        arena.budgets.maxVisualCues,
        {
          color: slamColor,
          durationSeconds: 0.45,
          kind: "ground-bounce-ring",
          label: slamLabel,
          layer: "hit",
          origin: pos,
          radius: slamRadius,
          remainingSeconds: 0.45,
        },
      );
      if (fx.explosionVfx) {
        arena.activeEffects.push({
          affinity: isFlameRush || fx.statusId === "burn" ? "ember" : null,
          angle: 0,
          color: slamColor,
          durationSeconds: 0.46,
          id: `rush-blast-${arena.nextEffectIdRef.value}`,
          kind: "nova",
          origin: { ...pos },
          radius: slamRadius * 1.12,
          remainingSeconds: 0.46,
          visualParticleSlot: fx.explosionVfx,
          visualSourceKey: "player-ability" as const,
        });
        arena.nextEffectIdRef.value += 1;
      }
      const dmg = Math.max(
        1,
        Math.round(baseAttackDamage * fx.damageRatio * slamScale),
      );
      const slamStatuses: ExtendedStatusId[] =
        fx.statusId && fx.statusId !== "stun"
          ? [fx.statusId, "stun"]
          : ["stun"];
      const slamStatusSpecs: CompiledPowerStatusSpec[] | undefined =
        fx.statusId === "burn"
          ? [
              {
                durationSeconds: 3,
                id: "burn",
                magnitude: Math.max(1, Math.round(baseAttackDamage * 0.16)),
                stacks: 1,
              },
            ]
          : undefined;
      const hitIds = arena.enemies
        .filter((e) => {
          const arch = ENEMY_ARCHETYPES[e.kind];
          return (
            dragIds.has(e.id) ||
            Math.hypot(e.position.x - pos.x, e.position.y - pos.y) <=
              slamRadius + arch.radius * (e.isAlpha ? 1.28 : 1)
          );
        })
        .map((e) => e.id);
      for (const enemyId of hitIds) {
        resolveAuthoritativeEnemyHit(arena, {
          actorId: "player",
          castId: `rush-${fx.id}`,
          critChance: 0,
          critMultiplier: 1,
          depth: 0,
          impactStatuses: slamStatuses,
          ...(slamStatusSpecs ? { impactStatusSpecs: slamStatusSpecs } : {}),
          knockbackDir: aimDir,
          knockbackDist: 0.85 + speedRatio * 0.65,
          origin: pos,
          originEntityKind: "player",
          rawDamage: dmg,
          resolveCollision,
          rng,
          tags: ["movement:bull-rush", "slam"],
          targetEnemyId: enemyId,
          team: "player",
        });
      }
      if (
        fx.deferredCooldownAbilityId &&
        typeof fx.deferredCooldownSeconds === "number" &&
        fx.deferredCooldownSeconds > 0
      ) {
        completedCooldowns.push({
          abilityId: fx.deferredCooldownAbilityId,
          cooldownSeconds: fx.deferredCooldownSeconds,
        });
      }
      continue;
    }

    if (fx.kind === "flicker-strike") {
      const nextAcc = fx.tickAccumulator + dtSeconds;
      if (nextAcc < fx.hopIntervalSeconds) {
        survivingEffects.push({ ...fx, tickAccumulator: nextAcc });
        continue;
      }
      const inRange = (e: (typeof arena.enemies)[number]): boolean =>
        Math.hypot(e.position.x - fx.lastPos.x, e.position.y - fx.lastPos.y) <=
        fx.maxHopRange;
      const hasSweptLos = (e: (typeof arena.enemies)[number]): boolean => {
        if (resolveHardBoundary) {
          const hard = resolveHardBoundary(fx.lastPos, e.position);
          return (
            Math.hypot(hard.x - e.position.x, hard.y - e.position.y) < 0.05
          );
        }
        return !sweepPointWithCollision(
          fx.lastPos,
          e.position,
          resolveCollision,
        ).blocked;
      };
      const unvisited = arena.enemies.filter(
        (e) =>
          !fx.visitedEnemyIds.includes(e.id) && inRange(e) && hasSweptLos(e),
      );
      const pool =
        unvisited.length > 0
          ? unvisited
          : arena.enemies.filter((e) => inRange(e) && hasSweptLos(e));
      pool.sort(
        (a, b) =>
          Math.hypot(a.position.x - fx.lastPos.x, a.position.y - fx.lastPos.y) -
          Math.hypot(b.position.x - fx.lastPos.x, b.position.y - fx.lastPos.y),
      );
      const target = pool[0];
      if (!target) continue;
      const flankCandidate: GridPoint = {
        x: target.position.x - 0.55,
        y: target.position.y,
      };
      const hopPos = resolveHardBoundary
        ? resolveTeleportThroughInterior(
            fx.lastPos,
            flankCandidate,
            resolveCollision,
            resolveHardBoundary,
          )
        : (() => {
            const flankSweep = sweepPointWithCollision(
              fx.lastPos,
              flankCandidate,
              resolveCollision,
            );
            return flankSweep.blocked
              ? sweepPointWithCollision(
                  fx.lastPos,
                  target.position,
                  resolveCollision,
                ).position
              : flankSweep.position;
          })();
      playerPositionOverride = hopPos;
      playerPositionOverrideIgnoresInterior = Boolean(resolveHardBoundary);
      pushVisualCue(
        arena.visualCues,
        arena.nextCueRef,
        arena.budgets.maxVisualCues,
        {
          color: "#d946ef",
          durationSeconds: 0.3,
          kind: "beam",
          label: "Chain Hop",
          layer: "trail",
          origin: fx.lastPos,
          radius: 0.14,
          remainingSeconds: 0.3,
          target: hopPos,
        },
      );
      const dmg = Math.max(1, Math.round(baseAttackDamage * fx.damageRatio));
      resolveAuthoritativeEnemyHit(arena, {
        actorId: "player",
        castId: `flicker-${fx.id}`,
        critChance: 0.25,
        critMultiplier: 1.5,
        depth: 0,
        impactStatuses: [],
        knockbackDir: { x: 1, y: 0 },
        knockbackDist: 0.25,
        origin: hopPos,
        originEntityKind: "player",
        rawDamage: dmg,
        resolveCollision,
        rng,
        tags: ["movement:flicker-strike"],
        targetEnemyId: target.id,
        team: "player",
      });
      const remainingHops = fx.hopsRemaining - 1;
      if (remainingHops > 0) {
        survivingEffects.push({
          ...fx,
          hopsRemaining: remainingHops,
          lastPos: hopPos,
          pathPoints: [...fx.pathPoints, hopPos],
          tickAccumulator: nextAcc - fx.hopIntervalSeconds,
          visitedEnemyIds: [...fx.visitedEnemyIds, target.id],
        });
      }
      continue;
    }

    if (fx.kind === "cyclone") {
      const nextElapsed = fx.elapsedSeconds + dtSeconds;
      const isHeld = Boolean(fx.heldMode);
      const maxDuration = isHeld
        ? (fx.maxHoldDurationSeconds ?? fx.durationSeconds)
        : fx.durationSeconds;
      const clampedElapsed = Math.min(maxDuration, nextElapsed);
      let nextDir = fx.dir;
      let pos: GridPoint;
      if (isHeld) {
        const curDir = fx.dir ?? { x: 1, y: 0 };
        nextDir = steerChargeHeading(curDir, playerMoveInput, 6.5 * dtSeconds);
        const stepDist = (fx.speed ?? 8.5) * dtSeconds;
        const candidate: GridPoint = {
          x: fx.position.x + nextDir.x * stepDist,
          y: fx.position.y + nextDir.y * stepDist,
        };
        const resolved = resolveCollision(candidate);
        pos = resolveHardBoundary
          ? resolveHardBoundary(fx.position, resolved)
          : resolved;
      } else {
        const t = clampedElapsed / Math.max(0.001, maxDuration);
        pos = {
          x: fx.from.x + (fx.to.x - fx.from.x) * t,
          y: fx.from.y + (fx.to.y - fx.from.y) * t,
        };
      }
      playerPositionOverride = pos;
      // Continuously pull nearby enemies into the fire tornado's swirling path
      if (fx.pullRadius && fx.pullStrength && fx.pullStrength > 0) {
        const pullR = fx.pullRadius;
        const maxPullStep = fx.pullStrength * dtSeconds;
        for (let i = 0; i < arena.enemies.length; i += 1) {
          const enemy = arena.enemies[i];
          if (!enemy) continue;
          const dx = pos.x - enemy.position.x;
          const dy = pos.y - enemy.position.y;
          const dist = Math.hypot(dx, dy);
          if (dist <= 0.45 || dist > pullR) continue;
          const falloff = 1 - Math.min(0.45, (dist / pullR) * 0.45);
          const pullDist = Math.min(dist - 0.4, maxPullStep * falloff);
          if (pullDist <= 0.001) continue;
          const candidate = {
            x: enemy.position.x + (dx / dist) * pullDist,
            y: enemy.position.y + (dy / dist) * pullDist,
          };
          const resolved = resolveCollision(candidate);
          const nextPos = resolveHardBoundary
            ? resolveHardBoundary(enemy.position, resolved)
            : resolved;
          arena.enemies[i] = { ...enemy, position: nextPos };
        }
      }
      const tickInterval = Math.max(0.06, fx.tickIntervalSeconds ?? 0.18);
      let nextAcc = fx.tickAccumulator + dtSeconds;
      if (nextAcc >= tickInterval) {
        nextAcc -= tickInterval;
        const dmg = Math.max(1, Math.round(baseAttackDamage * fx.damageRatio));
        const impactStatuses = fx.statusEffect ? [fx.statusEffect.kind] : [];
        const impactStatusSpecs = fx.statusEffect
          ? [
              {
                durationSeconds: fx.statusEffect.durationSeconds,
                id: fx.statusEffect.kind,
                magnitude: Math.max(
                  1,
                  Math.round(baseAttackDamage * fx.statusEffect.magnitude),
                ),
              },
            ]
          : undefined;
        const hitIds = arena.enemies
          .filter((e) => {
            const arch = ENEMY_ARCHETYPES[e.kind];
            return (
              Math.hypot(e.position.x - pos.x, e.position.y - pos.y) <=
              fx.radius + arch.radius * (e.isAlpha ? 1.28 : 1)
            );
          })
          .map((e) => e.id);
        for (const enemyId of hitIds) {
          resolveAuthoritativeEnemyHit(arena, {
            actorId: "player",
            castId: `cyclone-${fx.id}`,
            critChance: 0,
            critMultiplier: 1,
            depth: 0,
            impactStatuses,
            ...(impactStatusSpecs ? { impactStatusSpecs } : {}),
            knockbackDir: { x: 0, y: 0 },
            knockbackDist: fx.pullStrength ? 0 : 0.15,
            origin: pos,
            originEntityKind: "player",
            rawDamage: dmg,
            resolveCollision,
            rng,
            tags: ["movement:cyclone"],
            targetEnemyId: enemyId,
            team: "player",
          });
        }
      }
      const minHold = fx.minHoldDurationSeconds ?? 0.25;
      const shouldEnd = isHeld
        ? clampedElapsed >= maxDuration ||
          (Boolean(fx.releaseRequested) && clampedElapsed >= minHold)
        : clampedElapsed >= maxDuration;
      let nextEchoAcc = fx.echoAccumulator ?? 0;
      if (isHeld && fx.echoIntervalSeconds && fx.echoIntervalSeconds > 0) {
        nextEchoAcc += dtSeconds;
        if (nextEchoAcc >= fx.echoIntervalSeconds) {
          nextEchoAcc -= fx.echoIntervalSeconds;
          emitDomainEvent(arena.eventBuffer, {
            actorId: "player",
            castId: `cyclone-${fx.id}`,
            depth: 0,
            kind: "movement-executed",
            origin: { ...pos },
            originEntityKind: "player",
            tags: ["movement:cyclone", "cyclone-wisp"],
            team: "player",
          });
        }
      }
      if (!shouldEnd) {
        let nextTrail = fx.trailPoints;
        if (isHeld) {
          const prev = fx.trailPoints ?? [{ ...fx.from }];
          const last = prev[prev.length - 1];
          if (!last || Math.hypot(pos.x - last.x, pos.y - last.y) >= 0.45) {
            nextTrail = [...prev, { ...pos }].slice(-14);
          }
        }
        survivingEffects.push({
          ...fx,
          angle:
            fx.angle + dtSeconds * (fx.visualTheme === "solar-wheel" ? 22 : 16),
          ...(nextDir ? { dir: nextDir } : {}),
          ...(fx.echoIntervalSeconds !== undefined
            ? { echoAccumulator: nextEchoAcc }
            : {}),
          elapsedSeconds: clampedElapsed,
          position: pos,
          tickAccumulator: nextAcc,
          ...(nextTrail ? { trailPoints: nextTrail } : {}),
        });
      } else if (
        fx.deferredCooldownAbilityId &&
        typeof fx.deferredCooldownSeconds === "number" &&
        fx.deferredCooldownSeconds > 0
      ) {
        completedCooldowns.push({
          abilityId: fx.deferredCooldownAbilityId,
          cooldownSeconds: fx.deferredCooldownSeconds,
        });
      }
      continue;
    }

    if (fx.kind === "ramming-roll") {
      if (fx.heldMode && fx.phase === "charging") {
        const nextElapsed = fx.elapsedSeconds + dtSeconds;
        const maxCharge = Math.max(0.35, fx.maxChargeSeconds ?? 1.35);
        const chargeRatio = Math.min(1, nextElapsed / maxCharge);
        const inputLen = playerMoveInput
          ? Math.hypot(playerMoveInput.x, playerMoveInput.y)
          : 0;
        const nextAimDir =
          fx.visualTheme === "crag" && playerMoveInput && inputLen > 0.1
            ? {
                x: playerMoveInput.x / inputLen,
                y: playerMoveInput.y / inputLen,
              }
            : steerChargeHeading(
                fx.aimDir ?? fx.dir,
                playerMoveInput,
                5.0 * dtSeconds,
              );
        playerPositionOverride = fx.position;

        if (!fx.releaseRequested) {
          survivingEffects.push({
            ...fx,
            aimDir: nextAimDir,
            chargeRatio,
            dir: nextAimDir,
            elapsedSeconds: nextElapsed,
          });
          continue;
        }

        // Release: transition into rolling boulder phase locked in aimed direction,
        // scaling speed, travel duration, size, damage, and knockback with charge!
        const rollDir = nextAimDir;
        const rollRadius =
          fx.baseRadius + (fx.maxRadius - fx.baseRadius) * chargeRatio;
        const baseDur = fx.baseDurationSeconds ?? fx.durationSeconds;
        const maxDur = fx.maxDurationSeconds ?? baseDur;
        const baseSpd = fx.baseSpeed ?? fx.speed;
        const maxSpd = fx.maxSpeed ?? baseSpd;
        survivingEffects.push({
          ...fx,
          aimDir: rollDir,
          chargeRatio,
          damageRatio:
            (fx.baseDamageRatio ?? fx.damageRatio) +
            ((fx.maxDamageRatio ?? fx.damageRatio * 1.8) -
              (fx.baseDamageRatio ?? fx.damageRatio)) *
              chargeRatio,
          dir: rollDir,
          durationSeconds: baseDur + (maxDur - baseDur) * chargeRatio,
          elapsedSeconds: nextElapsed,
          knockbackDist:
            (fx.baseKnockbackDist ?? fx.knockbackDist) +
            ((fx.maxKnockbackDist ?? fx.knockbackDist * 1.9) -
              (fx.baseKnockbackDist ?? fx.knockbackDist)) *
              chargeRatio,
          maxRadius: Math.max(fx.baseRadius, rollRadius),
          phase: "rolling",
          rollElapsedSeconds: 0,
          speed: baseSpd + (maxSpd - baseSpd) * chargeRatio,
          visitedEnemyIds: [],
        });
        continue;
      }

      const isHeldRoll = Boolean(fx.heldMode && fx.phase === "rolling");
      const nextRollElapsed = isHeldRoll
        ? (fx.rollElapsedSeconds ?? 0) + dtSeconds
        : fx.elapsedSeconds + dtSeconds;
      const nextElapsed = fx.elapsedSeconds + dtSeconds;
      const progress = Math.min(1, nextRollElapsed / fx.durationSeconds);
      const chargeRatio = fx.chargeRatio ?? progress;
      const speedNow = isHeldRoll
        ? fx.speed * (1.0 - progress * 0.16)
        : fx.speed * (0.65 + progress * 0.75);
      const curRadius = isHeldRoll
        ? fx.maxRadius
        : fx.baseRadius + (fx.maxRadius - fx.baseRadius) * progress;
      const rawNext = {
        x: fx.position.x + fx.dir.x * speedNow * dtSeconds,
        y: fx.position.y + fx.dir.y * speedNow * dtSeconds,
      };
      const boundedNext: GridPoint = worldBounds
        ? {
            x: Math.min(
              worldBounds.maxX,
              Math.max(worldBounds.minX, rawNext.x),
            ),
            y: Math.min(
              worldBounds.maxY,
              Math.max(worldBounds.minY, rawNext.y),
            ),
          }
        : rawNext;
      const swept = sweepPointWithCollision(
        fx.position,
        boundedNext,
        resolveCollision,
      );
      const clampedNext = swept.position;
      playerPositionOverride = clampedNext;
      const stepDist = Math.hypot(
        rawNext.x - fx.position.x,
        rawNext.y - fx.position.y,
      );
      const movedDist = Math.hypot(
        clampedNext.x - fx.position.x,
        clampedNext.y - fx.position.y,
      );
      const hitWall =
        swept.blocked ||
        Math.hypot(clampedNext.x - rawNext.x, clampedNext.y - rawNext.y) >
          0.03 ||
        (stepDist > 0.02 && movedDist < stepDist * 0.55);

      // Held Crag Roll plows through enemies for its full duration before exploding!
      if (isHeldRoll) {
        const visited = new Set(fx.visitedEnemyIds ?? []);
        const plowHits = arena.enemies.filter((e) => {
          if (visited.has(e.id)) return false;
          const arch = ENEMY_ARCHETYPES[e.kind];
          return (
            Math.hypot(
              e.position.x - clampedNext.x,
              e.position.y - clampedNext.y,
            ) <=
            curRadius + arch.radius * (e.isAlpha ? 1.28 : 1)
          );
        });
        const bumpDmg = Math.max(
          1,
          Math.round(baseAttackDamage * (0.45 + chargeRatio * 0.4)),
        );
        for (const enemy of plowHits) {
          visited.add(enemy.id);
          const dx = enemy.position.x - clampedNext.x;
          const dy = enemy.position.y - clampedNext.y;
          const dlen = Math.hypot(dx, dy) || 1;
          resolveAuthoritativeEnemyHit(arena, {
            actorId: "player",
            castId: `roll-plow-${fx.id}`,
            critChance: 0,
            critMultiplier: 1,
            depth: 0,
            impactStatuses: ["stun"],
            knockbackDir: { x: dx / dlen, y: dy / dlen },
            knockbackDist: 2.4 + chargeRatio * 2.4,
            origin: clampedNext,
            originEntityKind: "player",
            rawDamage: bumpDmg,
            resolveCollision,
            rng,
            tags: ["movement:ramming-roll", "plow"],
            targetEnemyId: enemy.id,
            team: "player",
          });
        }
        if (!hitWall && nextRollElapsed < fx.durationSeconds) {
          survivingEffects.push({
            ...fx,
            elapsedSeconds: nextElapsed,
            position: clampedNext,
            rollElapsedSeconds: nextRollElapsed,
            visitedEnemyIds: [...visited],
          });
          continue;
        }
      } else {
        const hitEnemy = arena.enemies.find((e) => {
          const arch = ENEMY_ARCHETYPES[e.kind];
          return (
            Math.hypot(
              e.position.x - clampedNext.x,
              e.position.y - clampedNext.y,
            ) <=
            curRadius + arch.radius * (e.isAlpha ? 1.28 : 1)
          );
        });
        if (!hitWall && !hitEnemy && nextRollElapsed < fx.durationSeconds) {
          survivingEffects.push({
            ...fx,
            elapsedSeconds: nextElapsed,
            position: clampedNext,
          });
          continue;
        }
      }

      // Explosion burst + massive radial knockback
      const isCrag = fx.visualTheme === "crag";
      const blastRadius = isHeldRoll
        ? (fx.baseBlastRadius ?? 2.8) +
          ((fx.maxBlastRadius ?? 4.6) - (fx.baseBlastRadius ?? 2.8)) *
            chargeRatio
        : curRadius + 1.0;

      emitDomainEvent(arena.eventBuffer, {
        actorId: "player",
        amount: chargeRatio,
        castId: `roll-${fx.id}`,
        depth: 0,
        kind: "movement-executed",
        origin: { ...clampedNext },
        originEntityKind: "player",
        tags: [
          "movement:ramming-roll",
          "roll-detonate",
          ...(isCrag ? ["crag-detonate"] : []),
          ...(fx.visualTheme ? [`visual:${fx.visualTheme}`] : []),
        ],
        team: "player",
      });
      if (isCrag) {
        arena.activeEffects.push({
          affinity: "verdant",
          angle: 0,
          color: "#f59e0b",
          durationSeconds: 0.95,
          id: `crag-roll-crater-${arena.nextEffectIdRef.value}`,
          kind: "nova",
          origin: { ...clampedNext },
          radius: blastRadius * 0.95,
          remainingSeconds: 0.95,
          visualParticleSlot: "evo-quake-crater",
          visualSourceKey: "player-ability",
        });
        arena.nextEffectIdRef.value += 1;
        arena.activeEffects.push({
          affinity: "verdant",
          angle: 0,
          color: "#f59e0b",
          durationSeconds: 0.65,
          id: `crag-roll-burst-${arena.nextEffectIdRef.value}`,
          kind: "nova",
          origin: { ...clampedNext },
          radius: blastRadius,
          remainingSeconds: 0.65,
          visualParticleSlot: "evo-crag-burst",
          visualSourceKey: "player-ability",
        });
        arena.nextEffectIdRef.value += 1;
      } else {
        pushVisualCue(
          arena.visualCues,
          arena.nextCueRef,
          arena.budgets.maxVisualCues,
          {
            color: "#f59e0b",
            durationSeconds: 0.4,
            kind: "ground-bounce-ring",
            label: "IMPACT!",
            layer: "hit",
            origin: clampedNext,
            radius: blastRadius,
            remainingSeconds: 0.4,
          },
        );
      }

      const dmg = Math.max(1, Math.round(baseAttackDamage * fx.damageRatio));
      const impactIds = arena.enemies
        .filter((e) => {
          const arch = ENEMY_ARCHETYPES[e.kind];
          return (
            Math.hypot(
              e.position.x - clampedNext.x,
              e.position.y - clampedNext.y,
            ) <=
            blastRadius + arch.radius * (e.isAlpha ? 1.28 : 1)
          );
        })
        .map((e) => e.id);
      for (const enemyId of impactIds) {
        const enemy = arena.enemies.find((e) => e.id === enemyId);
        const dx = enemy ? enemy.position.x - clampedNext.x : fx.dir.x;
        const dy = enemy ? enemy.position.y - clampedNext.y : fx.dir.y;
        const dlen = Math.hypot(dx, dy) || 1;
        const knockbackDir = isHeldRoll
          ? { x: dx / dlen, y: dy / dlen }
          : fx.dir;
        resolveAuthoritativeEnemyHit(arena, {
          actorId: "player",
          castId: `roll-${fx.id}`,
          critChance: 0,
          critMultiplier: 1,
          depth: 0,
          impactStatuses: isHeldRoll ? ["stun"] : [],
          knockbackDir,
          knockbackDist: fx.knockbackDist,
          origin: clampedNext,
          originEntityKind: "player",
          rawDamage: dmg,
          resolveCollision,
          rng,
          tags: ["movement:ramming-roll", "impact"],
          targetEnemyId: enemyId,
          team: "player",
        });
      }
      if (
        fx.deferredCooldownAbilityId &&
        typeof fx.deferredCooldownSeconds === "number" &&
        fx.deferredCooldownSeconds > 0
      ) {
        completedCooldowns.push({
          abilityId: fx.deferredCooldownAbilityId,
          cooldownSeconds: fx.deferredCooldownSeconds,
        });
      }
      continue;
    }

    if (fx.kind === "delayed-warp") {
      const nextElapsed = fx.elapsedSeconds + dtSeconds;
      if (fx.visualTheme === "magma-pull") {
        const spitDuration = Math.max(0.08, fx.spitDurationSeconds ?? 0.32);
        const pullDuration = Math.max(0.06, fx.pullDurationSeconds ?? 0.16);
        const totalDuration = spitDuration + pullDuration;
        const accentColor = fx.color ?? "#ea580c";
        const travelDx = fx.arrivalPos.x - fx.originPos.x;
        const travelDy = fx.arrivalPos.y - fx.originPos.y;
        const travelLen = Math.hypot(travelDx, travelDy);
        const travelDir =
          travelLen > 0.01
            ? { x: travelDx / travelLen, y: travelDy / travelLen }
            : { x: 1, y: 0 };
        const dmg = Math.max(1, Math.round(baseAttackDamage * fx.damageRatio));
        const knockbackDist = fx.knockbackDist ?? 2.2;
        const impactStatus = (fx.statusId ?? "burn") as ExtendedStatusId;
        const hitSet = new Set(fx.hitEnemyIds ?? []);

        // Phase 1: spit the magma ball outward, knocking enemies back and burning them
        const prevBall = fx.ballPosition ?? fx.originPos;
        const spitT = Math.min(1, nextElapsed / spitDuration);
        const spitEase = 1 - (1 - spitT) ** 2;
        const nextBall: GridPoint = {
          x: fx.originPos.x + travelDx * spitEase,
          y: fx.originPos.y + travelDy * spitEase,
        };
        if (fx.elapsedSeconds < spitDuration) {
          for (const enemy of arena.enemies) {
            if (hitSet.has(enemy.id)) continue;
            const arch = ENEMY_ARCHETYPES[enemy.kind];
            const eRadius = arch.radius * (enemy.isAlpha ? 1.28 : 1);
            if (
              pointToSegmentDistance(enemy.position, prevBall, nextBall) >
              fx.radius + eRadius
            ) {
              continue;
            }
            hitSet.add(enemy.id);
            resolveAuthoritativeEnemyHit(arena, {
              actorId: "player",
              castId: `magma-pull-${fx.id}`,
              critChance: 0,
              critMultiplier: 1,
              depth: 0,
              impactStatuses: [impactStatus],
              knockbackDir: travelDir,
              knockbackDist,
              origin: nextBall,
              originEntityKind: "player",
              rawDamage: dmg,
              resolveCollision,
              rng,
              tags: ["movement:delayed-warp", "magma-pull-spit"],
              targetEnemyId: enemy.id,
              team: "player",
            });
          }
        }

        // Phase 2: rapidly pull the player into the magma ball
        if (nextElapsed >= spitDuration) {
          const pullStart = fx.pullStartPos ?? playerPos;
          const pullT = Math.min(
            1,
            (nextElapsed - spitDuration) / pullDuration,
          );
          const pullEase = pullT * pullT;
          const desiredPull: GridPoint = {
            x: pullStart.x + (fx.arrivalPos.x - pullStart.x) * pullEase,
            y: pullStart.y + (fx.arrivalPos.y - pullStart.y) * pullEase,
          };
          const pulled = sweepPointWithCollision(
            pullStart,
            desiredPull,
            resolveCollision,
          );
          playerPositionOverride = pulled.position;

          if (nextElapsed >= totalDuration) {
            pushVisualCue(
              arena.visualCues,
              arena.nextCueRef,
              arena.budgets.maxVisualCues,
              {
                color: accentColor,
                durationSeconds: 0.42,
                kind: "ground-bounce-ring",
                label: "Magma Pull!",
                layer: "hit",
                origin: pulled.position,
                radius: fx.radius * 1.35,
                remainingSeconds: 0.42,
              },
            );
            emitDomainEvent(arena.eventBuffer, {
              actorId: "player",
              castId: `magma-pull-${fx.id}`,
              depth: 0,
              kind: "movement-executed",
              origin: { ...pulled.position },
              originEntityKind: "player",
              tags: ["movement:delayed-warp", "magma-pull-arrived"],
              team: "player",
            });
            continue;
          }

          survivingEffects.push({
            ...fx,
            ballPosition: fx.arrivalPos,
            elapsedSeconds: nextElapsed,
            hitEnemyIds: [...hitSet],
            pullStartPos: pullStart,
          });
          continue;
        }

        survivingEffects.push({
          ...fx,
          ballPosition: nextBall,
          elapsedSeconds: nextElapsed,
          hitEnemyIds: [...hitSet],
        });
        continue;
      }

      if (nextElapsed < fx.durationSeconds) {
        survivingEffects.push({ ...fx, elapsedSeconds: nextElapsed });
        continue;
      }
      // Allow delayed warp to pass through interior walls while still honoring
      // outer tower boundaries and sealed boss gates.
      const safeArrival = resolveTeleportThroughInterior(
        playerPos,
        fx.arrivalPos,
        resolveCollision,
        resolveHardBoundary,
      );
      // Warp player & detonate lightning at BOTH departure and arrival!
      playerPositionOverride = safeArrival;
      playerPositionOverrideIgnoresInterior = Boolean(resolveHardBoundary);
      const dmg = Math.max(1, Math.round(baseAttackDamage * fx.damageRatio));
      for (const [label, center] of [
        ["Depart", fx.originPos],
        ["Warp!", safeArrival],
      ] as const) {
        pushVisualCue(
          arena.visualCues,
          arena.nextCueRef,
          arena.budgets.maxVisualCues,
          {
            color: "#8b5cf6",
            durationSeconds: 0.4,
            kind: "ground-bounce-ring",
            label,
            layer: "hit",
            origin: center,
            radius: fx.radius,
            remainingSeconds: 0.4,
          },
        );
        const hitIds = arena.enemies
          .filter((e) => {
            const arch = ENEMY_ARCHETYPES[e.kind];
            return (
              Math.hypot(e.position.x - center.x, e.position.y - center.y) <=
              fx.radius + arch.radius * (e.isAlpha ? 1.28 : 1)
            );
          })
          .map((e) => e.id);
        for (const enemyId of hitIds) {
          resolveAuthoritativeEnemyHit(arena, {
            actorId: "player",
            castId: `warp-${fx.id}`,
            critChance: 0,
            critMultiplier: 1,
            depth: 0,
            impactStatuses: ["shock"],
            knockbackDir: { x: 1, y: 0 },
            knockbackDist: 0.3,
            origin: center,
            originEntityKind: "player",
            rawDamage: dmg,
            resolveCollision,
            rng,
            tags: ["movement:delayed-warp"],
            targetEnemyId: enemyId,
            team: "player",
          });
        }
      }
    }
  }

  // 2. Step Dash Trail segments & apply periodic corridor damage + elemental status
  const prevSegments = runtime.movementTrailSegments ?? [];
  const nextSegments = stepMovementTrailSegments(prevSegments, dtSeconds);
  let trailAcc = (runtime.movementTrailTickAccumulator ?? 0) + dtSeconds;
  const TRAIL_TICK_INTERVAL = 0.35;
  if (nextSegments.length === 0) {
    trailAcc = 0;
  } else if (trailAcc >= TRAIL_TICK_INTERVAL) {
    trailAcc -= TRAIL_TICK_INTERVAL;
    const elementToStatus: Record<string, ExtendedStatusId> = {
      fire: "burn",
      frost: "chill",
      lightning: "shock",
      poison: "poison",
      shadow: "blind",
    };
    for (const seg of nextSegments) {
      if (seg.damagePerTick <= 0 && !seg.statusId && !seg.element) continue;
      const statusId =
        (seg.statusId && Object.hasOwn(STATUS_CATALOG, seg.statusId)
          ? (seg.statusId as ExtendedStatusId)
          : undefined) ??
        (seg.element ? elementToStatus[seg.element] : undefined);
      const hitIds = arena.enemies
        .filter((e) => {
          const arch = ENEMY_ARCHETYPES[e.kind];
          return (
            pointToSegmentDistance(e.position, seg.from, seg.to) <=
            seg.radius + arch.radius * (e.isAlpha ? 1.28 : 1)
          );
        })
        .map((e) => e.id);
      for (const enemyId of hitIds) {
        resolveAuthoritativeEnemyHit(arena, {
          actorId: "player",
          castId: `trail-${seg.id}`,
          critChance: 0,
          critMultiplier: 1,
          depth: 1,
          impactStatuses: statusId ? [statusId] : [],
          knockbackDir: { x: 0, y: 0 },
          knockbackDist: 0,
          origin: { ...seg.to },
          originEntityKind: "world",
          rawDamage: Math.max(1, Math.round(seg.damagePerTick)),
          resolveCollision,
          rng,
          tags: ["movement:dash-trail"],
          targetEnemyId: enemyId,
          team: "player",
        });
      }
    }
  }

  // 3. Step Dash Clones & detonate expired decoys
  const prevClones = runtime.dashClones ?? [];
  const cloneStep = stepMovementDashClones(prevClones, dtSeconds);
  for (const burst of cloneStep.expiredBursts) {
    const burstDmg = Math.max(
      1,
      Math.round(baseAttackDamage * burst.explodeDamageRatio),
    );
    pushVisualCue(
      arena.visualCues,
      arena.nextCueRef,
      arena.budgets.maxVisualCues,
      {
        color: "#38bdf8",
        durationSeconds: 0.4,
        kind: "field-ring",
        label: "Clone Burst",
        layer: "hit",
        origin: { ...burst.position },
        radius: burst.explodeRadius,
        remainingSeconds: 0.4,
      },
    );
    arena.activeEffects.push({
      affinity: null,
      angle: 0,
      color: "#38bdf8",
      durationSeconds: 0.3,
      id: `clone-burst-${arena.nextEffectIdRef.value}`,
      kind: "nova",
      origin: { ...burst.position },
      radius: burst.explodeRadius,
      remainingSeconds: 0.3,
    });
    arena.nextEffectIdRef.value += 1;

    if (burst.explodeDamageRatio > 0) {
      const hitIds = arena.enemies
        .filter((e) => {
          const arch = ENEMY_ARCHETYPES[e.kind];
          return (
            Math.hypot(
              e.position.x - burst.position.x,
              e.position.y - burst.position.y,
            ) <=
            burst.explodeRadius + arch.radius * (e.isAlpha ? 1.28 : 1)
          );
        })
        .map((e) => e.id);
      for (const enemyId of hitIds) {
        const enemy = arena.enemies.find((e) => e.id === enemyId);
        const dx = enemy ? enemy.position.x - burst.position.x : 1;
        const dy = enemy ? enemy.position.y - burst.position.y : 0;
        const len = Math.hypot(dx, dy) || 1;
        resolveAuthoritativeEnemyHit(arena, {
          actorId: "player",
          castId: `clone-${burst.id}`,
          critChance: 0,
          critMultiplier: 1,
          depth: 1,
          impactStatuses: [],
          knockbackDir: { x: dx / len, y: dy / len },
          knockbackDist: 0.4,
          origin: { ...burst.position },
          originEntityKind: "world",
          rawDamage: burstDmg,
          resolveCollision,
          rng,
          tags: ["movement:dash-clone", "clone-burst"],
          targetEnemyId: enemyId,
          team: "player",
        });
      }
    }
  }

  // 4. Step armed Perfect Dodge window — if an attack would have hit during the window, negate damage & grant reward!
  let pendingWindow = runtime.pendingPerfectDodgeWindowSeconds;
  let nextPerfectBonusMult = runtime.perfectDodgeNextHitBonusMult;
  let manaRefund = 0;
  let playerHealFromPerfectDodge = 0;
  if (pendingWindow !== undefined && pendingWindow > 0) {
    if (playerDamageTaken > 0) {
      playerHealFromPerfectDodge = playerDamageTaken;
      manaRefund = 12;
      nextPerfectBonusMult = Math.max(nextPerfectBonusMult ?? 1, 1.4);
      pendingWindow = undefined;
      emitDomainEvent(arena.eventBuffer, {
        actorId: "player",
        castId: "perfect-dodge",
        depth: 0,
        kind: "trigger-fired",
        origin: { ...(playerPositionOverride ?? playerPos) },
        originEntityKind: "player",
        tags: ["movement:perfect-dodge", "on-perfect-dodge"],
        team: "player",
      });
      pushVisualCue(
        arena.visualCues,
        arena.nextCueRef,
        arena.budgets.maxVisualCues,
        {
          color: "#facc15",
          durationSeconds: 0.45,
          kind: "reaction-pop",
          label: "Perfect Dodge!",
          layer: "hit",
          origin: { ...(playerPositionOverride ?? playerPos) },
          radius: 1.25,
          remainingSeconds: 0.45,
        },
      );
    } else {
      const rem = pendingWindow - dtSeconds;
      pendingWindow = rem > 0 ? rem : undefined;
    }
  }

  return {
    activeBurrow: nextBurrow,
    activeLeap: nextLeap,
    activeMovementEffects: survivingEffects,
    completedCooldowns,
    dashClones: cloneStep.clones,
    manaRefund,
    movementTrailSegments: nextSegments,
    movementTrailTickAccumulator: trailAcc,
    pendingPerfectDodgeWindowSeconds: pendingWindow,
    perfectDodgeNextHitBonusMult: nextPerfectBonusMult,
    playerHealFromPerfectDodge,
    playerPositionOverride,
    playerPositionOverrideIgnoresInterior,
  };
}

/**
 * Helper to read authored `CompiledPowerStatusSpec` array for a status list.
 */
export function normalizeImpactStatusSpecs(
  statuses: readonly ExtendedStatusId[],
  specs?: readonly CompiledPowerStatusSpec[],
): CompiledPowerStatusSpec[] {
  if (specs && specs.length === statuses.length) {
    return [...specs];
  }
  return statuses.map((id) => ({ id }));
}
