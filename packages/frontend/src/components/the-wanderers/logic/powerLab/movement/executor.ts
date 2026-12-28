import {
  POWER_RECIPE_SCHEMA_VERSION,
  type PowerRecipe,
} from "@resync-game-framework/api";
import type { MeleeStatusEffectId } from "../../meleeSkills";
import {
  type ActiveMovementEffect,
  activatePhaseForm,
  activateTransformationForm,
  addStoredMomentum,
  type BurrowState,
  canPhaseThroughObstacles,
  computeBlinkDestination,
  computeGrappleStep,
  computePositionSwap,
  computeSafeRewindResult,
  computeShadowStepCandidates,
  consumeStoredMomentum,
  createBurrowState,
  createLeapState,
  createMovementDashClone,
  createMovementTrailSegment,
  evaluatePerfectDodge,
  type LeapState,
  MOVEMENT_MECHANIC_CATALOG,
  type MomentumStorageState,
  type MovementDashClone,
  type MovementFormState,
  type MovementMechanicKind,
  type MovementTrailSegment,
  type MovementTransformKind,
  type PerfectDodgeReward,
  type RewindBuffer,
  resetRewindBufferAfterUse,
  stepMovementForm,
} from "../../movementMechanics";
import type { SpatialEntity } from "../../spatialFields";
import {
  type GridPoint,
  stepWandererWithTelemetry,
  type WandererConfig,
  type WandererState,
  type WandererStepTelemetry,
} from "../../wandererSimulation";
import { type DomainEventBuffer, emitDomainEvent } from "../dispatcher";
import type { PowerVisualCue, WanderersDomainEventKind } from "../types";
import {
  checkLandingValidity,
  detectSweptFieldCrossings,
  type MovementValidationContext,
  resolveMovementRay,
  resolveNearestWalkableLanding,
  resolveTeleportLanding,
  resolveWallPhaseTeleport,
  type SweptFieldCrossingDescriptor,
} from "./raycast";

/** Event payload draft emitted by pure movement executors. */
export interface MovementEventDraft {
  amount?: number;
  kind: WanderersDomainEventKind;
  origin: GridPoint;
  rejectedReason?: string;
  tags: string[];
  targetId?: string;
}

/** Input parameters for executing any of the 13 movement mechanics. */
export interface MovementExecutionRequest {
  actorHealth: number;
  actorId: string;
  actorPosition: GridPoint;
  aimDir?: GridPoint;
  alreadyPerfectDodgedThisDash?: boolean;
  consumeMomentum?: boolean;
  currentRunStatus?: "dead" | "downed" | "playing" | "victory";
  facing?: -1 | 1;
  mechanic: MovementMechanicKind;
  momentumState?: MomentumStorageState;
  movementForm?: MovementFormState;
  nextId?: string;
  params?: {
    accelPerSecond?: number;
    baseSpeed?: number;
    behindOffset?: number;
    bombRadius?: number;
    bonusDamageMultiplier?: number;
    carryEnemies?: number;
    cloneDurationSeconds?: number;
    color?: string;
    contactBurnDamageRatio?: number;
    contactBurnSeconds?: number;
    cooldownRefundSeconds?: number;
    damagePerTick?: number;
    damageRatio?: number;
    dashDelaySeconds?: number;
    dashDistance?: number;
    dashDurationSeconds?: number;
    distance?: number;
    durationSeconds?: number;
    element?: MovementTrailSegment["element"];
    eruptDamageRatio?: number;
    baseDamageRatio?: number;
    baseRadius?: number;
    blastRadius?: number;
    eruptKnockbackDist?: number;
    eruptRadius?: number;
    explodeDamageRatio?: number;
    explodeRadius?: number;
    explosionVfx?: string;
    forward?: number;
    holdToCharge?: number;
    hops?: number;
    hpRestoreRatio?: number;
    invulnerabilityExtensionSeconds?: number;
    knockbackDist?: number;
    label?: string;
    leapDurationSeconds?: number;
    manaRefund?: number;
    maxBlastRadius?: number;
    maxChargeSeconds?: number;
    maxDamageRatio?: number;
    maxDistance?: number;
    maxDurationSeconds?: number;
    holdToChannel?: number;
    maxHoldDurationSeconds?: number;
    maxHopRange?: number;
    maxHpRestore?: number;
    maxKnockbackDist?: number;
    maxPeakHeight?: number;
    maxRadius?: number;
    maxSlamDamageRatio?: number;
    maxSlamRadius?: number;
    maxSpeed?: number;
    minDistance?: number;
    minHoldDurationSeconds?: number;
    passDamageRatio?: number;
    passRadius?: number;
    peakHeight?: number;
    powerPerUnit?: number;
    pullDurationSeconds?: number;
    radius?: number;
    shockwaveRadius?: number;
    slamDamageRatio?: number;
    slamRadius?: number;
    speed?: number;
    speedMultiplier?: number;
    pullRadius?: number;
    pullStrength?: number;
    spitDurationSeconds?: number;
    statusId?: string;
    stopGap?: number;
    tickIntervalSeconds?: number;
    transformKind?: MovementTransformKind;
    visualSlot?: string;
    visualTheme?: string;
    windowSeconds?: number;
  };
  /** When `mechanic` is `dash-trail` or `momentum-storage`, optional explicit end point. */
  resolvedToPosition?: GridPoint;
  rewindBuffer?: RewindBuffer;
  secondsUntilAttackLands?: number;
  spatialEntities?: readonly SpatialEntity[];
  targetFacing?: -1 | 1;
  targetId?: string;
  targetPosition?: GridPoint;
  validation: MovementValidationContext;
}

/** Deterministic output of executing one movement mechanic. */
export interface MovementExecutionResult {
  blocked: boolean;
  blockedReason?: "collision" | "occupied" | "out-of-bounds" | "unwalkable";
  burrowState?: BurrowState;
  clamped: boolean;
  dashClone?: MovementDashClone;
  distanceMoved: number;
  domainEvents: MovementEventDraft[];
  executed: boolean;
  fieldCrossings: SweptFieldCrossingDescriptor[];
  from: GridPoint;
  leapState?: LeapState;
  mechanic: MovementMechanicKind;
  momentumBonusDamage?: number;
  momentumState?: MomentumStorageState;
  movementForm?: MovementFormState;
  perfectDodgeReward?: PerfectDodgeReward;
  phaseBypassed: boolean;
  rejectedReason?: string;
  rewindBuffer?: RewindBuffer;
  rewindRestore?: {
    healthRestored: number;
    permittedStateOnly: true;
    restoredHealth: number;
    rewoundToTimeSeconds: number;
  };
  spawnedEffect?: ActiveMovementEffect;
  surface: string;
  targetFrom?: GridPoint;
  targetId?: string;
  targetTo?: GridPoint;
  to: GridPoint;
  trailSegment?: MovementTrailSegment;
  visualCues: Omit<PowerVisualCue, "id">[];
}

/** Tracks active dash state to guarantee strictly one start/end event pair per dash. */
export interface DashLifecycleTracker {
  activeDashId: number | null;
  crossedEntityIds: Set<string>;
  nextDashId: number;
  perfectDodgedThisDash: boolean;
}

/**
 * Creates a clean `DashLifecycleTracker` with no active dash.
 * @returns Initialized tracker
 */
export function createDashLifecycleTracker(): DashLifecycleTracker {
  return {
    activeDashId: null,
    crossedEntityIds: new Set(),
    nextDashId: 1,
    perfectDodgedThisDash: false,
  };
}

/**
 * Steps a `WandererState` with `stepWandererWithTelemetry` while maintaining
 * strict single-pair dash start/end tracking and entry-once swept field-crossing
 * detection across the entire dash segment.
 *
 * @param state - Previous wanderer state
 * @param tracker - Dash lifecycle tracker
 * @param dtSeconds - Elapsed step in seconds
 * @param spatialEntities - Active spatial entities for field-crossing detection
 * @param config - Wanderer locomotion config
 * @param rng - Deterministic PRNG
 * @param moveInput - Directional input vector
 * @param resolvePosition - Optional collision callback
 * @returns Updated state, tracker, telemetry, field crossings, and event drafts
 */
