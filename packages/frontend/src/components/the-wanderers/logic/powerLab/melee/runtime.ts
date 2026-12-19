import { ENEMY_ARCHETYPES } from "../../../data/regionContent";
import type { EnemyInstance } from "../../gameplayLoop";
import {
  type ChannelingMeleeState,
  type ChannelStopGuards,
  type ChannelStopReason,
  computePullVector,
  createAirborneLaunchState,
  createScheduledAftershock,
  createScheduledEchoStrike,
  createShockwaveState,
  type DisplacementPeerTarget,
  type ExtendedAirborneState,
  type ExtendedMeleeBehavior,
  type ExtendedScheduledMeleeStrike,
  evaluateCollisionDamage,
  evaluateMeleeHitModifiers,
  type MeleeStrikeSnapshot,
  resolveGrabAndThrowDisplacement,
  resolveSweptDisplacement,
  stepAirborneWithLandingGuard,
  stepChannelingMeleeWithGuards,
  stepTravelingShockwave,
  stopChannelingMelee,
  type TravelingShockwaveState,
} from "../../meleeBehaviors";
import {
  type BufferedMeleeRelease,
  consumeBufferedMeleeRelease,
  isTargetInMeleeArc,
  type MeleeSkillSpec,
  resolveMeleeStrikeSnapshots,
} from "../../meleeSkills";
import type { ExtendedStatusId } from "../../statusReactions";
import type { GridPoint } from "../../wandererSimulation";
import {
  emitDomainEvent,
  getOrCreateEnemyRuntime,
  pushVisualCue,
  resolveAuthoritativeEnemyHit,
  type WorkingCombatArena,
} from "../dispatcher";
import {
  type CombatTeam,
  normalizePoint,
  type SeededRng,
  type WanderersDomainEvent,
  type WorldCollisionAdapter,
} from "../types";

/** Sidecar runtime state owned by the B2 extended melee engine. */
export interface ExtendedMeleeRuntimeState {
  airborneByEnemyId: Record<string, ExtendedAirborneState>;
  bufferedRelease: BufferedMeleeRelease | null;
  channeling: ChannelingMeleeState;
  nextStrikeSeq: number;
  scheduledStrikes: ExtendedScheduledMeleeStrike[];
  shockwaves: TravelingShockwaveState[];
}

/**
 * Creates a clean initial `ExtendedMeleeRuntimeState`.
 * @returns Initial empty melee runtime sidecar
 */
export function createInitialExtendedMeleeRuntime(): ExtendedMeleeRuntimeState {
  return {
    airborneByEnemyId: {},
    bufferedRelease: null,
    channeling: { active: false, elapsedSeconds: 0, tickAccumulator: 0 },
    nextStrikeSeq: 1,
    scheduledStrikes: [],
    shockwaves: [],
  };
}

/** Inputs required to execute one extended melee strike or buffered release. */
export interface ExtendedMeleeCastInput {
  actorId: string;
  aimDir: GridPoint;
  attackerPos: GridPoint;
  attackerVelocity: GridPoint;
  baseDamage: number;
  baseHalfArcRad?: number;
  baseReach: number;
  behaviors: readonly ExtendedMeleeBehavior[];
  castId: string;
  chargeRatio: number;
  depth?: number;
  impactStatuses?: readonly ExtendedStatusId[];
  rng: SeededRng;
  spec: MeleeSkillSpec;
  team?: CombatTeam;
  useBufferedRelease?: boolean;
  world: WorldCollisionAdapter;
}

/** Summary returned by `executeExtendedMeleeStrike`. */
export interface ExtendedMeleeCastResult {
  consumedBufferedRelease: boolean;
  displacementHits: Array<{
    clampedByWall: boolean;
    collidedPeerIds: string[];
    endPos: GridPoint;
    kind: "grab-and-throw" | "knockback" | "pull";
    targetId: string;
  }>;
  effectiveChargeRatio: number;
  hitEnemyIds: string[];
  launchedEnemyIds: string[];
  meleeRuntime: ExtendedMeleeRuntimeState;
  scheduledStrikeIds: string[];
  shockwaveIds: string[];
}

function getEnemyRadius(enemy: EnemyInstance): number {
  const arch = ENEMY_ARCHETYPES[enemy.kind];
  return arch.radius * (enemy.isAlpha ? 1.28 : 1);
}

function toPeerList(
  enemies: readonly EnemyInstance[],
): DisplacementPeerTarget[] {
  return enemies.map((e) => ({
    id: e.id,
    position: { ...e.position },
    radius: getEnemyRadius(e),
  }));
}

function getEnemyFacing(
  arena: WorkingCombatArena,
  enemy: EnemyInstance,
): -1 | 1 {
  const rt = arena.enemyRuntime[enemy.id];
  if (rt) return rt.facing;
  return enemy.facing;
}

/**
 * Starts a channeled melee attack state.
 * @param current - Existing extended melee runtime
 * @returns Updated runtime with channeling active
 */
