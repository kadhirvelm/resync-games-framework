import { type AffinityPath, ENEMY_ARCHETYPES } from "../../data/regionContent";
import { evaluateBossIncomingHit } from "../bossLab";
import {
  DEFAULT_ACTIVATION_BUDGET_PER_TICK,
  MAX_TRIGGER_DEPTH,
} from "../conditionalTriggers";
import {
  type ActiveAttackEffect,
  ALPHA_DEATH_DURATION_SECONDS,
  BOSS_DEATH_DURATION_SECONDS,
  type DerivedCharacterStats,
  type DyingEnemy,
  ENEMY_DEATH_DURATION_SECONDS,
  ENEMY_HIT_FLASH_SECONDS,
  type EnemyInstance,
  type FloatingText,
  type GameplayEvent,
  getXpForNextLevel,
  isBossDormant,
  isRegionVictoryBoss,
  MAX_CHARACTER_LEVEL,
} from "../gameplayLoop";
import { enemyImpactMaterial } from "../gameplayTypes";
import type { ExtendedMeleeBehavior } from "../meleeBehaviors";
import { computePassiveLifestealHeal } from "../passives";
import { MAX_PAYLOAD_ACTIVATIONS_PER_STEP } from "../projectileBehaviors";
import {
  type ActiveExtendedStatus,
  applyExtendedStatus,
  CONDUCT_JUMP_RADIUS,
  CONDUCT_SECONDARY_DAMAGE_RATIO,
  computeStatusModifiers,
  type ExtendedStatusId,
  STATUS_CATALOG,
} from "../statusReactions";
import type { GridPoint } from "../wandererSimulation";
import { enemyKillXp, relicDamageMultiplier } from "../wildsRun";
import {
  applyArenaDamageResistance,
  applyVulnerabilityConsumption,
  computeInfectionSpreadOnDeath,
  computeLinkedDamageTargets,
  isStatusImmuneByArenaRules,
  resolveHitReactions,
  seedLegacyStatusesIntoRuntime,
  syncLegacyStatusesFromAuthoritative,
} from "./integration/statusesAndReactions";
import type {
  ArenaRulesState,
  CombatTeam,
  CompiledPowerStatusSpec,
  PowerLabEnemyRuntime,
  PowerLabRuntimeState,
  PowerVisualCue,
  SeededRng,
  TickActivationBudgets,
  WanderersDomainEvent,
  WanderersDomainEventKind,
} from "./types";

export {
  CONDUCT_JUMP_RADIUS,
  CONDUCT_SECONDARY_DAMAGE_RATIO,
} from "../statusReactions";
/**
 * Creates a fresh per-simulation-tick activation budget shared across all
 * projectiles, reactions, and conditional rules on that tick.
 * @returns Initialized `TickActivationBudgets`
 */
export function createTickActivationBudgets(): TickActivationBudgets {
  return {
    conditionalRemaining: DEFAULT_ACTIVATION_BUDGET_PER_TICK,
    maxDepth: MAX_TRIGGER_DEPTH,
    maxLiveProjectiles: 96,
    maxSpatialEntities: 32,
    maxVisualCues: 128,
    payloadRemaining: MAX_PAYLOAD_ACTIVATIONS_PER_STEP,
  };
}

/** Mutable accumulator used inside a single pure deterministic simulation tick. */
export interface DomainEventBuffer {
  events: WanderersDomainEvent[];
  nextSeq: number;
  tick: number;
}

/**
 * Creates an ordered domain event buffer starting at `(tick, nextSeq)`.
 * @param tick - Current simulation tick
 * @param nextSeq - Starting monotonic sequence counter
 * @returns Initialized event buffer
 */
export function createDomainEventBuffer(
  tick: number,
  nextSeq: number,
): DomainEventBuffer {
  return { events: [], nextSeq, tick };
}

/**
 * Appends one ordered `WanderersDomainEvent` with a deterministic `eventId`.
 * @param buffer - Active tick event buffer
 * @param partial - Event payload without `eventId`, `seq`, or `tick`
 * @returns Newly pushed `WanderersDomainEvent`
 */
export function emitDomainEvent(
  buffer: DomainEventBuffer,
  partial: Omit<WanderersDomainEvent, "eventId" | "seq" | "tick">,
): WanderersDomainEvent {
  const seq = buffer.nextSeq;
  buffer.nextSeq += 1;
  const record: WanderersDomainEvent = {
    ...partial,
    eventId: `ev-${buffer.tick}-${seq}`,
    seq,
    tick: buffer.tick,
  };
  buffer.events.push(record);
  return record;
}

/**
 * Appends a bounded visual cue onto `visualCues`, respecting `maxVisualCues`.
 * @param visualCues - Mutable visual cue list
 * @param nextCueRef - Monotonic cue ID counter
 * @param maxVisualCues - Maximum live cues retained
 * @param cue - Visual cue payload without `id`
 */
export function pushVisualCue(
  visualCues: PowerVisualCue[],
  nextCueRef: { value: number },
  maxVisualCues: number,
  cue: Omit<PowerVisualCue, "id">,
): void {
  if (visualCues.length >= maxVisualCues) {
    visualCues.shift();
  }
  const id = `cue-${nextCueRef.value}`;
  nextCueRef.value += 1;
  visualCues.push({ ...cue, id });
}