export function stepDashLifecycle(
  state: WandererState,
  tracker: DashLifecycleTracker,
  dtSeconds: number,
  spatialEntities: readonly SpatialEntity[] | undefined,
  config?: WandererConfig,
  rng?: () => number,
  moveInput?: GridPoint,
  resolvePosition?: (point: GridPoint, from: GridPoint) => GridPoint,
): {
  dashId: number | null;
  domainEvents: MovementEventDraft[];
  fieldCrossings: SweptFieldCrossingDescriptor[];
  nextState: WandererState;
  telemetry: WandererStepTelemetry;
  tracker: DashLifecycleTracker;
} {
  const telemetry = stepWandererWithTelemetry(
    state,
    dtSeconds,
    config,
    rng,
    moveInput,
    resolvePosition,
  );
  const domainEvents: MovementEventDraft[] = [];
  let activeDashId = tracker.activeDashId;
  let nextDashId = tracker.nextDashId;
  let crossedEntityIds = new Set(tracker.crossedEntityIds);
  let perfectDodgedThisDash = tracker.perfectDodgedThisDash;

  if (telemetry.dashStarted && activeDashId === null) {
    activeDashId = nextDashId;
    nextDashId += 1;
    crossedEntityIds = new Set();
    perfectDodgedThisDash = false;
    domainEvents.push({
      kind: "trigger-fired",
      origin: { ...telemetry.from },
      tags: ["on-dash-start", `dash:${activeDashId}`],
    });
  }

  const isDashingNow =
    activeDashId !== null || telemetry.dashStarted || telemetry.dashEnded;
  const fieldCrossings = isDashingNow
    ? detectSweptFieldCrossings(
        telemetry.from,
        telemetry.to,
        spatialEntities,
        crossedEntityIds,
        "dodge",
      )
    : [];

  for (const crossing of fieldCrossings) {
    crossedEntityIds.add(crossing.entityId);
    if (crossing.comboOutcome) {
      domainEvents.push({
        kind: "field-combo",
        origin: { ...crossing.entryPoint },
        tags: [
          `field:${crossing.element ?? "none"}`,
          "action:dodge",
          `combo:${crossing.comboOutcome.id}`,
        ],
        targetId: crossing.entityId,
      });
    }
  }

  const emittedDashId = activeDashId;
  if (telemetry.dashEnded && activeDashId !== null) {
    domainEvents.push({
      kind: "trigger-fired",
      origin: { ...telemetry.to },
      tags: ["on-dash-end", `dash:${activeDashId}`],
    });
    activeDashId = null;
    crossedEntityIds = new Set();
    perfectDodgedThisDash = false;
  }

  return {
    dashId: emittedDashId,
    domainEvents,
    fieldCrossings,
    nextState: telemetry.nextState,
    telemetry,
    tracker: {
      activeDashId,
      crossedEntityIds,
      nextDashId,
      perfectDodgedThisDash,
    },
  };
}

/**
 * Advances `MovementFormState` timers and resolves a safe walkable landing spot
 * if `phase` or a wall-passing transformation expires while inside an obstacle.
 *
 * @param form - Current phase/transformation state
 * @param position - Current actor world coordinate
 * @param dtSeconds - Elapsed time step in seconds
 * @param validation - World collision/walkability/occupancy context
 * @returns Updated form state, safe position, and whether recovery relocated the actor
 */
export function stepMovementFormSafely(
  form: MovementFormState,
  position: GridPoint,
  dtSeconds: number,
  validation: MovementValidationContext,
): {
  form: MovementFormState;
  position: GridPoint;
  relocated: boolean;
  surface: string;
} {
  const couldPhaseBefore = canPhaseThroughObstacles(form);
  const nextForm = stepMovementForm(form, dtSeconds);
  const canPhaseAfter = canPhaseThroughObstacles(nextForm);

  if (couldPhaseBefore && !canPhaseAfter) {
    const landing = resolveNearestWalkableLanding(position, validation);
    return {
      form: nextForm,
      position: landing.position,
      relocated:
        Math.hypot(
          landing.position.x - position.x,
          landing.position.y - position.y,
        ) > 1e-4,
      surface: landing.surface,
    };
  }

  return {
    form: nextForm,
    position: { ...position },
    relocated: false,
    surface: validation.collision.getSurface(position),
  };
}

function makeRejectedResult(
  req: MovementExecutionRequest,
  reason: string,
): MovementExecutionResult {
  const pos = { ...req.actorPosition };
  return {
    blocked: true,
    clamped: false,
    distanceMoved: 0,
    domainEvents: [
      {
        kind: "ability-rejected",
        origin: pos,
        rejectedReason: reason,
        tags: [`movement:${req.mechanic}`, "rejected"],
        targetId: req.targetId,
      },
    ],
    executed: false,
    fieldCrossings: [],
    from: pos,
    mechanic: req.mechanic,
    phaseBypassed: false,
    rejectedReason: reason,
    surface: req.validation.collision.getSurface(pos),
    to: pos,
    visualCues: [],
  };
}

function buildFieldCrossingsAndEvents(
  from: GridPoint,
  to: GridPoint,
  spatialEntities: readonly SpatialEntity[] | undefined,
): {
  crossings: SweptFieldCrossingDescriptor[];
  events: MovementEventDraft[];
} {
  const crossings = detectSweptFieldCrossings(
    from,
    to,
    spatialEntities,
    new Set(),
    "dodge",
  );
  const events: MovementEventDraft[] = [];
  for (const crossing of crossings) {
    if (crossing.comboOutcome) {
      events.push({
        kind: "field-combo",
        origin: { ...crossing.entryPoint },
        tags: [
          `field:${crossing.element ?? "none"}`,
          "action:dodge",
          `combo:${crossing.comboOutcome.id}`,
        ],
        targetId: crossing.entityId,
      });
    }
  }
  return { crossings, events };
}

/**
 * Pure deterministic executor for all 13 movement mechanics respecting world
 * bounds, collision, walkability, occupancy, phase rules, and safe rewind state.
 *
 * @param req - Movement execution request
 * @returns Complete immutable execution result with events, cues, and field crossings
 */