export function startMeleeChannel(
  current: ExtendedMeleeRuntimeState,
): ExtendedMeleeRuntimeState {
  return {
    ...current,
    channeling: {
      active: true,
      elapsedSeconds: 0,
      tickAccumulator: 0,
    },
  };
}

/**
 * Explicitly cancels an active melee channel and emits a `channel-stopped`
 * domain event when one was running.
 * @param arena - Active working combat arena
 * @param meleeRuntime - Current B2 melee runtime
 * @param actorId - Channeling actor ID
 * @param origin - Actor world position
 * @param reason - Cancellation cause
 * @param castId - Originating channel cast ID
 * @returns Updated melee runtime and optional stop event
 */
export function cancelMeleeChannel(
  arena: WorkingCombatArena,
  meleeRuntime: ExtendedMeleeRuntimeState,
  actorId: string,
  origin: GridPoint,
  reason: ChannelStopReason,
  castId = "channel-cancel",
): {
  event: WanderersDomainEvent | null;
  meleeRuntime: ExtendedMeleeRuntimeState;
} {
  if (!meleeRuntime.channeling.active) {
    return { event: null, meleeRuntime };
  }
  const stopped = stopChannelingMelee(meleeRuntime.channeling, reason);
  const ev = emitDomainEvent(arena.eventBuffer, {
    actorId,
    castId,
    depth: 0,
    kind: "channel-stopped",
    origin: { ...origin },
    originEntityKind: "player",
    rejectedReason: reason,
    tags: ["melee-behavior:channeling", `stop:${reason}`],
    team: "player",
  });
  return {
    event: ev,
    meleeRuntime: {
      ...meleeRuntime,
      channeling: stopped,
    },
  };
}

/**
 * Advances an active channeled melee attack, enforcing stop guards for
 * release, interruption, stun, death, downed state, window blur, and
 * insufficient mana. Emits `channel-stopped` cleanly upon stopping.
 * @param arena - Active working combat arena
 * @param meleeRuntime - Current B2 melee runtime
 * @param actorId - Channeling actor ID
 * @param origin - Actor world position
 * @param availableMana - Current actor mana
 * @param dtSeconds - Elapsed time step
 * @param config - Channeling behavior configuration
 * @param guards - External stop conditions
 * @param castId - Originating cast ID
 * @returns Updated melee runtime, mana spent, tick flag, and stop reason
 */
export function stepMeleeChannel(
  arena: WorkingCombatArena,
  meleeRuntime: ExtendedMeleeRuntimeState,
  actorId: string,
  origin: GridPoint,
  availableMana: number,
  dtSeconds: number,
  config: Extract<ExtendedMeleeBehavior, { kind: "channeling" }>,
  guards: ChannelStopGuards = {},
  castId = "channel-melee",
): {
  manaSpent: number;
  meleeRuntime: ExtendedMeleeRuntimeState;
  shouldStop: boolean;
  stopReason?: ChannelStopReason;
  tickFired: boolean;
} {
  const step = stepChannelingMeleeWithGuards(
    meleeRuntime.channeling,
    availableMana,
    dtSeconds,
    config,
    guards,
  );
  if (step.shouldStop && step.stopReason) {
    emitDomainEvent(arena.eventBuffer, {
      actorId,
      castId,
      depth: 0,
      kind: "channel-stopped",
      origin: { ...origin },
      originEntityKind: "player",
      rejectedReason: step.stopReason,
      tags: ["melee-behavior:channeling", `stop:${step.stopReason}`],
      team: "player",
    });
  }
  return {
    manaSpent: step.manaSpent,
    meleeRuntime: {
      ...meleeRuntime,
      channeling: step.state,
    },
    shouldStop: step.shouldStop,
    stopReason: step.stopReason,
    tickFired: step.tickFired,
  };
}

/**
 * Executes an extended B2 melee cast through the unified `WorkingCombatArena`,
 * composing weapon reach, facing, pre-hit velocity, multi-strike patterns,
 * buffered charge releases, and all 14 extended melee behaviors.
 *
 * @param arena - Active working combat arena for this tick
 * @param meleeRuntime - Current B2 melee sidecar state
 * @param input - Cast snapshot, weapon spec, behaviors, and world adapter
 * @returns Summary of hits, displacements, launches, and scheduled follow-ups
 */