/**
 * Reads or initializes extended runtime state for an enemy.
 * @param enemyRuntime - Map of enemy IDs to extended state
 * @param enemyId - Target enemy identifier
 * @returns Immutable enemy runtime record
 */
export function getOrCreateEnemyRuntime(
  enemyRuntime: Readonly<Record<string, PowerLabEnemyRuntime>>,
  enemyId: string,
): PowerLabEnemyRuntime {
  return (
    enemyRuntime[enemyId] ?? {
      airborne: null,
      airborneCastId: null,
      airborneSourceActorId: null,
      extendedStatuses: [],
      facing: -1,
      pendingBounceBaseDamage: 0,
      pendingBounceDamageMultiplier: null,
      pendingBounceRadius: null,
    }
  );
}

/** Synchronizes legacy `EnemyInstance` status timers with `ActiveExtendedStatus[]`. */
function syncLegacyStatusesOnEnemy(
  enemy: EnemyInstance,
  statuses: readonly ActiveExtendedStatus[],
): EnemyInstance {
  return syncLegacyStatusesFromAuthoritative(enemy, statuses);
}

/** Input parameters for unified authoritative enemy hit & death resolution. */
export interface AuthoritativeHitRequest {
  actorId: string;
  castId: string;
  critChance: number;
  critMultiplier: number;
  depth: number;
  forcedCrit?: boolean;
  impactStatusSpecs?: readonly CompiledPowerStatusSpec[];
  impactStatuses: readonly ExtendedStatusId[];
  knockbackDir: GridPoint;
  knockbackDist: number;
  meleeBehaviors?: readonly ExtendedMeleeBehavior[];
  nodeId?: string;
  origin: GridPoint;
  originEntityKind:
    | "companion"
    | "construct"
    | "enemy"
    | "field"
    | "player"
    | "projectile"
    | "world";
  parentEventId?: string;
  rawDamage: number;
  resolveCollision: (point: GridPoint) => GridPoint;
  rng: SeededRng;
  tags: readonly string[];
  targetEnemyId: string;
  team: CombatTeam;
}

/** Mutable working combat context mutated deterministically within one step. */
export interface WorkingCombatArena {
  characterAffinity?: {
    affinityPath: AffinityPath;
    attackColor: string;
    burnDamagePerSecond: number;
    frostBonusDamage: number;
    leechHealPerHit: number;
  };
  leechHealAccumulated?: number;
  weaponLifestealRatio?: number;
  wildsTraits?: DerivedCharacterStats["wildsTraits"];
  activeEffects: ActiveAttackEffect[];
  alphaBonusPoints: number;
  arenaRules?: ArenaRulesState;
  bossDefeated: boolean;
  budgets: TickActivationBudgets;
  defeatedEnemyIds: Record<string, true>;
  dyingEnemies: DyingEnemy[];
  enemies: EnemyInstance[];
  enemyRuntime: Record<string, PowerLabEnemyRuntime>;
  eventBuffer: DomainEventBuffer;
  floatingTexts: FloatingText[];
  kills: number;
  legacyEvents: GameplayEvent[];
  nextCueRef: { value: number };
  nextEffectIdRef: { value: number };
  totalXpAwarded: number;
  visualCues: PowerVisualCue[];
}

/**
 * Single authoritative enemy hit, status, reaction, airborne launch, and death
 * resolver shared by preview, live slots, projectiles, melee, and reactions.
 *
 * Stage ordering:
 * 1. Pre-hit stage reads target's pre-hit `extendedStatuses` and rolls crit via `SeededRng`.
 * 2. Mutation stage applies HP delta once, applies ordered statuses, evaluates reactions
 *    (e.g. Wet + Shock -> Conduct jump to nearby Wet targets), and applies Launch airborne state.
 * 3. Death/reward stage awards XP and kill/victory credit at most once per `enemy.id`.
 *
 * @param arena - Working combat arena state for the current tick
 * @param req - Authoritative hit request
 */