export function executeMovementMechanic(
  req: MovementExecutionRequest,
): MovementExecutionResult {
  const from = { ...req.actorPosition };
  const phaseActive =
    Boolean(req.validation.phaseActive) ||
    (req.movementForm ? canPhaseThroughObstacles(req.movementForm) : false);
  const ctx: MovementValidationContext = {
    ...req.validation,
    ignoreActorIds: [req.actorId, ...(req.validation.ignoreActorIds ?? [])],
    phaseActive,
  };
  const params = req.params ?? {};
  const aim = req.aimDir ?? { x: req.facing ?? 1, y: 0 };
  const id = req.nextId ?? `${req.mechanic}-1`;

  if (req.currentRunStatus === "dead" || req.currentRunStatus === "downed") {
    return makeRejectedResult(req, "actor-incapacitated");
  }

  switch (req.mechanic) {
    case "blink": {
      const distance = Math.max(0.5, params.distance ?? 3.8);
      const desired = computeBlinkDestination(from, aim, distance);
      const landing = resolveWallPhaseTeleport(from, desired, ctx);
      const dist = Math.hypot(
        landing.position.x - from.x,
        landing.position.y - from.y,
      );
      const { crossings, events } = buildFieldCrossingsAndEvents(
        from,
        landing.position,
        req.spatialEntities,
      );
      return {
        blocked: landing.blocked,
        blockedReason: landing.blockedReason,
        clamped: landing.clamped,
        distanceMoved: dist,
        domainEvents: [
          {
            kind: "movement-executed",
            origin: landing.position,
            tags: [
              "movement:blink",
              ...(landing.phaseBypassed ? ["phase"] : []),
            ],
          },
          ...events,
        ],
        executed: true,
        fieldCrossings: crossings,
        from,
        mechanic: "blink",
        phaseBypassed: landing.phaseBypassed,
        surface: landing.surface,
        to: landing.position,
        visualCues: [
          params.visualTheme === "briar"
            ? {
                color: "#15803d",
                durationSeconds: 0.45,
                kind: "trail-segment",
                label: "Briar Ambush",
                layer: "trail",
                origin: from,
                remainingSeconds: 0.45,
                target: landing.position,
              }
            : {
                color: params.color ?? MOVEMENT_MECHANIC_CATALOG.blink.color,
                durationSeconds: 0.25,
                kind: "trail-segment",
                label: "Blink",
                layer: "trail",
                origin: from,
                remainingSeconds: 0.25,
                target: landing.position,
              },
        ],
      };
    }

    case "burrow": {
      const distance = Math.max(1.0, params.distance ?? 4.2);
      const desired = computeBlinkDestination(from, aim, distance);
      // Burrow tunnels beneath enemies and erupts to knock them back, so only walls/bounds block the exit.
      const landing = resolveTeleportLanding(from, desired, {
        ...ctx,
        occupied: undefined,
        phaseActive: false,
      });
      const burrowState = createBurrowState(from, landing.position, {
        durationSeconds: params.durationSeconds ?? 0.55,
        eruptDamageRatio: params.eruptDamageRatio ?? 1.15,
        eruptKnockbackDist: params.eruptKnockbackDist ?? 2.0,
        eruptRadius: params.eruptRadius ?? 2.4,
        passDamageRatio: params.passDamageRatio ?? 0.55,
        passRadius: params.passRadius ?? 1.05,
        visualTheme:
          params.visualTheme === "worldtree" ||
          params.visualTheme === "quake" ||
          params.visualTheme === "obelisk" ||
          params.visualTheme === "mycelium"
            ? params.visualTheme
            : undefined,
      });
      const dist = Math.hypot(
        landing.position.x - from.x,
        landing.position.y - from.y,
      );
      return {
        blocked: landing.blocked,
        blockedReason: landing.blockedReason,
        burrowState,
        clamped: landing.clamped,
        distanceMoved: dist,
        domainEvents: [
          {
            kind: "movement-executed",
            origin: from,
            tags: ["movement:burrow", "underground"],
          },
        ],
        executed: true,
        fieldCrossings: [],
        from,
        mechanic: "burrow",
        phaseBypassed: false,
        surface: landing.surface,
        to: landing.position,
        visualCues: [
          {
            color: params.color ?? MOVEMENT_MECHANIC_CATALOG.burrow.color,
            durationSeconds: 0.3,
            kind: "field-ring",
            label: "Burrow Dive",
            layer: "cast",
            origin: from,
            radius: 0.85,
            remainingSeconds: 0.3,
          },
        ],
      };
    }

    case "phase": {
      const duration = Math.max(0.1, params.durationSeconds ?? 0.85);
      const baseForm: MovementFormState = req.movementForm ?? {
        phaseRemainingSeconds: 0,
        transformKind: null,
        transformRemainingSeconds: 0,
        transformSpeedMultiplier: 1,
      };
      const nextForm = activatePhaseForm(baseForm, duration);
      return {
        blocked: false,
        clamped: false,
        distanceMoved: 0,
        domainEvents: [
          {
            kind: "movement-executed",
            origin: from,
            tags: ["movement:phase", "phase-active"],
          },
        ],
        executed: true,
        fieldCrossings: [],
        from,
        mechanic: "phase",
        movementForm: nextForm,
        phaseBypassed: true,
        surface: ctx.collision.getSurface(from),
        to: from,
        visualCues: [
          {
            color: MOVEMENT_MECHANIC_CATALOG.phase.color,
            durationSeconds: Math.min(0.8, duration),
            kind: "field-ring",
            label: "Phase",
            layer: "cast",
            origin: from,
            radius: 0.9,
            remainingSeconds: Math.min(0.8, duration),
          },
        ],
      };
    }

    case "leap": {
      const distance = Math.max(0.5, params.distance ?? 4.0);
      const isHoldToCharge = Boolean(params.holdToCharge);
      const visualTheme =
        params.visualTheme === "monolith"
          ? "monolith"
          : params.visualTheme === "phoenix"
            ? "phoenix"
            : undefined;
      const desired = computeBlinkDestination(from, aim, distance);
      // Leaps jump over interior hazards/gaps, so validate the final landing surface strictly.
      const landing = resolveTeleportLanding(from, desired, {
        ...ctx,
        phaseActive: false,
      });
      const leapState = createLeapState(from, landing.position, {
        aimDir: aim,
        durationSeconds: params.durationSeconds ?? 0.45,
        holdToCharge: isHoldToCharge,
        maxChargeSeconds: params.maxChargeSeconds,
        maxDistance: params.maxDistance,
        maxDurationSeconds: params.maxDurationSeconds,
        maxPeakHeight: params.maxPeakHeight,
        maxSlamDamageRatio: params.maxSlamDamageRatio,
        maxSlamRadius: params.maxSlamRadius,
        minDistance: params.minDistance ?? distance,
        peakHeight: params.peakHeight ?? 2.0,
        slamDamageRatio: params.slamDamageRatio ?? 0.8,
        slamRadius: params.slamRadius ?? 2.2,
        visualTheme,
      });
      const dist = Math.hypot(
        landing.position.x - from.x,
        landing.position.y - from.y,
      );
      return {
        blocked: landing.blocked,
        blockedReason: landing.blockedReason,
        clamped: landing.clamped,
        distanceMoved: dist,
        domainEvents: isHoldToCharge
          ? [
              {
                kind: "movement-executed",
                origin: from,
                tags: [
                  "movement:leap",
                  "charge-start",
                  ...(visualTheme ? [`visual:${visualTheme}`] : []),
                ],
              },
            ]
          : [
              {
                kind: "airborne-launched",
                origin: from,
                tags: [
                  "movement:leap",
                  ...(visualTheme ? [`visual:${visualTheme}`] : []),
                ],
              },
              {
                kind: "movement-executed",
                origin: landing.position,
                tags: ["movement:leap"],
              },
            ],
        executed: true,
        fieldCrossings: [],
        from,
        leapState,
        mechanic: "leap",
        phaseBypassed: false,
        surface: landing.surface,
        to: landing.position,
        visualCues: isHoldToCharge
          ? []
          : [
              {
                color: MOVEMENT_MECHANIC_CATALOG.leap.color,
                durationSeconds: leapState.durationSeconds,
                kind: "airborne-shadow",
                label: "Leap",
                layer: "travel",
                origin: from,
                radius: 0.65,
                remainingSeconds: leapState.durationSeconds,
                target: landing.position,
              },
            ],
      };
    }

    case "grapple": {
      if (!req.targetPosition) {
        return makeRejectedResult(req, "missing-target");
      }
      const stopGap = Math.max(0.3, params.stopGap ?? 0.9);
      const step = computeGrappleStep(
        from,
        req.targetPosition,
        "grapple",
        stopGap,
      );
      const casterCtx: MovementValidationContext = {
        ...ctx,
        ignoreActorIds: [
          ...(ctx.ignoreActorIds ?? []),
          ...(req.targetId ? [req.targetId] : []),
        ],
      };
      const landing = resolveMovementRay(from, step.nextCaster, casterCtx);
      const dist = Math.hypot(
        landing.position.x - from.x,
        landing.position.y - from.y,
      );
      const { crossings, events } = buildFieldCrossingsAndEvents(
        from,
        landing.position,
        req.spatialEntities,
      );
      return {
        blocked: landing.blocked,
        blockedReason: landing.blockedReason,
        clamped: landing.clamped,
        distanceMoved: dist,
        domainEvents: [
          {
            kind: "movement-executed",
            origin: landing.position,
            tags: ["movement:grapple"],
            targetId: req.targetId,
          },
          ...events,
        ],
        executed: true,
        fieldCrossings: crossings,
        from,
        mechanic: "grapple",
        phaseBypassed: landing.phaseBypassed,
        surface: landing.surface,
        targetFrom: { ...req.targetPosition },
        targetId: req.targetId,
        targetTo: { ...req.targetPosition },
        to: landing.position,
        visualCues: [
          {
            color: MOVEMENT_MECHANIC_CATALOG.grapple.color,
            durationSeconds: 0.3,
            kind: "beam",
            label: "Grapple",
            layer: "travel",
            origin: from,
            remainingSeconds: 0.3,
            target: req.targetPosition,
          },
        ],
      };
    }

    case "reverse-grapple": {
      if (!req.targetPosition) {
        return makeRejectedResult(req, "missing-target");
      }
      const stopGap = Math.max(0.3, params.stopGap ?? 0.9);
      const step = computeGrappleStep(
        from,
        req.targetPosition,
        "reverse-grapple",
        stopGap,
      );
      const targetCtx: MovementValidationContext = {
        ...ctx,
        ignoreActorIds: [
          req.actorId,
          ...(req.targetId ? [req.targetId] : []),
          ...(req.validation.ignoreActorIds ?? []),
        ],
        phaseActive: false,
      };
      const targetLanding = resolveMovementRay(
        req.targetPosition,
        step.nextTarget,
        targetCtx,
      );
      return {
        blocked: targetLanding.blocked,
        blockedReason: targetLanding.blockedReason,
        clamped: targetLanding.clamped,
        distanceMoved: 0,
        domainEvents: [
          {
            kind: "movement-executed",
            origin: targetLanding.position,
            tags: ["movement:reverse-grapple"],
            targetId: req.targetId,
          },
        ],
        executed: true,
        fieldCrossings: [],
        from,
        mechanic: "reverse-grapple",
        phaseBypassed: false,
        surface: ctx.collision.getSurface(from),
        targetFrom: { ...req.targetPosition },
        targetId: req.targetId,
        targetTo: targetLanding.position,
        to: from,
        visualCues: [
          {
            color: MOVEMENT_MECHANIC_CATALOG["reverse-grapple"].color,
            durationSeconds: 0.3,
            kind: "beam",
            label: "Reverse Grapple",
            layer: "travel",
            origin: from,
            remainingSeconds: 0.3,
            target: req.targetPosition,
          },
        ],
      };
    }

    case "position-swap": {
      if (!req.targetPosition) {
        return makeRejectedResult(req, "missing-target");
      }
      const swap = computePositionSwap(from, req.targetPosition);
      const sharedIgnore = [
        req.actorId,
        ...(req.targetId ? [req.targetId] : []),
        ...(req.validation.ignoreActorIds ?? []),
      ];
      const casterCheck = checkLandingValidity(
        swap.nextA,
        { ...ctx, ignoreActorIds: sharedIgnore },
        true,
      );
      const targetCheck = checkLandingValidity(
        swap.nextB,
        { ...ctx, ignoreActorIds: sharedIgnore, phaseActive: false },
        false,
      );
      const casterRay = resolveMovementRay(from, swap.nextA, {
        ...ctx,
        ignoreActorIds: sharedIgnore,
      });
      const targetRay = resolveMovementRay(req.targetPosition, swap.nextB, {
        ...ctx,
        ignoreActorIds: sharedIgnore,
        phaseActive: false,
      });
      if (
        !casterCheck.valid ||
        !targetCheck.valid ||
        casterRay.blocked ||
        targetRay.blocked
      ) {
        return makeRejectedResult(req, "invalid-swap-destination");
      }
      const dist = Math.hypot(swap.nextA.x - from.x, swap.nextA.y - from.y);
      return {
        blocked: false,
        clamped: false,
        distanceMoved: dist,
        domainEvents: [
          {
            kind: "movement-executed",
            origin: swap.nextA,
            tags: ["movement:position-swap"],
            targetId: req.targetId,
          },
        ],
        executed: true,
        fieldCrossings: [],
        from,
        mechanic: "position-swap",
        phaseBypassed:
          phaseActive &&
          !checkLandingValidity(
            swap.nextA,
            { ...ctx, ignoreActorIds: sharedIgnore, phaseActive: false },
            false,
          ).valid,
        surface: ctx.collision.getSurface(swap.nextA),
        targetFrom: { ...req.targetPosition },
        targetId: req.targetId,
        targetTo: swap.nextB,
        to: swap.nextA,
        visualCues: [
          {
            color: MOVEMENT_MECHANIC_CATALOG["position-swap"].color,
            durationSeconds: 0.3,
            kind: "beam",
            label: "Swap",
            layer: "travel",
            origin: from,
            remainingSeconds: 0.3,
            target: swap.nextA,
          },
        ],
      };
    }

    case "rewind": {
      if (!req.rewindBuffer) {
        return makeRejectedResult(req, "no-rewind-history");
      }
      const safeRewind = computeSafeRewindResult(
        req.rewindBuffer,
        req.actorHealth,
        {
          currentRunStatus: req.currentRunStatus,
          hpRestoreRatio: params.hpRestoreRatio ?? 0.5,
          maxHpRestore: params.maxHpRestore,
        },
      );
      if (!safeRewind) {
        return makeRejectedResult(
          req,
          req.actorHealth <= 0 ? "actor-incapacitated" : "no-rewind-history",
        );
      }
      const landing = resolveWallPhaseTeleport(from, safeRewind.position, ctx);
      const dist = Math.hypot(
        landing.position.x - from.x,
        landing.position.y - from.y,
      );
      const nextBuffer = resetRewindBufferAfterUse(
        req.rewindBuffer,
        landing.position,
        safeRewind.restoredHealth,
      );
      const events: MovementEventDraft[] = [
        {
          kind: "movement-executed",
          origin: landing.position,
          tags: ["movement:rewind", "permitted-state-only"],
        },
      ];
      if (safeRewind.healthRestored > 0) {
        events.push({
          amount: safeRewind.healthRestored,
          kind: "actor-healed",
          origin: landing.position,
          tags: ["movement:rewind"],
        });
      }
      return {
        blocked: landing.blocked,
        blockedReason: landing.blockedReason,
        clamped: landing.clamped,
        distanceMoved: dist,
        domainEvents: events,
        executed: true,
        fieldCrossings: [],
        from,
        mechanic: "rewind",
        phaseBypassed: landing.phaseBypassed,
        rewindBuffer: nextBuffer,
        rewindRestore: {
          healthRestored: safeRewind.healthRestored,
          permittedStateOnly: true,
          restoredHealth: safeRewind.restoredHealth,
          rewoundToTimeSeconds: safeRewind.rewoundToTimeSeconds,
        },
        surface: landing.surface,
        to: landing.position,
        visualCues: [
          {
            color: MOVEMENT_MECHANIC_CATALOG.rewind.color,
            durationSeconds: 0.35,
            kind: "field-ring",
            label: "Rewind",
            layer: "cast",
            origin: landing.position,
            radius: 0.85,
            remainingSeconds: 0.35,
          },
        ],
      };
    }

    case "shadow-step": {
      if (!req.targetPosition) {
        return makeRejectedResult(req, "missing-target");
      }
      const candidates = computeShadowStepCandidates(
        req.targetPosition,
        req.targetFacing ?? 1,
        params.behindOffset ?? 1.0,
      );
      const stepCtx: MovementValidationContext = {
        ...ctx,
        ignoreActorIds: [
          ...(ctx.ignoreActorIds ?? []),
          ...(req.targetId ? [req.targetId] : []),
        ],
      };
      let chosen = candidates[0] ?? req.targetPosition;
      let chosenLanding: ReturnType<typeof resolveWallPhaseTeleport> | null =
        null;
      for (const candidate of candidates) {
        if (!checkLandingValidity(candidate, stepCtx, true).valid) continue;
        const candidateLanding = resolveWallPhaseTeleport(
          from,
          candidate,
          stepCtx,
        );
        if (!candidateLanding.blocked) {
          chosen = candidate;
          chosenLanding = candidateLanding;
          break;
        }
      }
      const landing =
        chosenLanding ?? resolveWallPhaseTeleport(from, chosen, stepCtx);

      const dist = Math.hypot(
        landing.position.x - from.x,
        landing.position.y - from.y,
      );
      return {
        blocked: landing.blocked,
        blockedReason: landing.blockedReason,
        clamped: landing.clamped,
        distanceMoved: dist,
        domainEvents: [
          {
            kind: "movement-executed",
            origin: landing.position,
            tags: ["movement:shadow-step"],
            targetId: req.targetId,
          },
        ],
        executed: true,
        fieldCrossings: [],
        from,
        mechanic: "shadow-step",
        phaseBypassed: landing.phaseBypassed,
        surface: landing.surface,
        targetId: req.targetId,
        to: landing.position,
        visualCues: [
          params.visualTheme === "briar"
            ? {
                color: "#15803d",
                durationSeconds: 0.45,
                kind: "trail-segment",
                label: "Briar Ambush",
                layer: "trail",
                origin: from,
                remainingSeconds: 0.45,
                target: landing.position,
              }
            : {
                color: MOVEMENT_MECHANIC_CATALOG["shadow-step"].color,
                durationSeconds: 0.25,
                kind: "trail-segment",
                label: "Behind Step",
                layer: "trail",
                origin: from,
                remainingSeconds: 0.25,
                target: landing.position,
              },
        ],
      };
    }

    case "dash-trail": {
      const to = req.resolvedToPosition ?? from;
      const seg = createMovementTrailSegment(id, from, to, {
        damagePerTick: params.damagePerTick,
        durationSeconds: params.durationSeconds,
        element: params.element,
        radius: params.radius,
        statusId: params.statusId,
      });
      const dist = Math.hypot(to.x - from.x, to.y - from.y);
      return {
        blocked: false,
        clamped: false,
        distanceMoved: dist,
        domainEvents: [
          {
            kind: "movement-executed",
            origin: to,
            tags: ["movement:dash-trail", `element:${seg.element ?? "fire"}`],
          },
        ],
        executed: true,
        fieldCrossings: [],
        from,
        mechanic: "dash-trail",
        phaseBypassed: false,
        surface: ctx.collision.getSurface(to),
        to: { ...to },
        trailSegment: seg,
        visualCues: [
          {
            color:
              params.color ?? MOVEMENT_MECHANIC_CATALOG["dash-trail"].color,
            durationSeconds: Math.min(1.0, seg.durationSeconds),
            kind: "trail-segment",
            label: "Dash Trail",
            layer: "trail",
            origin: from,
            radius: seg.radius,
            remainingSeconds: Math.min(1.0, seg.durationSeconds),
            target: { ...to },
          },
        ],
      };
    }

    case "dash-clone": {
      const clone = createMovementDashClone(id, from, req.facing ?? 1, {
        durationSeconds: params.cloneDurationSeconds ?? params.durationSeconds,
        explodeDamageRatio: params.explodeDamageRatio,
        explodeRadius: params.explodeRadius,
      });
      return {
        blocked: false,
        clamped: false,
        dashClone: clone,
        distanceMoved: 0,
        domainEvents: [
          {
            kind: "movement-executed",
            origin: from,
            tags: ["movement:dash-clone"],
          },
        ],
        executed: true,
        fieldCrossings: [],
        from,
        mechanic: "dash-clone",
        phaseBypassed: false,
        surface: ctx.collision.getSurface(from),
        to: from,
        visualCues: [
          {
            color: MOVEMENT_MECHANIC_CATALOG["dash-clone"].color,
            durationSeconds: Math.min(1.0, clone.durationSeconds),
            kind: "field-ring",
            label: "Dash Clone",
            layer: "cast",
            origin: from,
            radius: clone.explodeRadius,
            remainingSeconds: Math.min(1.0, clone.durationSeconds),
          },
        ],
      };
    }

    case "perfect-dodge": {
      const reward = evaluatePerfectDodge(
        req.secondsUntilAttackLands ?? Number.POSITIVE_INFINITY,
        Boolean(req.alreadyPerfectDodgedThisDash),
        {
          bonusDamageMultiplier: params.bonusDamageMultiplier,
          cooldownRefundSeconds: params.cooldownRefundSeconds,
          invulnerabilityExtensionSeconds:
            params.invulnerabilityExtensionSeconds,
          manaRefund: params.manaRefund,
          windowSeconds: params.windowSeconds,
        },
      );
      const events: MovementEventDraft[] = [];
      if (reward.triggered) {
        events.push({
          kind: "trigger-fired",
          origin: from,
          tags: ["movement:perfect-dodge", "on-perfect-dodge"],
        });
        if (reward.manaRefund > 0) {
          events.push({
            amount: reward.manaRefund,
            kind: "resource-changed",
            origin: from,
            tags: ["movement:perfect-dodge", "mana-refund"],
          });
        }
      }
      return {
        blocked: false,
        clamped: false,
        distanceMoved: 0,
        domainEvents: events,
        executed: reward.triggered,
        fieldCrossings: [],
        from,
        mechanic: "perfect-dodge",
        perfectDodgeReward: reward,
        phaseBypassed: false,
        surface: ctx.collision.getSurface(from),
        to: from,
        visualCues: reward.triggered
          ? [
              {
                color: MOVEMENT_MECHANIC_CATALOG["perfect-dodge"].color,
                durationSeconds: 0.4,
                kind: "reaction-pop",
                label: "Perfect Dodge!",
                layer: "hit",
                origin: from,
                radius: 1.2,
                remainingSeconds: 0.4,
              },
            ]
          : [],
      };
    }

    case "momentum-storage": {
      const baseMomentum: MomentumStorageState = req.momentumState ?? {
        maxStoredPower: 40,
        storedPower: 0,
      };
      if (req.consumeMomentum) {
        const consumed = consumeStoredMomentum(baseMomentum);
        return {
          blocked: false,
          clamped: false,
          distanceMoved: 0,
          domainEvents: [
            {
              amount: consumed.bonusDamage,
              kind: "resource-changed",
              origin: from,
              tags: ["movement:momentum-storage", "consumed"],
            },
          ],
          executed: true,
          fieldCrossings: [],
          from,
          mechanic: "momentum-storage",
          momentumBonusDamage: consumed.bonusDamage,
          momentumState: consumed.state,
          phaseBypassed: false,
          surface: ctx.collision.getSurface(from),
          to: from,
          visualCues:
            consumed.bonusDamage > 0
              ? [
                  {
                    color: MOVEMENT_MECHANIC_CATALOG["momentum-storage"].color,
                    durationSeconds: 0.3,
                    kind: "reaction-pop",
                    label: `+${consumed.bonusDamage} Momentum`,
                    layer: "hit",
                    origin: from,
                    radius: 0.85,
                    remainingSeconds: 0.3,
                  },
                ]
              : [],
        };
      }
      const to = req.resolvedToPosition ?? from;
      const dist = Math.hypot(to.x - from.x, to.y - from.y);
      const nextMomentum = addStoredMomentum(
        baseMomentum,
        dist,
        params.powerPerUnit ?? 4,
      );
      return {
        blocked: false,
        clamped: false,
        distanceMoved: dist,
        domainEvents: [
          {
            amount: nextMomentum.storedPower - baseMomentum.storedPower,
            kind: "resource-changed",
            origin: to,
            tags: ["movement:momentum-storage", "accumulated"],
          },
        ],
        executed: true,
        fieldCrossings: [],
        from,
        mechanic: "momentum-storage",
        momentumState: nextMomentum,
        phaseBypassed: false,
        surface: ctx.collision.getSurface(to),
        to: { ...to },
        visualCues: [],
      };
    }

    case "transformation": {
      const baseForm: MovementFormState = req.movementForm ?? {
        phaseRemainingSeconds: 0,
        transformKind: null,
        transformRemainingSeconds: 0,
        transformSpeedMultiplier: 1,
      };
      const kind: MovementTransformKind = params.transformKind ?? "bat";
      const visualTheme =
        typeof params.visualTheme === "string" ? params.visualTheme : undefined;
      const isBeastShift = visualTheme === "beast-shift";
      const isWispWalk = visualTheme === "wisp-walk";
      const dashDist =
        typeof params.dashDistance === "number" && params.dashDistance > 0
          ? params.dashDistance
          : 0;
      const aimLen = Math.hypot(aim.x, aim.y) || 1;
      const normAim = { x: aim.x / aimLen, y: aim.y / aimLen };
      const dashLanding =
        dashDist > 0
          ? resolveWallPhaseTeleport(
              from,
              {
                x: from.x + normAim.x * dashDist,
                y: from.y + normAim.y * dashDist,
              },
              {
                ...ctx,
                phaseActive: true,
              },
            )
          : undefined;
      const dashState = dashLanding
        ? {
            delayRemainingSeconds: Math.max(0, params.dashDelaySeconds ?? 0.08),
            durationSeconds: Math.max(0.08, params.dashDurationSeconds ?? 0.24),
            elapsedSeconds: 0,
            from: { ...from },
            to: { ...dashLanding.position },
          }
        : undefined;
      const contactBurn =
        typeof params.contactBurnSeconds === "number" &&
        params.contactBurnSeconds > 0
          ? {
              cooldownSeconds: 0.45,
              damagePerSecondRatio: Math.max(
                0.04,
                params.contactBurnDamageRatio ?? 0.16,
              ),
              durationSeconds: params.contactBurnSeconds,
              hitCooldowns: {},
            }
          : undefined;
      const nextForm = activateTransformationForm(
        baseForm,
        kind,
        params.durationSeconds,
        params.speedMultiplier,
        visualTheme,
        {
          ...(contactBurn ? { contactBurn } : {}),
          ...(dashState ? { dash: dashState } : {}),
        },
      );
      let cueColor = MOVEMENT_MECHANIC_CATALOG.transformation.color;
      let cueLabel = `Form: ${kind}`;
      let cueDuration = 0.45;
      let cueRadius = 1.0;
      if (isBeastShift) {
        cueColor = "#84cc16";
        cueLabel = "Beast Shift";
        cueDuration = 0.55;
        cueRadius = 1.55;
      } else if (isWispWalk) {
        cueColor = "#38bdf8";
        cueLabel = "Wisp Walk";
        cueDuration = 0.58;
        cueRadius = 1.9;
      }
      return {
        blocked: false,
        clamped: false,
        distanceMoved: 0,
        domainEvents: [
          {
            kind: "movement-executed",
            origin: from,
            tags: [
              "movement:transformation",
              `form:${kind}`,
              ...(visualTheme ? [`visual:${visualTheme}`] : []),
            ],
          },
        ],
        executed: true,
        fieldCrossings: [],
        from,
        mechanic: "transformation",
        movementForm: nextForm,
        phaseBypassed: canPhaseThroughObstacles(nextForm),
        surface: ctx.collision.getSurface(from),
        to: from,
        visualCues: [
          {
            color: cueColor,
            durationSeconds: cueDuration,
            kind: "field-ring",
            label: cueLabel,
            layer: "cast",
            origin: from,
            radius: cueRadius,
            remainingSeconds: cueDuration,
          },
        ],
      };
    }

    case "backstep": {
      const distance = Math.max(1.0, params.distance ?? 3.6);
      const isForward = Boolean(params.forward);
      const leapAim = isForward ? aim : { x: -aim.x, y: -aim.y };
      const desired = computeBlinkDestination(from, leapAim, distance);
      const landing = resolveTeleportLanding(from, desired, {
        ...ctx,
        occupied: undefined,
      });
      const len = Math.hypot(aim.x, aim.y) || 1;
      const perpX = -aim.y / len;
      const perpY = aim.x / len;
      const bombs: GridPoint[] = [
        { ...from },
        { x: from.x + perpX * 0.85, y: from.y + perpY * 0.85 },
        { x: from.x - perpX * 0.85, y: from.y - perpY * 0.85 },
      ];
      const bombRadius = Math.max(0.5, params.bombRadius ?? 1.5);
      const fuse = Math.max(0.2, params.durationSeconds ?? 0.55);
      const leapDuration =
        typeof params.leapDurationSeconds === "number" &&
        params.leapDurationSeconds > 0
          ? params.leapDurationSeconds
          : undefined;
      const leapState =
        leapDuration !== undefined
          ? createLeapState(from, landing.position, {
              aimDir: leapAim,
              durationSeconds: leapDuration,
              peakHeight: params.peakHeight ?? 1.35,
              slamDamageRatio: 0,
              slamRadius: 0,
            })
          : undefined;
      const bombColor =
        params.color ?? MOVEMENT_MECHANIC_CATALOG.backstep.color;
      const bombLabel =
        params.label ?? (isForward ? "Pyre Bomb" : "Shock Bomb");
      return {
        blocked: landing.blocked,
        blockedReason: landing.blockedReason,
        clamped: landing.clamped,
        distanceMoved: Math.hypot(
          landing.position.x - from.x,
          landing.position.y - from.y,
        ),
        domainEvents: [
          {
            kind: "movement-executed",
            origin: landing.position,
            tags: ["movement:backstep"],
          },
        ],
        executed: true,
        fieldCrossings: [],
        from,
        ...(leapState ? { leapState } : {}),
        mechanic: "backstep",
        phaseBypassed: landing.phaseBypassed,
        spawnedEffect: {
          bombs,
          color: bombColor,
          damageRatio: params.damageRatio ?? 0.85,
          ...(params.explosionVfx ? { explosionVfx: params.explosionVfx } : {}),
          id,
          kind: "backstep-bombs",
          label: bombLabel,
          maxFuseSeconds: fuse,
          radius: bombRadius,
          remainingSeconds: fuse,
          ...(typeof params.statusId === "string"
            ? { statusId: params.statusId as "burn" | "shock" }
            : {}),
          ...(typeof params.visualSlot === "string"
            ? { visualSlot: params.visualSlot }
            : {}),
        },
        surface: landing.surface,
        to: landing.position,
        visualCues: [
          {
            color: bombColor,
            durationSeconds: 0.3,
            kind: "trail-segment",
            label: isForward ? "Flashpoint Leap" : "Retreat Leap",
            layer: "trail",
            origin: from,
            radius: 0.35,
            remainingSeconds: 0.3,
            target: landing.position,
          },
        ],
      };
    }

    case "bull-rush": {
      const distance = Math.max(1.5, params.distance ?? 8.0);
      const desired = computeBlinkDestination(from, aim, distance);
      const landing = resolveMovementRay(from, desired, {
        ...ctx,
        occupied: undefined,
      });
      const aimLen = Math.hypot(aim.x, aim.y);
      const aimDir: GridPoint =
        aimLen > 0.001
          ? { x: aim.x / aimLen, y: aim.y / aimLen }
          : { x: 1, y: 0 };
      const duration = Math.max(0.15, params.durationSeconds ?? 0.95);
      const baseSpeed = Math.max(4, params.baseSpeed ?? 8.5);
      const maxSpeed = Math.max(baseSpeed, params.maxSpeed ?? 21);
      const accelPerSecond = Math.max(2, params.accelPerSecond ?? 12);
      const maxHoldDurationSeconds =
        typeof params.maxHoldDurationSeconds === "number" &&
        params.maxHoldDurationSeconds > 0
          ? Math.max(duration, params.maxHoldDurationSeconds)
          : undefined;
      const minHoldDurationSeconds = Math.max(
        0.15,
        maxHoldDurationSeconds !== undefined
          ? Math.min(
              maxHoldDurationSeconds,
              params.minHoldDurationSeconds ?? 0.38,
            )
          : (params.minHoldDurationSeconds ?? 0.38),
      );
      const shockwaveRadius = Math.max(0.8, params.shockwaveRadius ?? 2.5);
      const carryEnemies = params.carryEnemies !== 0;
      const visualTheme = params.visualTheme;
      const rushColor =
        params.color ??
        (visualTheme === "flame"
          ? "#f97316"
          : MOVEMENT_MECHANIC_CATALOG["bull-rush"].color);
      const rushStatusId =
        typeof params.statusId === "string"
          ? (params.statusId as MeleeStatusEffectId | "shock")
          : undefined;
      return {
        blocked: landing.blocked,
        blockedReason: landing.blockedReason,
        clamped: landing.clamped,
        distanceMoved: Math.hypot(
          landing.position.x - from.x,
          landing.position.y - from.y,
        ),
        domainEvents: [
          {
            kind: "movement-executed",
            origin: from,
            tags: carryEnemies
              ? ["movement:bull-rush", "drag"]
              : ["movement:bull-rush"],
          },
        ],
        executed: true,
        fieldCrossings: [],
        from,
        mechanic: "bull-rush",
        phaseBypassed: false,
        spawnedEffect: {
          accelPerSecond,
          aimDir,
          baseSpeed,
          carryEnemies,
          color: rushColor,
          currentSpeed: baseSpeed,
          damageRatio: 1.1,
          draggedEnemyIds: [],
          durationSeconds: duration,
          elapsedSeconds: 0,
          ...(params.explosionVfx ? { explosionVfx: params.explosionVfx } : {}),
          from,
          heldMode: true,
          id,
          kind: "bull-rush",
          maxHoldDurationSeconds,
          maxSpeed,
          minHoldDurationSeconds,
          pathPoints: [{ ...from }],
          position: from,
          radius: 1.05,
          releaseRequested: false,
          shockwaveRadius,
          speedRatio: 0,
          ...(rushStatusId ? { statusId: rushStatusId } : {}),
          to: landing.position,
          ...(visualTheme ? { visualTheme } : {}),
        },
        surface: landing.surface,
        to: landing.position,
        visualCues: [
          {
            color: rushColor,
            durationSeconds: 0.28,
            kind: "field-ring",
            label: visualTheme === "flame" ? "Stampede!" : "Charge!",
            layer: "cast",
            origin: from,
            radius: 0.85,
            remainingSeconds: 0.28,
          },
        ],
      };
    }

    case "flicker-strike": {
      const hops = Math.max(2, Math.round(params.hops ?? 4));
      const maxHopRange = Math.max(2, params.maxHopRange ?? 5.5);
      return {
        blocked: false,
        clamped: false,
        distanceMoved: 0,
        domainEvents: [
          {
            kind: "movement-executed",
            origin: from,
            tags: ["movement:flicker-strike", "chain"],
          },
        ],
        executed: true,
        fieldCrossings: [],
        from,
        mechanic: "flicker-strike",
        phaseBypassed: false,
        spawnedEffect: {
          damageRatio: 0.85,
          hopIntervalSeconds: 0.14,
          hopsRemaining: hops,
          id,
          kind: "flicker-strike",
          lastPos: from,
          maxHopRange,
          pathPoints: [from],
          tickAccumulator: 0.14,
          visitedEnemyIds: [],
        },
        surface: ctx.collision.getSurface(from),
        to: from,
        visualCues: [],
      };
    }

    case "cyclone": {
      const distance = Math.max(1.0, params.distance ?? 4.2);
      const desired = computeBlinkDestination(from, aim, distance);
      const landing = resolveMovementRay(from, desired, {
        ...ctx,
        occupied: undefined,
      });
      const duration = Math.max(0.3, params.durationSeconds ?? 1.0);
      const radius = Math.max(0.8, params.radius ?? 1.85);
      const heldMode = Number(params.holdToChannel ?? 0) > 0;
      const aimLen = Math.hypot(aim.x, aim.y) || 1;
      const initialDir = { x: aim.x / aimLen, y: aim.y / aimLen };
      const maxHoldDurationSeconds = heldMode
        ? Math.max(0.5, params.maxHoldDurationSeconds ?? duration)
        : undefined;
      const minHoldDurationSeconds = heldMode
        ? Math.max(0.12, params.minHoldDurationSeconds ?? 0.25)
        : undefined;
      const speed = heldMode ? Math.max(3, params.speed ?? 8.5) : undefined;
      const damageRatio =
        typeof params.damageRatio === "number" && params.damageRatio > 0
          ? params.damageRatio
          : 0.45;
      const tickIntervalSeconds =
        typeof params.tickIntervalSeconds === "number" &&
        params.tickIntervalSeconds > 0
          ? params.tickIntervalSeconds
          : 0.18;
      const pullRadius =
        typeof params.pullRadius === "number" && params.pullRadius > 0
          ? params.pullRadius
          : undefined;
      const pullStrength =
        typeof params.pullStrength === "number" && params.pullStrength > 0
          ? params.pullStrength
          : undefined;
      const visualTheme =
        typeof params.visualTheme === "string" ? params.visualTheme : undefined;
      const statusEffect =
        visualTheme === "solar-wheel"
          ? { durationSeconds: 2.4, kind: "burn" as const, magnitude: 0.18 }
          : undefined;
      const echoIntervalSeconds =
        heldMode && visualTheme === "solar-wheel" ? 0.65 : undefined;
      return {
        blocked: landing.blocked,
        blockedReason: landing.blockedReason,
        clamped: landing.clamped,
        distanceMoved: Math.hypot(
          landing.position.x - from.x,
          landing.position.y - from.y,
        ),
        domainEvents: [
          {
            kind: "movement-executed",
            origin: from,
            tags: ["movement:cyclone", "spin"],
          },
        ],
        executed: true,
        fieldCrossings: [],
        from,
        mechanic: "cyclone",
        phaseBypassed: false,
        spawnedEffect: {
          angle: 0,
          damageRatio,
          ...(heldMode ? { dir: initialDir, heldMode: true } : {}),
          durationSeconds: maxHoldDurationSeconds ?? duration,
          ...(echoIntervalSeconds !== undefined
            ? { echoAccumulator: 0, echoIntervalSeconds }
            : {}),
          elapsedSeconds: 0,
          from,
          id,
          kind: "cyclone",
          ...(maxHoldDurationSeconds !== undefined
            ? { maxHoldDurationSeconds }
            : {}),
          ...(minHoldDurationSeconds !== undefined
            ? { minHoldDurationSeconds }
            : {}),
          position: from,
          ...(pullRadius !== undefined ? { pullRadius } : {}),
          ...(pullStrength !== undefined ? { pullStrength } : {}),
          radius,
          ...(heldMode ? { releaseRequested: false } : {}),
          ...(speed !== undefined ? { speed } : {}),
          ...(statusEffect ? { statusEffect } : {}),
          tickAccumulator: tickIntervalSeconds,
          ...(tickIntervalSeconds !== 0.18 ? { tickIntervalSeconds } : {}),
          to: landing.position,
          ...(heldMode ? { trailPoints: [{ ...from }] } : {}),
          ...(visualTheme ? { visualTheme } : {}),
        },
        surface: landing.surface,
        to: landing.position,
        visualCues: [],
      };
    }

    case "ramming-roll": {
      const len = Math.hypot(aim.x, aim.y) || 1;
      const dir = { x: aim.x / len, y: aim.y / len };
      const speed = Math.max(3, params.speed ?? 7.5);
      const duration = Math.max(0.25, params.durationSeconds ?? 0.9);
      const knockbackDist = Math.max(0.5, params.knockbackDist ?? 2.4);
      const maxRadius = Math.max(0.8, params.maxRadius ?? 1.5);
      const heldMode = Number(params.holdToCharge ?? 0) > 0;
      const visualTheme =
        typeof params.visualTheme === "string" ? params.visualTheme : undefined;
      return {
        blocked: false,
        clamped: false,
        distanceMoved: 0,
        domainEvents: [
          {
            kind: "movement-executed",
            origin: from,
            tags: ["movement:ramming-roll"],
          },
        ],
        executed: true,
        fieldCrossings: [],
        from,
        mechanic: "ramming-roll",
        phaseBypassed: false,
        spawnedEffect: {
          baseRadius: Math.max(0.45, params.baseRadius ?? 0.65),
          damageRatio: Math.max(0.2, params.baseDamageRatio ?? 1.2),
          dir,
          durationSeconds: duration,
          elapsedSeconds: 0,
          id,
          kind: "ramming-roll",
          knockbackDist,
          maxRadius,
          position: from,
          speed,
          ...(heldMode
            ? {
                aimDir: dir,
                baseBlastRadius: Math.max(1.6, params.blastRadius ?? 2.8),
                baseDamageRatio: Math.max(0.2, params.baseDamageRatio ?? 0.8),
                baseDurationSeconds: duration,
                baseKnockbackDist: Math.max(1.2, knockbackDist),
                baseSpeed: Math.max(3, params.baseSpeed ?? speed),
                chargeRatio: 0,
                heldMode: true,
                maxBlastRadius: Math.max(
                  2.4,
                  params.maxBlastRadius ?? (params.blastRadius ?? 2.8) * 1.6,
                ),
                maxChargeSeconds: Math.max(
                  0.35,
                  params.maxChargeSeconds ?? 1.35,
                ),
                maxDamageRatio: Math.max(0.6, params.maxDamageRatio ?? 1.65),
                maxDurationSeconds: Math.max(
                  duration,
                  params.maxDurationSeconds ?? duration * 2.1,
                ),
                maxKnockbackDist: Math.max(
                  2.4,
                  params.maxKnockbackDist ?? knockbackDist * 2.1,
                ),
                maxSpeed: Math.max(speed, params.maxSpeed ?? speed * 1.75),
                phase: "charging" as const,
                releaseRequested: false,
                rollElapsedSeconds: 0,
                visitedEnemyIds: [],
              }
            : {}),
          ...(visualTheme ? { visualTheme } : {}),
        },
        surface: ctx.collision.getSurface(from),
        to: from,
        visualCues: [],
      };
    }

    case "delayed-warp": {
      const distance = Math.max(1.0, params.distance ?? 4.6);
      const visualTheme =
        params.visualTheme === "magma-pull" ? "magma-pull" : undefined;
      const desired = computeBlinkDestination(from, aim, distance);
      const landing =
        visualTheme === "magma-pull"
          ? resolveMovementRay(from, desired, { ...ctx, occupied: undefined })
          : resolveWallPhaseTeleport(from, desired, {
              ...ctx,
              occupied: undefined,
            });
      const isMagmaPull = visualTheme === "magma-pull";
      const spitDurationSeconds = isMagmaPull
        ? Math.max(0.1, Number(params.spitDurationSeconds ?? 0.32))
        : undefined;
      const pullDurationSeconds = isMagmaPull
        ? Math.max(0.08, Number(params.pullDurationSeconds ?? 0.16))
        : undefined;
      const duration = isMagmaPull
        ? (spitDurationSeconds ?? 0.32) + (pullDurationSeconds ?? 0.16)
        : Math.max(0.15, params.durationSeconds ?? 0.55);
      const radius = Math.max(0.6, params.radius ?? 1.9);
      const knockbackDist =
        params.knockbackDist !== undefined
          ? Math.max(0, Number(params.knockbackDist))
          : undefined;
      const damageRatio =
        params.damageRatio !== undefined
          ? Math.max(0, Number(params.damageRatio))
          : 1.0;
      const color = typeof params.color === "string" ? params.color : undefined;
      const statusId =
        typeof params.statusId === "string"
          ? (params.statusId as MeleeStatusEffectId | "shock")
          : undefined;
      const visualSlot =
        typeof params.visualSlot === "string" ? params.visualSlot : undefined;
      return {
        blocked: landing.blocked,
        blockedReason: landing.blockedReason,
        clamped: landing.clamped,
        distanceMoved: 0,
        domainEvents: [
          {
            kind: "movement-executed",
            origin: landing.position,
            tags: ["movement:delayed-warp", "queued"],
          },
        ],
        executed: true,
        fieldCrossings: [],
        from,
        mechanic: "delayed-warp",
        phaseBypassed: landing.phaseBypassed,
        spawnedEffect: {
          arrivalPos: landing.position,
          ...(isMagmaPull ? { ballPosition: from, hitEnemyIds: [] } : {}),
          ...(color ? { color } : {}),
          damageRatio,
          durationSeconds: duration,
          elapsedSeconds: 0,
          id,
          kind: "delayed-warp",
          ...(knockbackDist !== undefined ? { knockbackDist } : {}),
          originPos: from,
          ...(pullDurationSeconds !== undefined ? { pullDurationSeconds } : {}),
          radius,
          ...(spitDurationSeconds !== undefined ? { spitDurationSeconds } : {}),
          ...(statusId ? { statusId } : {}),
          ...(visualSlot ? { visualSlot } : {}),
          ...(visualTheme ? { visualTheme } : {}),
        },
        surface: ctx.collision.getSurface(landing.position),
        to: from,
        visualCues: [
          {
            color: color ?? MOVEMENT_MECHANIC_CATALOG["delayed-warp"].color,
            durationSeconds: 0.35,
            kind: "field-ring",
            label: isMagmaPull ? "Magma Ball" : "Warp Mark",
            layer: "cast",
            origin: landing.position,
            radius: radius * 0.65,
            remainingSeconds: 0.35,
          },
        ],
      };
    }

    case "dash-slash":
    case "reset-dash": {
      const distance = Math.max(
        1.0,
        params.distance ?? (req.mechanic === "reset-dash" ? 4.0 : 3.8),
      );
      const desired = computeBlinkDestination(from, aim, distance);
      const landing = resolveTeleportLanding(from, desired, {
        ...ctx,
        occupied: undefined,
      });
      const { crossings, events } = buildFieldCrossingsAndEvents(
        from,
        landing.position,
        req.spatialEntities,
      );
      return {
        blocked: landing.blocked,
        blockedReason: landing.blockedReason,
        clamped: landing.clamped,
        distanceMoved: Math.hypot(
          landing.position.x - from.x,
          landing.position.y - from.y,
        ),
        domainEvents: [
          {
            kind: "movement-executed",
            origin: landing.position,
            tags: [`movement:${req.mechanic}`, "slash"],
          },
          ...events,
        ],
        executed: true,
        fieldCrossings: crossings,
        from,
        mechanic: req.mechanic,
        phaseBypassed: landing.phaseBypassed,
        surface: landing.surface,
        to: landing.position,
        visualCues: [
          {
            color:
              params.visualTheme === "comet-dash"
                ? "#f97316"
                : (params.color ??
                  MOVEMENT_MECHANIC_CATALOG[req.mechanic].color),
            durationSeconds: params.visualTheme === "comet-dash" ? 0.48 : 0.32,
            kind: "trail-segment",
            label:
              params.visualTheme === "comet-dash"
                ? "Comet Dash"
                : MOVEMENT_MECHANIC_CATALOG[req.mechanic].label,
            layer: "trail",
            origin: from,
            radius: params.radius ?? 0.5,
            remainingSeconds: params.visualTheme === "comet-dash" ? 0.48 : 0.32,
            target: landing.position,
          },
        ],
      };
    }

    case "attack-hop": {
      const distance = Math.max(0.8, params.distance ?? 2.2);
      const backAim = { x: -aim.x, y: -aim.y };
      const desired = computeBlinkDestination(from, backAim, distance);
      const landing = resolveTeleportLanding(from, desired, {
        ...ctx,
        occupied: undefined,
      });
      return {
        blocked: landing.blocked,
        blockedReason: landing.blockedReason,
        clamped: landing.clamped,
        distanceMoved: Math.hypot(
          landing.position.x - from.x,
          landing.position.y - from.y,
        ),
        domainEvents: [
          {
            kind: "movement-executed",
            origin: landing.position,
            tags: ["movement:attack-hop"],
          },
        ],
        executed: true,
        fieldCrossings: [],
        from,
        mechanic: "attack-hop",
        phaseBypassed: landing.phaseBypassed,
        surface: landing.surface,
        to: landing.position,
        visualCues: [
          {
            color: MOVEMENT_MECHANIC_CATALOG["attack-hop"].color,
            durationSeconds: 0.25,
            kind: "trail-segment",
            label: "Hop",
            layer: "trail",
            origin: from,
            radius: 0.28,
            remainingSeconds: 0.25,
            target: landing.position,
          },
        ],
      };
    }

    case "blast-launch": {
      const distance = Math.max(1.0, params.distance ?? 3.4);
      const backAim = { x: -aim.x, y: -aim.y };
      const desired = computeBlinkDestination(from, backAim, distance);
      const landing = resolveTeleportLanding(from, desired, {
        ...ctx,
        occupied: undefined,
      });
      const radius = Math.max(1.0, params.radius ?? 2.5);
      return {
        blocked: landing.blocked,
        blockedReason: landing.blockedReason,
        clamped: landing.clamped,
        distanceMoved: Math.hypot(
          landing.position.x - from.x,
          landing.position.y - from.y,
        ),
        domainEvents: [
          {
            kind: "movement-executed",
            origin: landing.position,
            tags: ["movement:blast-launch", "recoil"],
          },
        ],
        executed: true,
        fieldCrossings: [],
        from,
        mechanic: "blast-launch",
        phaseBypassed: landing.phaseBypassed,
        surface: landing.surface,
        to: landing.position,
        visualCues: [
          {
            color: MOVEMENT_MECHANIC_CATALOG["blast-launch"].color,
            durationSeconds: 0.42,
            kind: "ground-bounce-ring",
            label: "BLAST!",
            layer: "hit",
            origin: from,
            radius,
            remainingSeconds: 0.42,
          },
          {
            color: MOVEMENT_MECHANIC_CATALOG["blast-launch"].color,
            durationSeconds: 0.28,
            kind: "trail-segment",
            label: "Launch",
            layer: "trail",
            origin: from,
            radius: 0.35,
            remainingSeconds: 0.28,
            target: landing.position,
          },
        ],
      };
    }
  }
}