export function executeExtendedMeleeStrike(
  arena: WorkingCombatArena,
  meleeRuntime: ExtendedMeleeRuntimeState,
  input: ExtendedMeleeCastInput,
): ExtendedMeleeCastResult {
  const depth = input.depth ?? 0;
  const team: CombatTeam = input.team ?? "player";
  const impactStatuses = input.impactStatuses ?? [];
  const baseHalfArcRad = input.baseHalfArcRad ?? 0.62;

  const workingRuntime: ExtendedMeleeRuntimeState = {
    ...meleeRuntime,
    airborneByEnemyId: { ...meleeRuntime.airborneByEnemyId },
    scheduledStrikes: [...meleeRuntime.scheduledStrikes],
    shockwaves: [...meleeRuntime.shockwaves],
  };

  let effectiveChargeRatio = Math.min(1, Math.max(0, input.chargeRatio));
  let effectiveAimDir = normalizePoint(input.aimDir);
  let consumedBufferedRelease = false;

  if (input.useBufferedRelease !== false) {
    const consumed = consumeBufferedMeleeRelease(
      workingRuntime.bufferedRelease,
    );
    if (consumed) {
      effectiveChargeRatio = consumed.chargeRatio;
      effectiveAimDir = consumed.aimDir;
      workingRuntime.bufferedRelease = null;
      consumedBufferedRelease = true;
    }
  }

  const strikeSnapshots = resolveMeleeStrikeSnapshots(
    input.baseReach,
    input.spec,
    input.attackerPos,
    effectiveAimDir,
    effectiveChargeRatio,
    baseHalfArcRad,
  );
  const primarySnapshot = strikeSnapshots[0];
  const effectiveReach = primarySnapshot?.reach ?? input.baseReach;

  const castSnapshot: MeleeStrikeSnapshot = {
    actorId: input.actorId,
    aimDir: { ...effectiveAimDir },
    baseDamage: input.baseDamage,
    castId: input.castId,
    chargeRatio: effectiveChargeRatio,
    critChance: input.spec.critChance,
    critMultiplier: input.spec.critMultiplier,
    depth,
    fullCircle: primarySnapshot?.fullCircle ?? input.spec.fullCircle,
    origin: { ...input.attackerPos },
    reach: effectiveReach,
    statuses: [...impactStatuses],
    weaponKind: input.spec.weaponKind,
    widthMultiplier:
      primarySnapshot?.widthMultiplier ?? input.spec.widthMultiplier,
  };

  const pullCfg = input.behaviors.find((b) => b.kind === "pull");
  const launchCfg = input.behaviors.find((b) => b.kind === "launch");
  const bounceCfg = input.behaviors.find((b) => b.kind === "ground-bounce");
  const collisionCfg = input.behaviors.find(
    (b) => b.kind === "collision-damage",
  );
  const aftershockCfg = input.behaviors.find((b) => b.kind === "aftershock");
  const echoCfg = input.behaviors.find((b) => b.kind === "echo-strike");
  const shockwaveCfg = input.behaviors.find((b) => b.kind === "shockwave");
  const grabThrowCfg = input.behaviors.find((b) => b.kind === "grab-and-throw");

  const hitEnemyIds: string[] = [];
  const launchedEnemyIds: string[] = [];
  const scheduledStrikeIds: string[] = [];
  const shockwaveIds: string[] = [];
  const displacementHits: ExtendedMeleeCastResult["displacementHits"] = [];

  // Immediate swings (delaySeconds === 0); delayed flurry swings are scheduled.
  const immediateSwings = strikeSnapshots.filter((s) => s.delaySeconds <= 0);
  const seenTargets = new Set<string>();
  const matchedIds: string[] = [];

  for (const swing of immediateSwings) {
    for (const enemy of arena.enemies) {
      if (enemy.health <= 0 || seenTargets.has(enemy.id)) continue;
      const inArc = isTargetInMeleeArc(
        swing.origin,
        enemy.position,
        getEnemyRadius(enemy),
        swing.angle,
        swing.reach,
        swing.halfArcRad,
        swing.fullCircle,
      );
      if (inArc) {
        seenTargets.add(enemy.id);
        matchedIds.push(enemy.id);
      }
    }
  }

  for (const targetId of matchedIds) {
    const target = arena.enemies.find((e) => e.id === targetId);
    if (!target || target.health <= 0) continue;
    const impactPos = { ...target.position };
    const preHitHpRatio =
      target.maxHealth > 0 ? target.health / target.maxHealth : 1;
    const targetFacing = getEnemyFacing(arena, target);

    const modEval = evaluateMeleeHitModifiers({
      attackerPos: input.attackerPos,
      attackerVelocity: input.attackerVelocity,
      behaviors: input.behaviors,
      chargeRatio: effectiveChargeRatio,
      isBoss: target.isBoss,
      maxReach: effectiveReach,
      targetFacing,
      targetHealth: target.health,
      targetMaxHealth: target.maxHealth,
      targetPos: target.position,
    });

    const hitTags = ["melee", `weapon:${input.spec.weaponKind}`];
    if (modEval.backstabTriggered) hitTags.push("melee-behavior:backstab");
    if (modEval.sweetSpotTriggered) hitTags.push("melee-behavior:sweet-spot");
    if (modEval.perfectTimingTriggered) {
      hitTags.push("melee-behavior:perfect-timing");
    }
    if (modEval.momentumMultiplier > 1) hitTags.push("melee-behavior:momentum");
    if (modEval.executionTriggered) hitTags.push("melee-behavior:execution");
    if (modEval.bossResistedExecution) hitTags.push("boss-resisted-execution");
    if (consumedBufferedRelease) hitTags.push("buffered-release");

    const rawDamage = modEval.instantKill
      ? Math.max(target.health, 1)
      : Math.max(
          1,
          Math.round(input.baseDamage * modEval.totalDamageMultiplier),
        );

    const dx = target.position.x - input.attackerPos.x;
    const dy = target.position.y - input.attackerPos.y;
    const dist = Math.hypot(dx, dy) || 1;
    const knockDir = { x: dx / dist, y: dy / dist };

    // Apply primary hit via authoritative resolver (without letting resolver
    // overwrite our swept displacement or double-arm ground-bounce).
    const behaviorsForResolver = input.behaviors.filter(
      (b) => b.kind !== "launch" && b.kind !== "ground-bounce",
    );
    resolveAuthoritativeEnemyHit(arena, {
      actorId: input.actorId,
      castId: input.castId,
      critChance: modEval.instantKill
        ? 0
        : Math.min(1, input.spec.critChance + modEval.bonusCritChance),
      critMultiplier: input.spec.critMultiplier,
      depth,
      impactStatuses,
      knockbackDir: knockDir,
      knockbackDist: 0,
      meleeBehaviors: behaviorsForResolver,
      origin: { ...input.attackerPos },
      originEntityKind: "player",
      rawDamage,
      resolveCollision: input.world.resolveCollision,
      rng: input.rng,
      tags: hitTags,
      targetEnemyId: target.id,
      team,
    });
    hitEnemyIds.push(target.id);

    const surviving = arena.enemies.find((e) => e.id === target.id);
    if (!surviving || surviving.health <= 0) {
      if (aftershockCfg) {
        const schedId = `aftershock-${input.castId}-${workingRuntime.nextStrikeSeq}`;
        workingRuntime.nextStrikeSeq += 1;
        workingRuntime.scheduledStrikes.push(
          createScheduledAftershock(
            schedId,
            impactPos,
            aftershockCfg,
            castSnapshot,
          ),
        );
        scheduledStrikeIds.push(schedId);
      }
      continue;
    }

    // 1. Pull (with swept collision resolution against walls & peers)
    if (pullCfg) {
      const pullVec = computePullVector(
        surviving.position,
        input.attackerPos,
        pullCfg.pullDistance,
      );
      if (Math.hypot(pullVec.x, pullVec.y) > 0.001) {
        const desired = {
          x: surviving.position.x + pullVec.x,
          y: surviving.position.y + pullVec.y,
        };
        const disp = resolveSweptDisplacement(
          surviving.position,
          desired,
          toPeerList(arena.enemies),
          collisionCfg?.collisionRadius ?? getEnemyRadius(surviving),
          input.world.resolveCollision,
          input.world.isWalkable,
          [surviving.id],
        );
        const sIdx = arena.enemies.findIndex((e) => e.id === surviving.id);
        if (sIdx !== -1 && arena.enemies[sIdx]) {
          arena.enemies[sIdx] = {
            ...arena.enemies[sIdx],
            position: { ...disp.endPos },
          };
        }
        displacementHits.push({
          clampedByWall: disp.clampedByWall,
          collidedPeerIds: disp.collidedPeerIds,
          endPos: disp.endPos,
          kind: "pull",
          targetId: surviving.id,
        });
        emitDomainEvent(arena.eventBuffer, {
          actorId: input.actorId,
          castId: input.castId,
          depth,
          kind: "movement-executed",
          origin: { ...disp.endPos },
          originEntityKind: "player",
          tags: [
            "melee-behavior:pull",
            ...(disp.clampedByWall ? ["wall-hit"] : []),
          ],
          targetId: surviving.id,
          team,
        });
        if (
          collisionCfg &&
          (disp.clampedByWall || disp.collidedPeerIds.length > 0)
        ) {
          applyCollisionSlam(
            arena,
            surviving.id,
            rawDamage,
            disp.clampedByWall,
            disp.collidedPeerIds,
            collisionCfg.damageMultiplier,
            input,
            depth,
            team,
          );
        }
      }
    }

    // 2. Grab & Throw (checks HP ratio, sweeps peers & wall clamp, deals collision slam)
    const afterPullTarget = arena.enemies.find((e) => e.id === target.id);
    if (grabThrowCfg && afterPullTarget && afterPullTarget.health > 0) {
      const throwRes = resolveGrabAndThrowDisplacement(
        afterPullTarget.id,
        preHitHpRatio,
        afterPullTarget.isBoss,
        afterPullTarget.position,
        effectiveAimDir,
        grabThrowCfg,
        toPeerList(arena.enemies),
        collisionCfg?.collisionRadius ?? getEnemyRadius(afterPullTarget),
        input.world.resolveCollision,
        input.world.isWalkable,
      );
      if (throwRes.canGrab && throwRes.displacement) {
        const disp = throwRes.displacement;
        const tIdx = arena.enemies.findIndex(
          (e) => e.id === afterPullTarget.id,
        );
        if (tIdx !== -1 && arena.enemies[tIdx]) {
          arena.enemies[tIdx] = {
            ...arena.enemies[tIdx],
            position: { ...disp.endPos },
          };
        }
        displacementHits.push({
          clampedByWall: disp.clampedByWall,
          collidedPeerIds: disp.collidedPeerIds,
          endPos: disp.endPos,
          kind: "grab-and-throw",
          targetId: afterPullTarget.id,
        });
        emitDomainEvent(arena.eventBuffer, {
          actorId: input.actorId,
          castId: input.castId,
          depth,
          kind: "movement-executed",
          origin: { ...disp.endPos },
          originEntityKind: "player",
          tags: [
            "melee-behavior:grab-and-throw",
            ...(disp.clampedByWall ? ["wall-hit"] : []),
            ...(disp.collidedPeerIds.length > 0 ? ["peer-hit"] : []),
          ],
          targetId: afterPullTarget.id,
          team,
        });
        const slamMult = collisionCfg?.damageMultiplier ?? 0.75;
        const throwBase = Math.max(
          1,
          Math.round(rawDamage * grabThrowCfg.throwDamageRatio),
        );
        if (disp.clampedByWall || disp.collidedPeerIds.length > 0) {
          applyCollisionSlam(
            arena,
            afterPullTarget.id,
            throwBase,
            disp.clampedByWall,
            disp.collidedPeerIds,
            slamMult,
            input,
            depth,
            team,
          );
        }
      }
    }

    // 3. Airborne Launch + Ground Bounce arming (once-only guard)
    const postDispTarget = arena.enemies.find((e) => e.id === target.id);
    if (launchCfg && postDispTarget && postDispTarget.health > 0) {
      const bouncePayload = bounceCfg
        ? {
            baseDamage: rawDamage,
            damageMultiplier: bounceCfg.damageMultiplier,
            radius: bounceCfg.radius,
          }
        : null;
      const airborne = createAirborneLaunchState(
        launchCfg,
        input.castId,
        input.actorId,
        bouncePayload,
      );
      workingRuntime.airborneByEnemyId[postDispTarget.id] = airborne;

      const rt = getOrCreateEnemyRuntime(arena.enemyRuntime, postDispTarget.id);
      arena.enemyRuntime[postDispTarget.id] = {
        ...rt,
        airborne: {
          airDurationSeconds: airborne.airDurationSeconds,
          elapsedSeconds: airborne.elapsedSeconds,
          height: airborne.height,
          peakHeight: airborne.peakHeight,
        },
        airborneCastId: airborne.castId,
        airborneSourceActorId: airborne.sourceActorId,
        pendingBounceBaseDamage: bouncePayload?.baseDamage ?? 0,
        pendingBounceDamageMultiplier: bouncePayload?.damageMultiplier ?? null,
        pendingBounceRadius: bouncePayload?.radius ?? null,
      };
      const lIdx = arena.enemies.findIndex((e) => e.id === postDispTarget.id);
      if (lIdx !== -1 && arena.enemies[lIdx]) {
        arena.enemies[lIdx] = {
          ...arena.enemies[lIdx],
          stunRemainingSeconds: Math.max(
            arena.enemies[lIdx].stunRemainingSeconds,
            airborne.airDurationSeconds,
          ),
          telegraphRemainingSeconds: 0,
          telegraphTarget: null,
        };
      }
      launchedEnemyIds.push(postDispTarget.id);
      emitDomainEvent(arena.eventBuffer, {
        actorId: input.actorId,
        castId: input.castId,
        depth,
        kind: "airborne-launched",
        origin: { ...postDispTarget.position },
        originEntityKind: "player",
        tags: ["melee-behavior:launch", "airborne"],
        targetId: postDispTarget.id,
        team,
      });
      pushVisualCue(
        arena.visualCues,
        arena.nextCueRef,
        arena.budgets.maxVisualCues,
        {
          color: "#fb923c",
          durationSeconds: airborne.airDurationSeconds,
          kind: "airborne-shadow",
          label: "Launch",
          layer: "status",
          origin: { ...postDispTarget.position },
          radius: getEnemyRadius(postDispTarget),
          remainingSeconds: airborne.airDurationSeconds,
        },
      );
    }

    // 4. Schedule delayed Aftershock anchored at original impact position
    if (aftershockCfg) {
      const schedId = `aftershock-${input.castId}-${workingRuntime.nextStrikeSeq}`;
      workingRuntime.nextStrikeSeq += 1;
      workingRuntime.scheduledStrikes.push(
        createScheduledAftershock(
          schedId,
          impactPos,
          aftershockCfg,
          castSnapshot,
        ),
      );
      scheduledStrikeIds.push(schedId);
    }
  }

  // 5. Schedule ghost Echo Strike using original cast snapshot (even if caster moves later)
  if (echoCfg) {
    const echoId = `echo-${input.castId}-${workingRuntime.nextStrikeSeq}`;
    workingRuntime.nextStrikeSeq += 1;
    workingRuntime.scheduledStrikes.push(
      createScheduledEchoStrike(
        echoId,
        input.attackerPos,
        effectiveAimDir,
        echoCfg,
        castSnapshot,
      ),
    );
    scheduledStrikeIds.push(echoId);
  }

  // 6. Spawn traveling Shockwave using original cast snapshot
  if (shockwaveCfg) {
    const waveId = `wave-${input.castId}-${workingRuntime.nextStrikeSeq}`;
    workingRuntime.nextStrikeSeq += 1;
    const wave = createShockwaveState(
      waveId,
      input.attackerPos,
      effectiveAimDir,
      shockwaveCfg,
      castSnapshot,
    );
    workingRuntime.shockwaves.push(wave);
    shockwaveIds.push(waveId);
    pushVisualCue(
      arena.visualCues,
      arena.nextCueRef,
      arena.budgets.maxVisualCues,
      {
        color: "#0ea5e9",
        durationSeconds: Math.min(0.8, wave.maxRange / wave.speed),
        kind: "beam",
        label: "Shockwave",
        layer: "travel",
        origin: { ...wave.origin },
        radius: wave.radius,
        remainingSeconds: Math.min(0.8, wave.maxRange / wave.speed),
        target: {
          x: wave.origin.x + wave.direction.x * wave.maxRange,
          y: wave.origin.y + wave.direction.y * wave.maxRange,
        },
      },
    );
  }

  return {
    consumedBufferedRelease,
    displacementHits,
    effectiveChargeRatio,
    hitEnemyIds,
    launchedEnemyIds,
    meleeRuntime: workingRuntime,
    scheduledStrikeIds,
    shockwaveIds,
  };
}