export function resolveAuthoritativeEnemyHit(
  arena: WorkingCombatArena,
  req: AuthoritativeHitRequest,
): void {
  const idx = arena.enemies.findIndex((e) => e.id === req.targetEnemyId);
  if (idx === -1) return;
  const target = arena.enemies[idx];
  if (
    !target ||
    target.health <= 0 ||
    isBossDormant(target) ||
    (target.isBoss &&
      target.bossActivated &&
      (target.bossRevealSeconds ?? 0) > 0)
  ) {
    return;
  }
  const guard =
    target.bossConstruct && target.bossRuntime
      ? evaluateBossIncomingHit(
          target.bossConstruct,
          target.bossRuntime,
          Math.atan2(-req.knockbackDir.y, -req.knockbackDir.x),
        )
      : undefined;
  if (guard?.feedbackText && (guard.absorbed || guard.postureBroken))
    arena.floatingTexts.push({
      color: guard.feedbackColor,
      durationSeconds: 0.65,
      emphasis: "heavy",
      id: `guard-${arena.nextEffectIdRef.value++}`,
      point: { ...target.position },
      remainingSeconds: 0.65,
      text: guard.feedbackText,
    });
  if (guard?.absorbed) return;
  let bossRuntime = target.bossRuntime;
  if (guard && bossRuntime) {
    bossRuntime = {
      ...bossRuntime,
      postureMeter: guard.nextPostureMeter ?? bossRuntime.postureMeter,
      vulnerableRemainingSeconds: guard.postureBroken
        ? Math.max(2.4, bossRuntime.vulnerableRemainingSeconds)
        : bossRuntime.vulnerableRemainingSeconds,
    };
  }

  const targetRt = getOrCreateEnemyRuntime(arena.enemyRuntime, target.id);
  const seededStatuses = seedLegacyStatusesIntoRuntime(
    target,
    targetRt.extendedStatuses,
  );

  // 1. Pre-hit stage (reads pre-hit target state + honors Arena rules + consumes vulnerabilities)
  const preMods = computeStatusModifiers(seededStatuses);
  const hitKind = req.tags.includes("dot")
    ? "dot"
    : req.originEntityKind === "projectile"
      ? "projectile"
      : "melee";
  const vulnRes = applyVulnerabilityConsumption(seededStatuses, hitKind);
  const isForcedCrit =
    Boolean(req.forcedCrit) || Boolean(arena.arenaRules?.forcedCrit);
  const isCrit =
    isForcedCrit ||
    (req.critChance > 0 && req.rng() < Math.min(1, req.critChance));
  const effectiveCritMult = isForcedCrit
    ? Math.max(1.75, req.critMultiplier)
    : Math.max(1, req.critMultiplier);
  const critMult = isCrit ? effectiveCritMult : 1;
  const isDirectPlayerAttack =
    req.team === "player" &&
    (req.originEntityKind === "player" ||
      req.originEntityKind === "projectile") &&
    !req.tags.includes("dot");
  const isMovementHit = req.tags.some((t) => t.startsWith("movement:"));
  const charAffinity = isDirectPlayerAttack
    ? arena.characterAffinity
    : undefined;
  const frostFlatBonus =
    charAffinity?.affinityPath === "frost" && !isMovementHit
      ? charAffinity.frostBonusDamage
      : 0;
  const unmitigatedDamage = Math.max(
    1,
    Math.round(
      req.rawDamage *
        (guard?.damageMultiplier ?? 1) *
        relicDamageMultiplier(arena.wildsTraits, target) *
        preMods.incomingDamageMultiplier *
        vulnRes.damageMultiplier *
        critMult,
    ) + frostFlatBonus,
  );
  const finalDamage = applyArenaDamageResistance(
    unmitigatedDamage,
    arena.arenaRules,
  );
  if (
    charAffinity?.affinityPath === "verdant" &&
    charAffinity.leechHealPerHit > 0
  ) {
    arena.leechHealAccumulated =
      (arena.leechHealAccumulated ?? 0) + charAffinity.leechHealPerHit;
  }
  if (arena.weaponLifestealRatio && arena.weaponLifestealRatio > 0) {
    const gemHeal = computePassiveLifestealHeal(
      finalDamage,
      arena.weaponLifestealRatio,
    );
    if (gemHeal > 0) {
      arena.leechHealAccumulated = (arena.leechHealAccumulated ?? 0) + gemHeal;
    }
  }
  const preHitHp = target.health;
  const rebirthPending =
    !bossRuntime?.rebirthTriggered &&
    target.bossConstruct?.phases.some((p) => p.transition === "rebirth-bar");
  const isImmortalDummy = Boolean(
    target.construct?.interactionTraits.includes("target-dummy"),
  );
  const postHitHp = Math.max(
    rebirthPending || isImmortalDummy ? 1 : 0,
    preHitHp - finalDamage,
  );

  // Emit damage event
  const dmgEvent = emitDomainEvent(arena.eventBuffer, {
    actorId: req.actorId,
    castId: req.castId,
    damage: finalDamage,
    depth: req.depth,
    isCrit,
    kind: "damage-dealt",
    nodeId: req.nodeId,
    origin: { ...req.origin },
    originEntityKind: req.originEntityKind,
    parentEventId: req.parentEventId,
    postHitHp,
    preHitHp,
    tags: [
      ...req.tags,
      ...(arena.arenaRules?.forcedCrit ? ["arena-forced-crit"] : []),
    ],
    targetId: target.id,
    team: req.team,
  });

  arena.legacyEvents.push("enemy-hit");
  const material = enemyImpactMaterial(target);
  if (material) arena.legacyEvents.push(material);
  if (isCrit) arena.legacyEvents.push("crit");

  arena.floatingTexts.push({
    color: isCrit ? "#facc15" : (charAffinity?.attackColor ?? "#ef4444"),
    durationSeconds: 0.72,
    emphasis: "heavy",
    id: `ft-${arena.nextEffectIdRef.value}`,
    point: { ...target.position },
    remainingSeconds: 0.72,
    text: isCrit ? `CRIT -${finalDamage}!` : `-${finalDamage}`,
  });
  arena.nextEffectIdRef.value += 1;

  const arch = ENEMY_ARCHETYPES[target.kind];
  arena.activeEffects.push({
    affinity: charAffinity?.affinityPath ?? null,
    angle: Math.atan2(req.knockbackDir.y, req.knockbackDir.x),
    color: isCrit ? "#facc15" : (charAffinity?.attackColor ?? "#38bdf8"),
    durationSeconds: 0.2,
    id: `hit-${arena.nextEffectIdRef.value}`,
    kind: "hit-spark",
    origin: { ...target.position },
    radius: Math.max(0.55, arch.radius * 1.25),
    remainingSeconds: 0.2,
  });
  arena.nextEffectIdRef.value += 1;

  // 2. Ordered status application & ALL 12 elemental reaction evaluations
  let workingStatuses = [...vulnRes.statuses];
  if (
    charAffinity?.affinityPath === "ember" &&
    charAffinity.burnDamagePerSecond > 0 &&
    !isStatusImmuneByArenaRules(arena.arenaRules, "burn")
  ) {
    workingStatuses = applyExtendedStatus(workingStatuses, "burn", {
      durationSeconds: 2.5,
      magnitude: charAffinity.burnDamagePerSecond,
      sourceActorId: req.actorId,
      sourcePosition: req.origin,
      stacks: 1,
    });
  } else if (
    charAffinity?.affinityPath === "frost" &&
    !isStatusImmuneByArenaRules(arena.arenaRules, "chill")
  ) {
    workingStatuses = applyExtendedStatus(workingStatuses, "chill", {
      durationSeconds: 2.5,
      sourceActorId: req.actorId,
      sourcePosition: req.origin,
    });
  }
  const pendingConductParentPos = { ...target.position };
  let triggerConductJump = false;
  const pendingReactionSecondaries: Array<{
    burstDamage: number;
    chainTargets: Array<{ damage: number; enemyId: string }>;
    reactionId: string;
    spreadTargets: Array<{
      durationSeconds: number;
      enemyId: string;
      statusId: ExtendedStatusId;
    }>;
  }> = [];

  for (let i = 0; i < req.impactStatuses.length; i += 1) {
    const statusId = req.impactStatuses[i];
    if (!statusId) continue;

    // Honor Arena statusImmunities BEFORE status application AND reaction evaluation
    if (isStatusImmuneByArenaRules(arena.arenaRules, statusId)) {
      emitDomainEvent(arena.eventBuffer, {
        actorId: req.actorId,
        castId: req.castId,
        depth: req.depth,
        kind: "ability-rejected",
        nodeId: req.nodeId,
        origin: { ...target.position },
        originEntityKind: req.originEntityKind,
        parentEventId: dmgEvent.eventId,
        rejectedReason: "status-immune",
        statusId,
        tags: [...req.tags, `status-immune:${statusId}`],
        targetId: target.id,
        team: req.team,
      });
      continue;
    }

    const spec = req.impactStatusSpecs?.[i];
    const rxOutcome = resolveHitReactions(
      target,
      workingStatuses,
      statusId,
      finalDamage,
      req.knockbackDir,
      arena.enemies,
      arena.enemyRuntime,
    );

    workingStatuses = applyExtendedStatus(workingStatuses, statusId, {
      durationSeconds: spec?.durationSeconds,
      linkedGroupId: spec?.linkedGroupId,
      magnitude: spec?.magnitude,
      sourceActorId: spec?.sourceActorId ?? req.actorId,
      sourcePosition: spec?.sourcePosition ?? req.origin,
      stacks: spec?.stacks,
    });

    emitDomainEvent(arena.eventBuffer, {
      actorId: req.actorId,
      castId: req.castId,
      depth: req.depth,
      kind: "status-applied",
      nodeId: req.nodeId,
      origin: { ...target.position },
      originEntityKind: req.originEntityKind,
      parentEventId: dmgEvent.eventId,
      statusId,
      tags: [...req.tags, `status:${statusId}`],
      targetId: target.id,
      team: req.team,
    });
    pushVisualCue(
      arena.visualCues,
      arena.nextCueRef,
      arena.budgets.maxVisualCues,
      {
        color: STATUS_CATALOG[statusId].color,
        durationSeconds: 0.55,
        kind: "status-badge",
        label: STATUS_CATALOG[statusId].label,
        layer: "status",
        origin: { ...target.position },
        radius: 0.45,
        remainingSeconds: 0.55,
      },
    );

    for (const rx of rxOutcome.effects) {
      if (rx.consumedIds.length > 0) {
        const consumedSet = new Set(rx.consumedIds);
        workingStatuses = workingStatuses.filter((s) => !consumedSet.has(s.id));
      }
      if (
        rx.grantStatus &&
        !isStatusImmuneByArenaRules(arena.arenaRules, rx.grantStatus)
      ) {
        workingStatuses = applyExtendedStatus(workingStatuses, rx.grantStatus, {
          durationSeconds: rx.grantStatusDurationSeconds,
        });
      }
      emitDomainEvent(arena.eventBuffer, {
        actorId: req.actorId,
        castId: req.castId,
        depth: req.depth + 1,
        kind: "reaction-triggered",
        origin: { ...target.position },
        originEntityKind: req.originEntityKind,
        parentEventId: dmgEvent.eventId,
        reactionId: rx.reactionId,
        tags: [...req.tags, `reaction:${rx.reactionId}`],
        targetId: target.id,
        team: req.team,
      });
      pushVisualCue(
        arena.visualCues,
        arena.nextCueRef,
        arena.budgets.maxVisualCues,
        {
          color: rx.reactionId === "conduct" ? "#facc15" : "#7dd3fc",
          durationSeconds: 0.42,
          kind: "reaction-pop",
          label: rx.reactionId,
          layer: "hit",
          origin: { ...target.position },
          radius: 1.3,
          remainingSeconds: 0.42,
        },
      );
      if (rx.reactionId === "conduct") {
        triggerConductJump = true;
      } else if (
        rx.burstDamage > 0 ||
        rx.chainTargets.length > 0 ||
        rx.spreadTargets.length > 0
      ) {
        pendingReactionSecondaries.push({
          burstDamage: rx.burstDamage,
          chainTargets: rx.chainTargets,
          reactionId: rx.reactionId,
          spreadTargets: rx.spreadTargets,
        });
      }
    }
  }

  // 3. Airborne launch & Ground Bounce arming (Demo 2)
  let nextAirborne = targetRt.airborne;
  let nextAirborneCastId = targetRt.airborneCastId;
  let nextAirborneActorId = targetRt.airborneSourceActorId;
  let nextBounceMult = targetRt.pendingBounceDamageMultiplier;
  let nextBounceRadius = targetRt.pendingBounceRadius;
  let nextBounceBaseDmg = targetRt.pendingBounceBaseDamage;

  const launchCfg = req.meleeBehaviors?.find((b) => b.kind === "launch");
  const bounceCfg = req.meleeBehaviors?.find((b) => b.kind === "ground-bounce");
  if (launchCfg && !target.isBoss && postHitHp > 0) {
    nextAirborne = {
      airDurationSeconds: launchCfg.airDurationSeconds,
      elapsedSeconds: 0,
      height: 0.05,
      peakHeight: launchCfg.peakHeight,
    };
    nextAirborneCastId = req.castId;
    nextAirborneActorId = req.actorId;
    if (bounceCfg) {
      nextBounceMult = bounceCfg.damageMultiplier;
      nextBounceRadius = bounceCfg.radius;
      nextBounceBaseDmg = finalDamage;
    } else {
      nextBounceMult = null;
      nextBounceRadius = null;
      nextBounceBaseDmg = 0;
    }
    emitDomainEvent(arena.eventBuffer, {
      actorId: req.actorId,
      castId: req.castId,
      depth: req.depth,
      kind: "airborne-launched",
      origin: { ...target.position },
      originEntityKind: req.originEntityKind,
      parentEventId: dmgEvent.eventId,
      tags: [...req.tags, "airborne"],
      targetId: target.id,
      team: req.team,
    });
  }

  // 4. Survival update vs once-only death & reward resolution
  if (postHitHp > 0) {
    let resistance = 1;
    if (target.isBoss) resistance = guard?.knockbackMultiplier ?? 0.25;
    else if (target.isAlpha) resistance = 0.6;
    const pushed = req.resolveCollision({
      x:
        target.position.x + req.knockbackDir.x * req.knockbackDist * resistance,
      y:
        target.position.y + req.knockbackDir.y * req.knockbackDist * resistance,
    });
    const nextBehaviorState =
      isImmortalDummy && finalDamage > 0 && target.behaviorState
        ? {
            ...target.behaviorState,
            dummyCombatSeconds:
              (target.behaviorState.dummyCombatSeconds ?? 0) +
              ((target.behaviorState.dummyTotalDamage ?? 0) > 0
                ? Math.min(1.5, target.behaviorState.timeSinceDamagedSeconds)
                : 0),
            dummyPendingReport: null,
            dummyTotalDamage:
              (target.behaviorState.dummyTotalDamage ?? 0) + finalDamage,
            timeSinceDamagedSeconds: 0,
          }
        : target.behaviorState;
    const updatedEnemy = syncLegacyStatusesOnEnemy(
      {
        ...target,
        ...(nextBehaviorState ? { behaviorState: nextBehaviorState } : {}),
        bossRuntime,
        health: postHitHp,
        hitFlashSeconds: ENEMY_HIT_FLASH_SECONDS,
        hitRecoilDir: { ...req.knockbackDir },
        position: pushed,
        telegraphRemainingSeconds: nextAirborne
          ? 0
          : target.telegraphRemainingSeconds,
        telegraphTarget: nextAirborne ? null : target.telegraphTarget,
      },
      workingStatuses,
    );
    arena.enemies[idx] = updatedEnemy;
    arena.enemyRuntime[target.id] = {
      ...targetRt,
      airborne: nextAirborne,
      airborneCastId: nextAirborneCastId,
      airborneSourceActorId: nextAirborneActorId,
      extendedStatuses: workingStatuses,
      pendingBounceBaseDamage: nextBounceBaseDmg,
      pendingBounceDamageMultiplier: nextBounceMult,
      pendingBounceRadius: nextBounceRadius,
    };
  } else {
    // Capture linked propagation & infection spread BEFORE deleting enemyRuntime
    const infectionSpread = computeInfectionSpreadOnDeath(
      target,
      workingStatuses,
      arena.enemies,
    );
    arena.enemies.splice(idx, 1);
    delete arena.enemyRuntime[target.id];

    for (const inf of infectionSpread) {
      if (isStatusImmuneByArenaRules(arena.arenaRules, "infection")) continue;
      const peerRt = getOrCreateEnemyRuntime(arena.enemyRuntime, inf.enemyId);
      arena.enemyRuntime[inf.enemyId] = {
        ...peerRt,
        extendedStatuses: applyExtendedStatus(
          peerRt.extendedStatuses,
          "infection",
          {
            durationSeconds: inf.durationSeconds,
            magnitude: inf.magnitude,
            stacks: inf.stacks,
          },
        ),
      };
    }

    if (!arena.defeatedEnemyIds[target.id]) {
      arena.defeatedEnemyIds[target.id] = true;
      const xpAwarded = enemyKillXp(target);
      arena.totalXpAwarded += xpAwarded;
      if (target.isAlpha) arena.alphaBonusPoints += 1;
      arena.kills += 1;
      if (target.isBoss) {
        arena.bossDefeated ||= isRegionVictoryBoss(target);
        arena.legacyEvents.push("boss-defeated");
      }
      arena.legacyEvents.push("enemy-killed");

      const hasCustomDeathStrip = Boolean(
        target.visualSet?.slots.some((slot) => slot.slotId === "death"),
      );
      const deferDropUntilComplete =
        target.isAlpha && !target.isBoss && hasCustomDeathStrip;
      let deathDuration = ENEMY_DEATH_DURATION_SECONDS;
      if (target.isBoss) {
        deathDuration = BOSS_DEATH_DURATION_SECONDS;
      } else if (deferDropUntilComplete) {
        deathDuration = ALPHA_DEATH_DURATION_SECONDS;
      }
      arena.dyingEnemies.push({
        accentColor: target.construct?.accentColor,
        bodyShape: target.construct?.bodyShape,
        deferDropUntilComplete,
        durationSeconds: deathDuration,
        enemyId: target.id,
        facing: target.facing,
        id: `dying-${target.id}`,
        isAlpha: target.isAlpha,
        isBoss: target.isBoss,
        kind: target.kind,
        knockbackDir: { ...req.knockbackDir },
        pendingDrop: { enemyId: target.id, isAlpha: Boolean(target.isAlpha) },
        position: { ...target.position },
        remainingSeconds: deathDuration,
        seed: arena.nextEffectIdRef.value,
        visualSet: target.visualSet,
      });
      const arch = ENEMY_ARCHETYPES[target.kind];
      arena.activeEffects.push({
        affinity: null,
        angle: Math.atan2(req.knockbackDir.y, req.knockbackDir.x),
        color: target.construct?.accentColor ?? arch.bodyColor,
        durationSeconds: target.isBoss ? 0.62 : 0.36,
        id: `death-fx-${arena.nextEffectIdRef.value++}`,
        kind: "death",
        origin: { ...target.position },
        radius: target.isBoss ? arch.radius * 3.1 : arch.radius * 2.6,
        remainingSeconds: target.isBoss ? 0.62 : 0.36,
      });

      emitDomainEvent(arena.eventBuffer, {
        actorId: req.actorId,
        amount: xpAwarded,
        castId: req.castId,
        depth: req.depth,
        kind: "enemy-killed",
        origin: { ...target.position },
        originEntityKind: req.originEntityKind,
        parentEventId: dmgEvent.eventId,
        tags: [...req.tags],
        targetId: target.id,
        team: req.team,
      });
    }
  }

  // 5. Post-hit secondary Conduct jump to nearby Wet enemies (skips dry targets!)
  if (triggerConductJump) {
    if (
      req.depth + 1 > arena.budgets.maxDepth ||
      arena.budgets.payloadRemaining <= 0
    ) {
      emitDomainEvent(arena.eventBuffer, {
        actorId: req.actorId,
        castId: req.castId,
        depth: req.depth + 1,
        kind: "budget-exhausted",
        origin: { ...pendingConductParentPos },
        originEntityKind: "world",
        parentEventId: dmgEvent.eventId,
        rejectedReason:
          req.depth + 1 > arena.budgets.maxDepth
            ? "max-depth-exceeded"
            : "payload-budget-exhausted",
        tags: ["reaction:conduct"],
        targetId: target.id,
        team: req.team,
      });
    } else {
      const wetPeers = arena.enemies
        .map((peer) => {
          const peerRt = arena.enemyRuntime[peer.id];
          const isWet = (peerRt?.extendedStatuses ?? []).some(
            (s) => s.id === "wet",
          );
          const dist = Math.hypot(
            peer.position.x - pendingConductParentPos.x,
            peer.position.y - pendingConductParentPos.y,
          );
          return { dist, isWet, peer };
        })
        .filter(
          (c) =>
            c.peer.id !== target.id &&
            c.peer.health > 0 &&
            c.isWet &&
            c.dist <= CONDUCT_JUMP_RADIUS,
        )
        .sort((a, b) => a.dist - b.dist || a.peer.id.localeCompare(b.peer.id));

      for (const candidate of wetPeers) {
        if (arena.budgets.payloadRemaining <= 0) {
          emitDomainEvent(arena.eventBuffer, {
            actorId: req.actorId,
            castId: req.castId,
            depth: req.depth + 1,
            kind: "budget-exhausted",
            origin: { ...pendingConductParentPos },
            originEntityKind: "world",
            parentEventId: dmgEvent.eventId,
            rejectedReason: "payload-budget-exhausted",
            tags: ["reaction:conduct"],
            targetId: candidate.peer.id,
            team: req.team,
          });
          break;
        }
        arena.budgets.payloadRemaining -= 1;
        const peerPos = { ...candidate.peer.position };
        pushVisualCue(
          arena.visualCues,
          arena.nextCueRef,
          arena.budgets.maxVisualCues,
          {
            color: "#facc15",
            durationSeconds: 0.45,
            kind: "conduct-arc",
            label: "Conduct",
            layer: "hit",
            origin: { ...pendingConductParentPos },
            remainingSeconds: 0.45,
            target: peerPos,
          },
        );
        const dx = peerPos.x - pendingConductParentPos.x;
        const dy = peerPos.y - pendingConductParentPos.y;
        const len = Math.hypot(dx, dy) || 1;
        resolveAuthoritativeEnemyHit(arena, {
          actorId: req.actorId,
          castId: req.castId,
          critChance: 0,
          critMultiplier: 1,
          depth: req.depth + 1,
          impactStatuses: [],
          knockbackDir: { x: dx / len, y: dy / len },
          knockbackDist: 0.35,
          origin: { ...pendingConductParentPos },
          originEntityKind: "world",
          parentEventId: dmgEvent.eventId,
          rawDamage: Math.max(
            1,
            Math.round(finalDamage * CONDUCT_SECONDARY_DAMAGE_RATIO),
          ),
          resolveCollision: req.resolveCollision,
          rng: req.rng,
          tags: [...req.tags, "reaction:conduct", "secondary-jump"],
          targetEnemyId: candidate.peer.id,
          team: req.team,
        });
      }
    }
  }

  // 6. Execute non-conduct reaction secondary bursts, splash, and spreads under shared budget
  for (const sec of pendingReactionSecondaries) {
    if (
      req.depth + 1 > arena.budgets.maxDepth ||
      arena.budgets.payloadRemaining <= 0
    ) {
      emitDomainEvent(arena.eventBuffer, {
        actorId: req.actorId,
        castId: req.castId,
        depth: req.depth + 1,
        kind: "budget-exhausted",
        origin: { ...pendingConductParentPos },
        originEntityKind: "world",
        parentEventId: dmgEvent.eventId,
        rejectedReason:
          req.depth + 1 > arena.budgets.maxDepth
            ? "max-depth-exceeded"
            : "payload-budget-exhausted",
        tags: [`reaction:${sec.reactionId}`],
        targetId: target.id,
        team: req.team,
      });
      continue;
    }

    if (sec.burstDamage > 0 && arena.enemies.some((e) => e.id === target.id)) {
      arena.budgets.payloadRemaining -= 1;
      resolveAuthoritativeEnemyHit(arena, {
        actorId: req.actorId,
        castId: req.castId,
        critChance: 0,
        critMultiplier: 1,
        depth: req.depth + 1,
        impactStatuses: [],
        knockbackDir: req.knockbackDir,
        knockbackDist: 0.2,
        origin: { ...pendingConductParentPos },
        originEntityKind: "world",
        parentEventId: dmgEvent.eventId,
        rawDamage: sec.burstDamage,
        resolveCollision: req.resolveCollision,
        rng: req.rng,
        tags: [...req.tags, `reaction:${sec.reactionId}`, "reaction-burst"],
        targetEnemyId: target.id,
        team: req.team,
      });
    }

    for (const chain of sec.chainTargets) {
      if (arena.budgets.payloadRemaining <= 0) {
        emitDomainEvent(arena.eventBuffer, {
          actorId: req.actorId,
          castId: req.castId,
          depth: req.depth + 1,
          kind: "budget-exhausted",
          origin: { ...pendingConductParentPos },
          originEntityKind: "world",
          parentEventId: dmgEvent.eventId,
          rejectedReason: "payload-budget-exhausted",
          tags: [`reaction:${sec.reactionId}`],
          targetId: chain.enemyId,
          team: req.team,
        });
        break;
      }
      arena.budgets.payloadRemaining -= 1;
      resolveAuthoritativeEnemyHit(arena, {
        actorId: req.actorId,
        castId: req.castId,
        critChance: 0,
        critMultiplier: 1,
        depth: req.depth + 1,
        impactStatuses: [],
        knockbackDir: req.knockbackDir,
        knockbackDist: 0.3,
        origin: { ...pendingConductParentPos },
        originEntityKind: "world",
        parentEventId: dmgEvent.eventId,
        rawDamage: Math.max(1, chain.damage),
        resolveCollision: req.resolveCollision,
        rng: req.rng,
        tags: [...req.tags, `reaction:${sec.reactionId}`, "reaction-splash"],
        targetEnemyId: chain.enemyId,
        team: req.team,
      });
    }

    for (const sp of sec.spreadTargets) {
      if (isStatusImmuneByArenaRules(arena.arenaRules, sp.statusId)) continue;
      const peerIdx = arena.enemies.findIndex((e) => e.id === sp.enemyId);
      if (peerIdx === -1) continue;
      const peer = arena.enemies[peerIdx];
      if (!peer) continue;
      const peerRt = getOrCreateEnemyRuntime(arena.enemyRuntime, peer.id);
      const nextPeerStatuses = applyExtendedStatus(
        peerRt.extendedStatuses,
        sp.statusId,
        { durationSeconds: sp.durationSeconds },
      );
      arena.enemyRuntime[peer.id] = {
        ...peerRt,
        extendedStatuses: nextPeerStatuses,
      };
      arena.enemies[peerIdx] = syncLegacyStatusesOnEnemy(
        peer,
        nextPeerStatuses,
      );
    }
  }

  // 7. Linked damage sharing (depth capped to budgets.maxDepth, no cycles)
  if (
    !req.tags.includes("linked-share") &&
    req.depth < arena.budgets.maxDepth
  ) {
    const linkedShares = computeLinkedDamageTargets(
      target.id,
      finalDamage,
      arena.enemies,
      arena.enemyRuntime,
      arena.budgets.maxDepth - req.depth,
    );
    for (const share of linkedShares) {
      if (arena.budgets.payloadRemaining <= 0) {
        emitDomainEvent(arena.eventBuffer, {
          actorId: req.actorId,
          castId: req.castId,
          depth: req.depth + share.depth,
          kind: "budget-exhausted",
          origin: { ...pendingConductParentPos },
          originEntityKind: "world",
          parentEventId: dmgEvent.eventId,
          rejectedReason: "payload-budget-exhausted",
          tags: ["status:linked"],
          targetId: share.enemyId,
          team: req.team,
        });
        break;
      }
      arena.budgets.payloadRemaining -= 1;
      resolveAuthoritativeEnemyHit(arena, {
        actorId: req.actorId,
        castId: req.castId,
        critChance: 0,
        critMultiplier: 1,
        depth: req.depth + share.depth,
        impactStatuses: [],
        knockbackDir: { x: 0, y: 0 },
        knockbackDist: 0,
        origin: { ...pendingConductParentPos },
        originEntityKind: "world",
        parentEventId: dmgEvent.eventId,
        rawDamage: share.damage,
        resolveCollision: req.resolveCollision,
        rng: req.rng,
        tags: [...req.tags, "linked-share", "status:linked"],
        targetEnemyId: share.enemyId,
        team: req.team,
      });
    }
  }
}