/**
 * Emits movement event drafts into a coordinator `DomainEventBuffer`.
 * @param buffer - Active tick event buffer
 * @param actorId - Acting entity ID
 * @param castId - Cast/dash lineage identifier
 * @param drafts - Pure event drafts emitted by `executeMovementMechanic` or `stepDashLifecycle`
 */
export function emitMovementEventsToBuffer(
  buffer: DomainEventBuffer,
  actorId: string,
  castId: string,
  drafts: readonly MovementEventDraft[],
): void {
  for (const draft of drafts) {
    emitDomainEvent(buffer, {
      actorId,
      amount: draft.amount,
      castId,
      depth: 0,
      kind: draft.kind,
      origin: { ...draft.origin },
      originEntityKind: "player",
      rejectedReason: draft.rejectedReason,
      tags: [...draft.tags],
      targetId: draft.targetId,
      team: "player",
    });
  }
}

function createSampleRecipe(
  kind: MovementMechanicKind,
  opts: {
    cooldownSeconds: number;
    distance?: number;
    manaCost: number;
    params: Record<string, boolean | number | string>;
    timing: PowerRecipe["nodes"][number]["timing"];
    useDodgeSlot?: boolean;
  },
): PowerRecipe {
  const meta = MOVEMENT_MECHANIC_CATALOG[kind];
  return {
    activation: {
      mode: opts.useDodgeSlot ? "triggered" : "active-press",
      slotHint: opts.useDodgeSlot ? "dodge" : 0,
    },
    costs: {
      cooldownSeconds: opts.cooldownSeconds,
      manaCost: opts.manaCost,
      maxCharges: 1,
    },
    delivery: "movement",
    description: meta.hint,
    geometry: {
      count: 1,
      pattern: "point",
      radius: 0.8,
      range: opts.distance ?? 4,
    },
    id: `movement-sample-${kind}`,
    name: `Sample ${meta.label}`,
    nodes: [
      {
        category: "movement",
        featureId: `movement:${kind}`,
        nodeId: `node-move-${kind}`,
        params: opts.params,
        timing: opts.timing,
      },
    ],
    presentation: {
      accentColor: meta.color,
      stageCues: ["cast", "travel", "dissipation"],
    },
    schemaVersion: POWER_RECIPE_SCHEMA_VERSION,
    source: "movement",
    tags: ["movement", kind],
    targeting: {
      maxRange: opts.distance ?? 4,
      mode:
        kind === "grapple" ||
        kind === "reverse-grapple" ||
        kind === "position-swap" ||
        kind === "shadow-step"
          ? "nearest-enemy"
          : "aim-direction",
    },
  };
}