function applyCollisionSlam(
  arena: WorkingCombatArena,
  selfEnemyId: string,
  baseDamage: number,
  collidedWithWall: boolean,
  collidedPeerIds: readonly string[],
  multiplier: number,
  input: ExtendedMeleeCastInput,
  depth: number,
  team: CombatTeam,
): void {
  const slam = evaluateCollisionDamage(
    baseDamage,
    collidedWithWall,
    collidedPeerIds,
    multiplier,
  );
  if (slam.selfDamage > 0) {
    const selfEnemy = arena.enemies.find((e) => e.id === selfEnemyId);
    if (selfEnemy && selfEnemy.health > 0) {
      resolveAuthoritativeEnemyHit(arena, {
        actorId: input.actorId,
        castId: input.castId,
        critChance: 0,
        critMultiplier: 1,
        depth: depth + 1,
        impactStatuses: [],
        knockbackDir: { x: 0, y: 0 },
        knockbackDist: 0,
        origin: { ...selfEnemy.position },
        originEntityKind: "world",
        rawDamage: slam.selfDamage,
        resolveCollision: input.world.resolveCollision,
        rng: input.rng,
        tags: [
          "melee-behavior:collision-damage",
          collidedWithWall ? "wall-slam" : "peer-slam",
        ],
        targetEnemyId: selfEnemyId,
        team,
      });
    }
  }
  if (slam.peerDamage > 0) {
    for (const peerId of slam.peerIds) {
      const peer = arena.enemies.find((e) => e.id === peerId);
      if (!peer || peer.health <= 0) continue;
      resolveAuthoritativeEnemyHit(arena, {
        actorId: input.actorId,
        castId: input.castId,
        critChance: 0,
        critMultiplier: 1,
        depth: depth + 1,
        impactStatuses: [],
        knockbackDir: normalizePoint(input.aimDir),
        knockbackDist: 0.35,
        origin: { ...peer.position },
        originEntityKind: "world",
        rawDamage: slam.peerDamage,
        resolveCollision: input.world.resolveCollision,
        rng: input.rng,
        tags: ["melee-behavior:collision-damage", "peer-slam"],
        targetEnemyId: peerId,
        team,
      });
    }
  }
}