/**
 * Applies accumulated XP from a deterministic combat step onto `GameplayState`
 * using the exact leveling curve (`getXpForNextLevel`).
 * @param level - Current character level
 * @param xp - Current character XP
 * @param xpToNext - Current XP threshold
 * @param gainedXp - Total XP earned this step
 * @returns Updated level, xp, xpToNext, and earned stat points
 */
export function resolveStepXpProgression(
  level: number,
  xp: number,
  xpToNext: number,
  gainedXp: number,
): {
  gainedLevels: number;
  level: number;
  xp: number;
  xpToNextLevel: number;
} {
  let curLevel = level;
  let curXp = xp + Math.max(0, gainedXp);
  let curThreshold = xpToNext;
  let gainedLevels = 0;
  while (curLevel < MAX_CHARACTER_LEVEL && curXp >= curThreshold) {
    curXp -= curThreshold;
    curLevel += 1;
    gainedLevels += 1;
    curThreshold = getXpForNextLevel(curLevel);
  }
  if (curLevel >= MAX_CHARACTER_LEVEL) {
    curLevel = MAX_CHARACTER_LEVEL;
    curXp = 0;
    curThreshold = getXpForNextLevel(MAX_CHARACTER_LEVEL);
  }
  return {
    gainedLevels,
    level: curLevel,
    xp: curXp,
    xpToNextLevel: curThreshold,
  };
}