/** Valid JSON-safe `schemaVersion: 1` sample recipes for all 13 movement mechanics. */
export const MOVEMENT_SAMPLE_RECIPES: Record<
  MovementMechanicKind,
  PowerRecipe
> = {
  "attack-hop": createSampleRecipe("attack-hop", {
    cooldownSeconds: 1.4,
    distance: 2.2,
    manaCost: 8,
    params: { distance: 2.2 },
    timing: "on-cast",
  }),
  backstep: createSampleRecipe("backstep", {
    cooldownSeconds: 3.0,
    distance: 3.6,
    manaCost: 14,
    params: { bombRadius: 1.5, distance: 3.6, durationSeconds: 0.55 },
    timing: "on-cast",
  }),
  "blast-launch": createSampleRecipe("blast-launch", {
    cooldownSeconds: 3.2,
    distance: 3.4,
    manaCost: 16,
    params: { distance: 3.4, radius: 2.5 },
    timing: "on-cast",
  }),
  blink: createSampleRecipe("blink", {
    cooldownSeconds: 2.2,
    distance: 3.8,
    manaCost: 14,
    params: { distance: 3.8 },
    timing: "on-cast",
  }),
  "bull-rush": createSampleRecipe("bull-rush", {
    cooldownSeconds: 3.8,
    distance: 5.0,
    manaCost: 18,
    params: { distance: 5.0, durationSeconds: 0.45, shockwaveRadius: 2.3 },
    timing: "on-cast",
  }),
  burrow: createSampleRecipe("burrow", {
    cooldownSeconds: 3.0,
    distance: 4.2,
    manaCost: 18,
    params: {
      distance: 4.2,
      durationSeconds: 0.55,
      eruptDamageRatio: 1.15,
      eruptKnockbackDist: 2.0,
      eruptRadius: 2.4,
      passDamageRatio: 0.55,
      passRadius: 1.05,
    },
    timing: "on-cast",
  }),
  cyclone: createSampleRecipe("cyclone", {
    cooldownSeconds: 3.2,
    distance: 4.2,
    manaCost: 18,
    params: { distance: 4.2, durationSeconds: 1.0, radius: 1.85 },
    timing: "on-cast",
  }),
  "dash-clone": createSampleRecipe("dash-clone", {
    cooldownSeconds: 1.5,
    manaCost: 10,
    params: {
      durationSeconds: 2.5,
      explodeDamageRatio: 0.75,
      explodeRadius: 1.8,
    },
    timing: "on-dash-start",
    useDodgeSlot: true,
  }),
  "dash-slash": createSampleRecipe("dash-slash", {
    cooldownSeconds: 2.2,
    distance: 3.8,
    manaCost: 14,
    params: { distance: 3.8, radius: 0.95 },
    timing: "on-cast",
  }),
  "dash-trail": createSampleRecipe("dash-trail", {
    cooldownSeconds: 1.2,
    manaCost: 10,
    params: {
      damagePerTick: 8,
      durationSeconds: 2.2,
      element: "fire",
      radius: 0.65,
    },
    timing: "on-dash-end",
    useDodgeSlot: true,
  }),
  "delayed-warp": createSampleRecipe("delayed-warp", {
    cooldownSeconds: 3.0,
    distance: 4.6,
    manaCost: 16,
    params: { distance: 4.6, durationSeconds: 0.55, radius: 1.9 },
    timing: "on-cast",
  }),
  "flicker-strike": createSampleRecipe("flicker-strike", {
    cooldownSeconds: 3.5,
    distance: 5.5,
    manaCost: 20,
    params: { hops: 4, maxHopRange: 5.5 },
    timing: "on-cast",
  }),
  grapple: createSampleRecipe("grapple", {
    cooldownSeconds: 3.0,
    distance: 7.0,
    manaCost: 16,
    params: { stopGap: 0.9 },
    timing: "on-cast",
  }),
  leap: createSampleRecipe("leap", {
    cooldownSeconds: 2.8,
    distance: 4.0,
    manaCost: 15,
    params: {
      distance: 4.0,
      durationSeconds: 0.45,
      peakHeight: 2.0,
      slamDamageRatio: 0.8,
      slamRadius: 2.2,
    },
    timing: "on-cast",
  }),
  "momentum-storage": createSampleRecipe("momentum-storage", {
    cooldownSeconds: 0.5,
    manaCost: 0,
    params: { maxStoredPower: 40, powerPerUnit: 4 },
    timing: "passive",
    useDodgeSlot: true,
  }),
  "perfect-dodge": createSampleRecipe("perfect-dodge", {
    cooldownSeconds: 0.5,
    manaCost: 0,
    params: {
      bonusDamageMultiplier: 1.4,
      cooldownRefundSeconds: 0.5,
      manaRefund: 12,
      windowSeconds: 0.25,
    },
    timing: "on-perfect-dodge",
    useDodgeSlot: true,
  }),
  phase: createSampleRecipe("phase", {
    cooldownSeconds: 4.0,
    manaCost: 18,
    params: { durationSeconds: 0.85 },
    timing: "on-cast",
  }),
  "position-swap": createSampleRecipe("position-swap", {
    cooldownSeconds: 3.5,
    distance: 6.5,
    manaCost: 18,
    params: { maxRange: 6.5 },
    timing: "on-cast",
  }),
  "ramming-roll": createSampleRecipe("ramming-roll", {
    cooldownSeconds: 3.6,
    distance: 6.5,
    manaCost: 16,
    params: { durationSeconds: 0.9, knockbackDist: 2.4, speed: 7.5 },
    timing: "on-cast",
  }),
  "reset-dash": createSampleRecipe("reset-dash", {
    cooldownSeconds: 2.8,
    distance: 4.0,
    manaCost: 12,
    params: { distance: 4.0, radius: 0.9 },
    timing: "on-cast",
  }),
  "reverse-grapple": createSampleRecipe("reverse-grapple", {
    cooldownSeconds: 3.0,
    distance: 7.0,
    manaCost: 16,
    params: { stopGap: 0.9 },
    timing: "on-cast",
  }),
  rewind: createSampleRecipe("rewind", {
    cooldownSeconds: 6.0,
    manaCost: 24,
    params: { hpRestoreRatio: 0.5, maxDurationSeconds: 3.5 },
    timing: "on-cast",
  }),
  "shadow-step": createSampleRecipe("shadow-step", {
    cooldownSeconds: 2.5,
    distance: 6.0,
    manaCost: 15,
    params: { behindOffset: 1.0 },
    timing: "on-cast",
  }),
  transformation: createSampleRecipe("transformation", {
    cooldownSeconds: 7.0,
    manaCost: 22,
    params: {
      durationSeconds: 2.5,
      speedMultiplier: 1.45,
      transformKind: "bat",
    },
    timing: "on-cast",
  }),
};