/**
 * Advances all active B2 extended melee timers for one deterministic tick:
 * - Airborne disable & once-only wall-clamped landing + Ground Bounce AoE
 * - Delayed `aftershock` and `echo-strike` using their original cast snapshot
 * - Traveling `shockwave`s hitting each enemy at most once and stopping at walls
 *
 * @param arena - Active working combat arena for this tick
 * @param meleeRuntime - Current B2 melee sidecar state
 * @param dtSeconds - Elapsed simulation step
 * @param rng - Deterministic PRNG
 * @param world - Pure world collision adapter
 * @returns Updated `ExtendedMeleeRuntimeState` and summary flags
 */
export function stepExtendedMeleeRuntime(
  arena: WorkingCombatArena,
  meleeRuntime: ExtendedMeleeRuntimeState,
  dtSeconds: number,
  rng: SeededRng,
  world: WorldCollisionAdapter,
): {
  landedEnemyIds: string[];
  meleeRuntime: ExtendedMeleeRuntimeState;
  shockwaveHits: Array<{ enemyId: string; waveId: string }>;
  triggeredStrikeIds: string[];
} {
  const dt = Math.max(0, dtSeconds);
  const nextAirborne: Record<string, ExtendedAirborneState> = {
    ...meleeRuntime.airborneByEnemyId,
  };
  const landedEnemyIds: string[] = [];
  const triggeredStrikeIds: string[] = [];
  const shockwaveHits: Array<{ enemyId: string; waveId: string }> = [];

  // 1. Step airborne states (at most one landing damage burst per launch!)
  for (const [enemyId, airborne] of Object.entries(
    meleeRuntime.airborneByEnemyId,
  )) {
    const enemy = arena.enemies.find((e) => e.id === enemyId);
    if (!enemy || enemy.health <= 0) {
      delete nextAirborne[enemyId];
      continue;
    }
    const stepped = stepAirborneWithLandingGuard(airborne, dt);
    if (!stepped.landed && stepped.state) {
      nextAirborne[enemyId] = stepped.state;
      const rt = getOrCreateEnemyRuntime(arena.enemyRuntime, enemyId);
      arena.enemyRuntime[enemyId] = {
        ...rt,
        airborne: {
          airDurationSeconds: stepped.state.airDurationSeconds,
          elapsedSeconds: stepped.state.elapsedSeconds,
          height: stepped.state.height,
          peakHeight: stepped.state.peakHeight,
        },
      };
      const idx = arena.enemies.findIndex((e) => e.id === enemyId);
      if (idx !== -1 && arena.enemies[idx]) {
        arena.enemies[idx] = {
          ...arena.enemies[idx],
          stunRemainingSeconds: Math.max(
            arena.enemies[idx].stunRemainingSeconds,
            dt + 0.02,
          ),
          telegraphRemainingSeconds: 0,
          telegraphTarget: null,
        };
      }
      continue;
    }

    // Consume & remove airborne entry BEFORE resolving AoE so duplicate landings cannot happen.
    delete nextAirborne[enemyId];
    const safeLandingPos = world.resolveCollision(enemy.position);
    const eIdx = arena.enemies.findIndex((e) => e.id === enemyId);
    if (eIdx !== -1 && arena.enemies[eIdx]) {
      arena.enemies[eIdx] = {
        ...arena.enemies[eIdx],
        position: { ...safeLandingPos },
      };
    }
    const rt = getOrCreateEnemyRuntime(arena.enemyRuntime, enemyId);
    arena.enemyRuntime[enemyId] = {
      ...rt,
      airborne: null,
      airborneCastId: null,
      airborneSourceActorId: null,
      pendingBounceBaseDamage: 0,
      pendingBounceDamageMultiplier: null,
      pendingBounceRadius: null,
    };

    landedEnemyIds.push(enemyId);
    const landEvent = emitDomainEvent(arena.eventBuffer, {
      actorId: airborne.sourceActorId,
      castId: airborne.castId,
      depth: 1,
      kind: "airborne-landed",
      origin: { ...safeLandingPos },
      originEntityKind: "world",
      tags: ["airborne", "landing"],
      targetId: enemyId,
      team: "player",
    });

    if (stepped.triggerBounce) {
      const bounce = stepped.triggerBounce;
      const bounceDmg = Math.max(
        1,
        Math.round(bounce.baseDamage * bounce.damageMultiplier),
      );
      pushVisualCue(
        arena.visualCues,
        arena.nextCueRef,
        arena.budgets.maxVisualCues,
        {
          color: "#f97316",
          durationSeconds: 0.4,
          kind: "ground-bounce-ring",
          label: "Ground Bounce",
          layer: "hit",
          origin: { ...safeLandingPos },
          radius: bounce.radius,
          remainingSeconds: 0.4,
        },
      );
      const targets = arena.enemies
        .filter((peer) => {
          return (
            Math.hypot(
              peer.position.x - safeLandingPos.x,
              peer.position.y - safeLandingPos.y,
            ) <=
            bounce.radius + getEnemyRadius(peer)
          );
        })
        .map((peer) => peer.id);
      for (const peerId of targets) {
        resolveAuthoritativeEnemyHit(arena, {
          actorId: airborne.sourceActorId,
          castId: airborne.castId,
          critChance: 0,
          critMultiplier: 1,
          depth: 1,
          impactStatuses: [],
          knockbackDir: { x: 1, y: 0 },
          knockbackDist: 0.25,
          origin: { ...safeLandingPos },
          originEntityKind: "world",
          parentEventId: landEvent.eventId,
          rawDamage: bounceDmg,
          resolveCollision: world.resolveCollision,
          rng,
          tags: ["melee-behavior:ground-bounce", "landing-burst"],
          targetEnemyId: peerId,
          team: "player",
        });
      }
    }
  }

  // 2. Step scheduled Aftershock & Echo Strikes using their frozen cast snapshot
  const remainingStrikes: ExtendedScheduledMeleeStrike[] = [];
  for (const strike of meleeRuntime.scheduledStrikes) {
    const nextDelay = strike.delayRemainingSeconds - dt;
    if (nextDelay > 0) {
      remainingStrikes.push({ ...strike, delayRemainingSeconds: nextDelay });
      continue;
    }
    triggeredStrikeIds.push(strike.id);
    const snap = strike.snapshot;
    const strikeDmg = Math.max(
      1,
      Math.round(snap.baseDamage * strike.damageRatio),
    );
    const strikeEvent = emitDomainEvent(arena.eventBuffer, {
      actorId: snap.actorId,
      castId: snap.castId,
      damage: strikeDmg,
      depth: snap.depth + 1,
      kind: "scheduled-strike-fired",
      origin: { ...strike.position },
      originEntityKind: "world",
      tags: [`melee-behavior:${strike.kind}`, "from-snapshot"],
      team: "player",
    });

    pushVisualCue(
      arena.visualCues,
      arena.nextCueRef,
      arena.budgets.maxVisualCues,
      {
        color: strike.kind === "aftershock" ? "#a855f7" : "#38bdf8",
        durationSeconds: 0.36,
        kind: "aftershock-ring",
        label: strike.kind === "aftershock" ? "Aftershock" : "Echo Strike",
        layer: "hit",
        origin: { ...strike.position },
        radius: strike.radius,
        remainingSeconds: 0.36,
      },
    );

    const targets = arena.enemies
      .filter((peer) => {
        if (strike.kind === "echo-strike") {
          const aimAngle = Math.atan2(snap.aimDir.y, snap.aimDir.x);
          const halfArc = snap.fullCircle
            ? Math.PI
            : Math.min(Math.PI, 0.62 * Math.max(0.5, snap.widthMultiplier));
          return isTargetInMeleeArc(
            strike.position,
            peer.position,
            getEnemyRadius(peer),
            aimAngle,
            snap.reach,
            halfArc,
            snap.fullCircle,
          );
        }
        return (
          Math.hypot(
            peer.position.x - strike.position.x,
            peer.position.y - strike.position.y,
          ) <=
          strike.radius + getEnemyRadius(peer)
        );
      })
      .map((peer) => peer.id);

    for (const peerId of targets) {
      resolveAuthoritativeEnemyHit(arena, {
        actorId: snap.actorId,
        castId: snap.castId,
        critChance: snap.critChance,
        critMultiplier: snap.critMultiplier,
        depth: snap.depth + 1,
        impactStatuses: snap.statuses,
        knockbackDir: normalizePoint(snap.aimDir),
        knockbackDist: 0.2,
        origin: { ...strike.position },
        originEntityKind: "world",
        parentEventId: strikeEvent.eventId,
        rawDamage: strikeDmg,
        resolveCollision: world.resolveCollision,
        rng,
        tags: [`melee-behavior:${strike.kind}`, "from-snapshot"],
        targetEnemyId: peerId,
        team: "player",
      });
    }
  }

  // 3. Step traveling Shockwaves using their frozen cast snapshot
  const remainingWaves: TravelingShockwaveState[] = [];
  for (const wave of meleeRuntime.shockwaves) {
    const step = stepTravelingShockwave(
      wave,
      dt,
      toPeerList(arena.enemies),
      world.resolveCollision,
      world.isWalkable,
    );
    for (const hitId of step.hitEnemyIds) {
      shockwaveHits.push({ enemyId: hitId, waveId: wave.id });
      const target = arena.enemies.find((e) => e.id === hitId);
      if (!target || target.health <= 0) continue;
      resolveAuthoritativeEnemyHit(arena, {
        actorId: wave.snapshot.actorId,
        castId: wave.snapshot.castId,
        critChance: wave.snapshot.critChance,
        critMultiplier: wave.snapshot.critMultiplier,
        depth: wave.snapshot.depth + 1,
        impactStatuses: wave.snapshot.statuses,
        knockbackDir: { ...wave.direction },
        knockbackDist: 0.35,
        origin: { ...step.wave.position },
        originEntityKind: "world",
        rawDamage: wave.damage,
        resolveCollision: world.resolveCollision,
        rng,
        tags: [
          "melee-behavior:shockwave",
          "from-snapshot",
          ...(step.hitWall ? ["wall-hit"] : []),
        ],
        targetEnemyId: hitId,
        team: "player",
      });
    }
    if (!step.expired && step.wave.alive) {
      remainingWaves.push(step.wave);
    }
  }

  return {
    landedEnemyIds,
    meleeRuntime: {
      ...meleeRuntime,
      airborneByEnemyId: nextAirborne,
      scheduledStrikes: remainingStrikes,
      shockwaves: remainingWaves,
    },
    shockwaveHits,
    triggeredStrikeIds,
  };
}