/**
 * Helper to create a clean initial `PowerLabRuntimeState`.
 * @returns Empty deterministic runtime sidecar
 */
export function createInitialPowerLabRuntime(): PowerLabRuntimeState {
  return {
    channelingMelee: { active: false, elapsedSeconds: 0, tickAccumulator: 0 },
    comboMeter: { hits: 0, maxHits: 20, resetTimerSeconds: 0 },
    companionEchoes: [],
    conditionalCooldowns: {},
    conditionalRules: [],
    defeatedEnemyIds: {},
    elapsedSeconds: 0,
    enemyRuntime: {},
    equippedRecipes: {},
    heat: {
      heat: 0,
      maxHeat: 100,
      overheated: false,
      overheatRemainingSeconds: 0,
    },
    killStacks: { maxStacks: 10, remainingSeconds: 0, stacks: 0 },
    lastAttackKind: null,
    lastAttackTimeSeconds: null,
    momentumStorage: { maxStoredPower: 40, storedPower: 0 },
    movementForm: {
      phaseRemainingSeconds: 0,
      transformKind: null,
      transformRemainingSeconds: 0,
      transformSpeedMultiplier: 1,
    },
    nextCastCounter: 1,
    nextCueCounter: 1,
    nextSeq: 1,
    possessions: [],
    projectileRuntime: {},
    rewindBuffer: { maxDurationSeconds: 3.5, samples: [] },
    scheduledMeleeStrikes: [],
    spatialEntities: [],
    storedDamage: 0,
    tick: 0,
    visualCues: [],
  };
}

/** Emits a simple cast rejection event without mutating any actor resources. */
export function emitCastRejection(
  buffer: DomainEventBuffer,
  actorId: string,
  castId: string,
  origin: GridPoint,
  reason: string,
  kind: WanderersDomainEventKind = "ability-rejected",
): WanderersDomainEvent {
  return emitDomainEvent(buffer, {
    actorId,
    castId,
    depth: 0,
    kind,
    origin: { ...origin },
    originEntityKind: "player",
    rejectedReason: reason,
    tags: ["rejected"],
    team: "player",
  });
}
