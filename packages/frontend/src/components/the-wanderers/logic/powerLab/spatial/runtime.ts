import {
  applyGravityPull,
  type ComboFieldElement,
  evaluateReflectiveWall,
  evaluateTimeBubbleMultiplier,
  type SpatialEntity,
  type SpatialEntityKind,
  stepSpatialEntities,
} from "../../spatialFields";
import type { GridPoint } from "../../wandererSimulation";
import type {
  PowerVisualCue,
  WanderersDomainEventKind,
  WorldCollisionAdapter,
} from "../types";
import {
  executeFieldComboOutcome,
  type FieldComboExecutionResult,
} from "./combos";
import {
  closestPointOnSegment,
  DEFAULT_TETHER_HALF_WIDTH,
  evaluateSweptCircleCrossing,
  evaluateWallSegmentCrossing,
  getSpatialSegmentEndpoints,
  normalizeVector,
  resolveActorAgainstTemporaryWall,
} from "./geometry";

/** Default per-entity cooldown after using a `portal-pair` to prevent ping-pong loops. */
export const DEFAULT_PORTAL_COOLDOWN_SECONDS = 0.5;

/** Default cooldown preventing a projectile from double-reflecting off the same wall in one pass. */
export const DEFAULT_REFLECTION_COOLDOWN_SECONDS = 0.12;

/** Default amplification multiplier applied by `amplification-field` on entry. */
export const DEFAULT_AMPLIFICATION_MULTIPLIER = 1.35;

/** Default speed slow multiplier inside a `time-bubble`. */
export const DEFAULT_TIME_BUBBLE_SLOW = 0.35;

/** Default pull speed (world units / sec) for `gravity-well` and `black-hole`. */
export const DEFAULT_GRAVITY_PULL_SPEED = 4.2;

/** Default tether damage tick interval in seconds. */
export const DEFAULT_TETHER_TICK_SECONDS = 0.45;

/** Default projectile speed fired by a `turret` construct. */
export const DEFAULT_TURRET_PROJECTILE_SPEED = 11;

/** JSON-safe runtime state tracking cooldowns, occupancy, and single-fire detonation guards. */
export interface SpatialRuntimeState {
  detonatedEntityIds: Record<string, true>;
  fieldOccupancy: Record<string, Record<string, true>>;
  portalCooldowns: Record<string, Record<string, number>>;
  prevActorPositions?: Record<string, GridPoint>;
  reflectionCooldowns: Record<string, Record<string, number>>;
  tetherCooldowns: Record<string, Record<string, number>>;
  tripwireTriggeredBy: Record<string, Record<string, true>>;
}

/** Spatial domain event payload emitted during pure runtime stepping. */
export interface SpatialDomainEvent {
  kind: WanderersDomainEventKind;
  tags: string[];
  targetId?: string;
}

/** Minimal projectile snapshot consumed and updated by `stepSpatialProjectiles`. */
export interface SpatialProjectileSnapshot {
  absorbed?: boolean;
  absorbedByEntityId?: string;
  amplifiedByIds?: string[];
  appliedStatuses?: string[];
  blocked?: boolean;
  blockedByWallId?: string;
  damage: number;
  destroyed?: boolean;
  grantsHoming?: boolean;
  healAmount?: number;
  id: string;
  pierce: number;
  position: GridPoint;
  radius?: number;
  reflectedByWallId?: string;
  team?: "enemy" | "neutral" | "player";
  teleportedByPortalId?: string;
  velocity: GridPoint;
}

/** Minimal actor/enemy snapshot consumed by spatial entity stepping and aggro redirection. */
export interface SpatialActorSnapshot {
  hp?: number;
  id: string;
  maxHp?: number;
  position: GridPoint;
  prevPosition?: GridPoint;
  radius?: number;
  shield?: number;
  team: "enemy" | "player";
}

/** Concrete turret shot emitted when a `turret` fires on its periodic tick. */
export interface TurretFiredShot {
  damage: number;
  direction: GridPoint;
  origin: GridPoint;
  targetEnemyId?: string;
  turretId: string;
  velocity: GridPoint;
}

/** Concrete tether link damage hit emitted when an enemy touches a `tether` segment. */
export interface TetherDamageEvent {
  damage: number;
  point: GridPoint;
  targetId: string;
  tetherId: string;
}

/** Concrete tripwire trigger emitted when an entity crosses a `tripwire` segment. */
export interface TripwireTriggerEvent {
  crossingPoint: GridPoint;
  damage: number;
  entityId: string;
  tripwireId: string;
}

/** Concrete expiration burst emitted once by `black-hole` or `decoy`. */
export interface SpatialExpirationBurst {
  absorbedProjectiles: number;
  damage: number;
  damageMultiplier: number;
  id: string;
  kind: SpatialEntityKind;
  position: GridPoint;
  radius: number;
}

/** Concrete totem pulse emitted on its periodic tick. */
export interface TotemPulseEvent {
  damage: number;
  hitEnemyIds: string[];
  position: GridPoint;
  radius: number;
  totemId: string;
}

/** Concrete sanctuary pulse emitted on its periodic tick. */
export interface SanctuaryPulseEvent {
  healAmount: number;
  healedAllyIds: string[];
  position: GridPoint;
  radius: number;
  sanctuaryId: string;
  shieldAmount: number;
}

/** Result of swept field crossing detection with entry-once occupancy guard. */
export interface FieldCrossingDetectionResult {
  crossings: Array<{
    element?: ComboFieldElement;
    entered: boolean;
    entityId: string;
    entryPoint?: GridPoint;
    exited: boolean;
    fieldId: string;
    fieldKind: SpatialEntityKind;
    insideAfter: boolean;
  }>;
  state: SpatialRuntimeState;
}

/** Result of advancing projectiles against all active spatial entities. */
export interface StepSpatialProjectilesResult {
  combosTriggered: FieldComboExecutionResult[];
  entities: SpatialEntity[];
  events: SpatialDomainEvent[];
  projectiles: SpatialProjectileSnapshot[];
  state: SpatialRuntimeState;
  tripwireTriggers: TripwireTriggerEvent[];
  visualCues: Array<Omit<PowerVisualCue, "id">>;
}

/** Result of advancing spatial entities and actor interactions for one tick. */
export interface StepSpatialEntitiesResult {
  actors: SpatialActorSnapshot[];
  aggroTargets: Record<string, { decoyId: string; position: GridPoint }>;
  entities: SpatialEntity[];
  events: SpatialDomainEvent[];
  expirationBursts: SpatialExpirationBurst[];
  sanctuaryPulses: SanctuaryPulseEvent[];
  state: SpatialRuntimeState;
  tetherHits: TetherDamageEvent[];
  timeMultipliers: Record<string, number>;
  totemPulses: TotemPulseEvent[];
  tripwireTriggers: TripwireTriggerEvent[];
  turretShots: TurretFiredShot[];
  visualCues: Array<Omit<PowerVisualCue, "id">>;
}

/**
 * Creates an empty JSON-safe `SpatialRuntimeState`.
 * @returns Initialized state
 */
export function createSpatialRuntimeState(): SpatialRuntimeState {
  return {
    detonatedEntityIds: {},
    fieldOccupancy: {},
    portalCooldowns: {},
    reflectionCooldowns: {},
    tetherCooldowns: {},
    tripwireTriggeredBy: {},
  };
}

function cloneRuntimeState(state: SpatialRuntimeState): SpatialRuntimeState {
  const cloneNestedBool = (
    map: Record<string, Record<string, true>>,
  ): Record<string, Record<string, true>> => {
    const out: Record<string, Record<string, true>> = {};
    for (const [k, inner] of Object.entries(map)) {
      out[k] = { ...inner };
    }
    return out;
  };
  const cloneNestedNum = (
    map: Record<string, Record<string, number>>,
  ): Record<string, Record<string, number>> => {
    const out: Record<string, Record<string, number>> = {};
    for (const [k, inner] of Object.entries(map)) {
      out[k] = { ...inner };
    }
    return out;
  };
  const nextPrevPositions: Record<string, GridPoint> = {};
  if (state.prevActorPositions) {
    for (const [k, pos] of Object.entries(state.prevActorPositions)) {
      nextPrevPositions[k] = { ...pos };
    }
  }
  return {
    detonatedEntityIds: { ...state.detonatedEntityIds },
    fieldOccupancy: cloneNestedBool(state.fieldOccupancy),
    portalCooldowns: cloneNestedNum(state.portalCooldowns),
    prevActorPositions: state.prevActorPositions
      ? nextPrevPositions
      : undefined,
    reflectionCooldowns: cloneNestedNum(state.reflectionCooldowns),
    tetherCooldowns: cloneNestedNum(state.tetherCooldowns),
    tripwireTriggeredBy: cloneNestedBool(state.tripwireTriggeredBy),
  };
}

function decrementNestedCooldowns(
  map: Record<string, Record<string, number>>,
  dt: number,
): void {
  for (const [outerKey, inner] of Object.entries(map)) {
    const nextInner: Record<string, number> = {};
    let count = 0;
    for (const [innerKey, remaining] of Object.entries(inner)) {
      const next = remaining - dt;
      if (next > 0) {
        nextInner[innerKey] = next;
        count += 1;
      }
    }
    if (count > 0) {
      map[outerKey] = nextInner;
    } else {
      delete map[outerKey];
    }
  }
}

function pruneExpiredEntityState(
  state: SpatialRuntimeState,
  survivingIds: ReadonlySet<string>,
): void {
  for (const fieldId of Object.keys(state.fieldOccupancy)) {
    if (!survivingIds.has(fieldId)) {
      delete state.fieldOccupancy[fieldId];
    }
  }
  for (const tetherId of Object.keys(state.tetherCooldowns)) {
    if (!survivingIds.has(tetherId)) {
      delete state.tetherCooldowns[tetherId];
    }
  }
  for (const wireId of Object.keys(state.tripwireTriggeredBy)) {
    if (!survivingIds.has(wireId)) {
      delete state.tripwireTriggeredBy[wireId];
    }
  }
}

/**
 * Checks whether a single entity's swept path `[prevPos, nextPos]` entered,
 * remained inside, or exited circular spatial fields using entry-once occupancy guards.
 * Fast projectiles passing completely through a field in one tick fire `entered: true`
 * once AND do NOT stay stuck marked inside.
 * @param prevPos - Previous frame position
 * @param nextPos - Current frame position
 * @param entityId - Moving actor or projectile ID
 * @param fields - Candidate spatial entities
 * @param runtimeState - Current occupancy state
 * @returns Entry/exit crossing events and updated state
 */
export function detectSweptFieldCrossings(
  prevPos: GridPoint,
  nextPos: GridPoint,
  entityId: string,
  fields: readonly SpatialEntity[],
  runtimeState: SpatialRuntimeState,
): FieldCrossingDetectionResult {
  const state = cloneRuntimeState(runtimeState);
  const crossings: FieldCrossingDetectionResult["crossings"] = [];

  for (const field of fields) {
    if (
      field.kind !== "elemental-field" &&
      field.kind !== "amplification-field" &&
      field.kind !== "moving-zone" &&
      field.kind !== "resizing-zone" &&
      field.kind !== "sanctuary" &&
      field.kind !== "time-bubble"
    ) {
      continue;
    }
    const occupancy = state.fieldOccupancy[field.id] ?? {};
    const wasInside = Boolean(occupancy[entityId]);
    const sweep = evaluateSweptCircleCrossing(
      prevPos,
      nextPos,
      field.position,
      field.radius,
      wasInside,
    );

    if (sweep.insideAfter) {
      occupancy[entityId] = true;
      state.fieldOccupancy[field.id] = occupancy;
    } else if (wasInside) {
      delete occupancy[entityId];
      if (Object.keys(occupancy).length === 0) {
        delete state.fieldOccupancy[field.id];
      } else {
        state.fieldOccupancy[field.id] = occupancy;
      }
    }

    if (sweep.entered || sweep.exited) {
      crossings.push({
        element: field.fieldElement,
        entered: sweep.entered,
        entityId,
        entryPoint: sweep.entryPoint,
        exited: sweep.exited,
        fieldId: field.id,
        fieldKind: field.kind,
        insideAfter: sweep.insideAfter,
      });
    }
  }

  return { crossings, state };
}

/**
 * Computes aggro redirection for enemies within range of active `decoy` entities.
 * Nearest active decoy wins when multiple decoys overlap.
 * @param enemies - Live enemy snapshots
 * @param entities - Live spatial entities
 * @returns Map from redirected enemy ID to decoy ID and world position
 */
export function redirectEnemyAggro(
  enemies: readonly SpatialActorSnapshot[],
  entities: readonly SpatialEntity[],
): Record<string, { decoyId: string; position: GridPoint }> {
  const decoys = entities.filter((e) => e.kind === "decoy");
  const redirects: Record<string, { decoyId: string; position: GridPoint }> =
    {};
  if (decoys.length === 0) return redirects;

  for (const enemy of enemies) {
    if (enemy.team !== "enemy") continue;
    let bestDist = Number.POSITIVE_INFINITY;
    let chosen: SpatialEntity | undefined;
    for (const decoy of decoys) {
      const tauntRadius = decoy.tauntRadius ?? Math.max(4.5, decoy.radius * 5);
      const dist = Math.hypot(
        enemy.position.x - decoy.position.x,
        enemy.position.y - decoy.position.y,
      );
      if (dist <= tauntRadius && dist < bestDist) {
        bestDist = dist;
        chosen = decoy;
      }
    }
    if (chosen) {
      redirects[enemy.id] = {
        decoyId: chosen.id,
        position: { ...chosen.position },
      };
    }
  }

  return redirects;
}

/**
 * Steps a batch of projectiles through all active spatial entities using swept
 * collision detection and per-entity cooldown/occupancy guards:
 * - `time-bubble`: slows enemy shots inside radius
 * - `temporary-wall`: blocks projectiles at exact contact point
 * - `reflective-wall`: reflects velocity & clears wall with cooldown guard
 * - `black-hole`: absorbs shots and increments `absorbedProjectiles`
 * - `gravity-well`: pulls projectile trajectory toward center
 * - `portal-pair`: teleports A <-> B with per-entity cooldown preventing bounce loops
 * - `amplification-field`: boosts damage once on entry
 * - `elemental-field`: triggers 7x3 combo outcome once on entry
 * - `tripwire`: catches fast crossings and emits trigger events
 * @param projectiles - Live projectiles before stepping
 * @param entities - Live spatial entities
 * @param dtSeconds - Elapsed time step
 * @param runtimeState - Current spatial runtime state
 * @param world - Optional world collision adapter
 * @param nearbyTargets - Optional targets for elemental combo chain/pull evaluation
 * @returns Updated projectiles, entities, runtime state, cues, events, and combos
 */
export function stepSpatialProjectiles(
  projectiles: readonly SpatialProjectileSnapshot[],
  entities: readonly SpatialEntity[],
  dtSeconds: number,
  runtimeState: SpatialRuntimeState,
  world?: WorldCollisionAdapter,
  nearbyTargets: readonly SpatialActorSnapshot[] = [],
): StepSpatialProjectilesResult {
  const dt = Math.max(0, dtSeconds);
  let state = cloneRuntimeState(runtimeState);
  decrementNestedCooldowns(state.portalCooldowns, dt);
  decrementNestedCooldowns(state.reflectionCooldowns, dt);

  const nextEntities = entities.map((e) => ({
    ...e,
    anchorB: e.anchorB ? { ...e.anchorB } : undefined,
    position: { ...e.position },
    velocity: { ...e.velocity },
  }));
  const timeBubbles = nextEntities.filter((e) => e.kind === "time-bubble");
  const nextProjectiles: SpatialProjectileSnapshot[] = [];
  const events: SpatialDomainEvent[] = [];
  const combosTriggered: FieldComboExecutionResult[] = [];
  const tripwireTriggers: TripwireTriggerEvent[] = [];
  const visualCues: Array<Omit<PowerVisualCue, "id">> = [];

  for (const originalProj of projectiles) {
    if (
      originalProj.destroyed ||
      originalProj.absorbed ||
      originalProj.blocked
    ) {
      nextProjectiles.push({ ...originalProj });
      continue;
    }

    const proj: SpatialProjectileSnapshot = {
      ...originalProj,
      amplifiedByIds: originalProj.amplifiedByIds
        ? [...originalProj.amplifiedByIds]
        : [],
      appliedStatuses: originalProj.appliedStatuses
        ? [...originalProj.appliedStatuses]
        : [],
      position: { ...originalProj.position },
      velocity: { ...originalProj.velocity },
    };

    const prevPos = { ...proj.position };
    let sweepStart = prevPos;
    const isEnemyShot = proj.team === "enemy";
    const slowMult = isEnemyShot
      ? evaluateTimeBubbleMultiplier(
          prevPos,
          timeBubbles,
          timeBubbles[0]?.slowFactor ?? DEFAULT_TIME_BUBBLE_SLOW,
        )
      : 1;
    const effectiveDt = dt * slowMult;
    let nextPos: GridPoint = {
      x: prevPos.x + proj.velocity.x * effectiveDt,
      y: prevPos.y + proj.velocity.y * effectiveDt,
    };

    // Apply gravity well curve to live projectiles inside pull radius.
    for (const well of nextEntities) {
      if (well.kind !== "gravity-well") continue;
      nextPos = applyGravityPull(
        nextPos,
        well.position,
        well.radius,
        DEFAULT_GRAVITY_PULL_SPEED * 0.65,
        effectiveDt,
      );
    }

    // 1. Check temporary-wall blocking (earliest crossing wins).
    let closestWallHit: {
      point: GridPoint;
      t: number;
      wall: SpatialEntity;
    } | null = null;
    for (const wall of nextEntities) {
      if (wall.kind !== "temporary-wall") continue;
      const { a, b } = getSpatialSegmentEndpoints(wall);
      const hit = evaluateWallSegmentCrossing(prevPos, nextPos, a, b);
      if (hit && (!closestWallHit || hit.t < closestWallHit.t)) {
        closestWallHit = { point: hit.point, t: hit.t, wall };
      }
    }

    // 2. Check reflective-wall reflection (only if earlier than any temporary wall).
    let closestReflectHit: {
      normal: GridPoint;
      point: GridPoint;
      t: number;
      wall: SpatialEntity;
    } | null = null;
    const projReflCooldowns = state.reflectionCooldowns[proj.id] ?? {};
    for (const wall of nextEntities) {
      if (wall.kind !== "reflective-wall") continue;
      if ((projReflCooldowns[wall.id] ?? 0) > 0) continue;
      const { a, b } = getSpatialSegmentEndpoints(wall);
      const hit = evaluateWallSegmentCrossing(prevPos, nextPos, a, b);
      if (hit && (!closestReflectHit || hit.t < closestReflectHit.t)) {
        closestReflectHit = {
          normal: hit.normal,
          point: hit.point,
          t: hit.t,
          wall,
        };
      }
    }

    if (
      closestReflectHit &&
      (!closestWallHit || closestReflectHit.t < closestWallHit.t)
    ) {
      const { a, b } = getSpatialSegmentEndpoints(closestReflectHit.wall);
      const reflectedVel = evaluateReflectiveWall(proj.velocity, a, b);
      const remainingFraction = Math.max(0, 1 - closestReflectHit.t);
      const offset = 0.05;
      proj.velocity = reflectedVel;
      proj.reflectedByWallId = closestReflectHit.wall.id;
      nextPos = {
        x:
          closestReflectHit.point.x +
          closestReflectHit.normal.x * offset +
          reflectedVel.x * effectiveDt * remainingFraction,
        y:
          closestReflectHit.point.y +
          closestReflectHit.normal.y * offset +
          reflectedVel.y * effectiveDt * remainingFraction,
      };
      state.reflectionCooldowns[proj.id] = {
        ...projReflCooldowns,
        [closestReflectHit.wall.id]: DEFAULT_REFLECTION_COOLDOWN_SECONDS,
      };
      sweepStart = closestReflectHit.point;
      events.push({
        kind: "projectile-bounced",
        tags: ["reflective-wall", closestReflectHit.wall.id],
        targetId: proj.id,
      });
      visualCues.push({
        color: closestReflectHit.wall.color,
        durationSeconds: 0.2,
        kind: "reaction-pop",
        label: "Reflect",
        layer: "hit",
        origin: { ...closestReflectHit.point },
        radius: 0.45,
        remainingSeconds: 0.2,
      });
    } else if (closestWallHit) {
      proj.position = closestWallHit.point;
      proj.blocked = true;
      proj.destroyed = true;
      proj.blockedByWallId = closestWallHit.wall.id;
      events.push({
        kind: "projectile-expired",
        tags: ["temporary-wall", "blocked", closestWallHit.wall.id],
        targetId: proj.id,
      });
      visualCues.push({
        color: closestWallHit.wall.color,
        durationSeconds: 0.2,
        kind: "reaction-pop",
        label: "Blocked",
        layer: "dissipation",
        origin: { ...closestWallHit.point },
        radius: 0.4,
        remainingSeconds: 0.2,
      });
      nextProjectiles.push(proj);
      continue;
    }

    // 3. Tripwire swept crossing check.
    for (const wire of nextEntities) {
      if (wire.kind !== "tripwire") continue;
      const seen = state.tripwireTriggeredBy[wire.id] ?? {};
      if (seen[proj.id]) continue;
      const { a, b } = getSpatialSegmentEndpoints(wire);
      const hit = evaluateWallSegmentCrossing(sweepStart, nextPos, a, b);
      if (!hit) continue;
      seen[proj.id] = true;
      state.tripwireTriggeredBy[wire.id] = seen;
      tripwireTriggers.push({
        crossingPoint: hit.point,
        damage: wire.damage ?? 18,
        entityId: proj.id,
        tripwireId: wire.id,
      });
      events.push({
        kind: "payload-fired",
        tags: ["tripwire", wire.id],
        targetId: proj.id,
      });
    }

    // 4. Black-hole absorption (swept circle crossing).
    let absorbed = false;
    for (const hole of nextEntities) {
      if (hole.kind !== "black-hole") continue;
      const sweep = evaluateSweptCircleCrossing(
        sweepStart,
        nextPos,
        hole.position,
        hole.radius,
      );
      if (!sweep.crossed) continue;
      hole.absorbedProjectiles += 1;
      proj.absorbed = true;
      proj.destroyed = true;
      proj.absorbedByEntityId = hole.id;
      proj.position = sweep.entryPoint ?? { ...hole.position };
      absorbed = true;
      events.push({
        kind: "projectile-expired",
        tags: ["black-hole", "absorbed", hole.id],
        targetId: proj.id,
      });
      visualCues.push({
        color: hole.color,
        durationSeconds: 0.2,
        kind: "field-ring",
        label: `Absorb (${hole.absorbedProjectiles})`,
        layer: "hit",
        origin: { ...hole.position },
        radius: Math.max(0.5, hole.radius * 0.4),
        remainingSeconds: 0.2,
      });
      break;
    }
    if (absorbed) {
      nextProjectiles.push(proj);
      continue;
    }

    // 5. Portal-pair teleportation with per-entity cooldown guard.
    const projPortalCooldowns = state.portalCooldowns[proj.id] ?? {};
    for (const portal of nextEntities) {
      if (portal.kind !== "portal-pair" || !portal.anchorB) continue;
      if ((projPortalCooldowns[portal.id] ?? 0) > 0) continue;
      const hitA = evaluateSweptCircleCrossing(
        sweepStart,
        nextPos,
        portal.position,
        portal.radius,
      );
      const hitB = evaluateSweptCircleCrossing(
        sweepStart,
        nextPos,
        portal.anchorB,
        portal.radius,
      );
      const enteringA = hitA.crossed;
      const enteringB = !enteringA && hitB.crossed;
      if (!enteringA && !enteringB) continue;

      const exitCenter = enteringA ? portal.anchorB : portal.position;
      const velDir = normalizeVector(proj.velocity);
      nextPos = {
        x: exitCenter.x + velDir.x * (portal.radius + 0.1),
        y: exitCenter.y + velDir.y * (portal.radius + 0.1),
      };
      proj.teleportedByPortalId = portal.id;
      const cooldown =
        portal.portalCooldownSeconds ?? DEFAULT_PORTAL_COOLDOWN_SECONDS;
      state.portalCooldowns[proj.id] = {
        ...projPortalCooldowns,
        [portal.id]: cooldown,
      };
      events.push({
        kind: "movement-executed",
        tags: ["portal-pair", enteringA ? "A->B" : "B->A", portal.id],
        targetId: proj.id,
      });
      visualCues.push({
        color: portal.color,
        durationSeconds: 0.25,
        kind: "field-ring",
        label: "Warp",
        layer: "travel",
        origin: { ...exitCenter },
        radius: portal.radius,
        remainingSeconds: 0.25,
      });
      break;
    }

    // 6. Swept entry-once checks for amplification-field and elemental-field.
    const crossingRes = detectSweptFieldCrossings(
      sweepStart,
      nextPos,
      proj.id,
      nextEntities,
      state,
    );
    state = crossingRes.state;

    for (const crossing of crossingRes.crossings) {
      if (!crossing.entered) continue;
      const field = nextEntities.find((e) => e.id === crossing.fieldId);
      if (!field) continue;

      if (field.kind === "amplification-field") {
        const mult =
          field.amplificationMultiplier ?? DEFAULT_AMPLIFICATION_MULTIPLIER;
        proj.damage = Math.round(proj.damage * mult);
        proj.amplifiedByIds?.push(field.id);
        events.push({
          kind: "field-combo",
          tags: ["amplification-field", field.id],
          targetId: proj.id,
        });
        visualCues.push({
          color: field.color,
          durationSeconds: 0.25,
          kind: "reaction-pop",
          label: `x${mult.toFixed(2)}`,
          layer: "hit",
          origin: crossing.entryPoint ?? { ...nextPos },
          radius: 0.6,
          remainingSeconds: 0.25,
        });
      } else if (field.kind === "elemental-field") {
        const element: ComboFieldElement = field.fieldElement ?? "fire";
        const comboResult = executeFieldComboOutcome(element, "projectile", {
          actorId: proj.id,
          baseDamage: proj.damage,
          direction: normalizeVector(proj.velocity),
          dtSeconds: dt,
          position: crossing.entryPoint ?? { ...nextPos },
          projectilePierce: proj.pierce,
          targets: nearbyTargets.map((t) => ({
            id: t.id,
            position: t.position,
            team: t.team,
          })),
        });
        proj.damage = comboResult.modifiedDamage;
        proj.pierce += comboResult.pierceBonus;
        if (comboResult.appliedStatus) {
          proj.appliedStatuses?.push(comboResult.appliedStatus);
        }
        if (comboResult.grantsHoming) {
          proj.grantsHoming = true;
        }
        if (comboResult.healApplied > 0) {
          proj.healAmount = (proj.healAmount ?? 0) + comboResult.healApplied;
        }
        combosTriggered.push(comboResult);
        events.push(...comboResult.events);
        visualCues.push(...comboResult.visualCues);
      }
    }

    proj.position = world ? world.resolveCollision(nextPos) : nextPos;
    nextProjectiles.push(proj);
  }

  return {
    combosTriggered,
    entities: nextEntities,
    events,
    projectiles: nextProjectiles,
    state,
    tripwireTriggers,
    visualCues,
  };
}

/**
 * Steps all 16 spatial battlefield entities and actor interactions for one tick,
 * respecting `WorldCollisionAdapter`, single-fire expiration bursts, cooldown
 * guards, decoy aggro redirection, tether link segment damage, periodic totem /
 * sanctuary / turret pulses, gravity pulls, portal teleports, wall blocking,
 * and tripwire crossings.
 * @param entities - Live spatial entities
 * @param actors - Live player & enemy actors
 * @param dtSeconds - Elapsed time step
 * @param runtimeState - Current JSON-safe spatial runtime state
 * @param world - Optional world collision adapter
 * @returns Updated entities, actors, runtime state, pulses, bursts, and cues
 */
export function stepSpatialEntitiesWithCollisions(
  entities: readonly SpatialEntity[],
  actors: readonly SpatialActorSnapshot[],
  dtSeconds: number,
  runtimeState: SpatialRuntimeState,
  world?: WorldCollisionAdapter,
): StepSpatialEntitiesResult {
  const dt = Math.max(0, dtSeconds);
  const state = cloneRuntimeState(runtimeState);
  decrementNestedCooldowns(state.portalCooldowns, dt);
  decrementNestedCooldowns(state.tetherCooldowns, dt);

  const preEntitiesById = new Map<string, SpatialEntity>();
  for (const entity of entities) {
    preEntitiesById.set(entity.id, entity);
  }

  const baseStep = stepSpatialEntities(entities, dt);
  const survivingEntities: SpatialEntity[] = [];
  const events: SpatialDomainEvent[] = [];
  const visualCues: Array<Omit<PowerVisualCue, "id">> = [];
  const expirationBursts: SpatialExpirationBurst[] = [];

  for (const entity of baseStep.entities) {
    let nextPos = entity.position;
    let nextVel = entity.velocity;
    if (entity.kind === "moving-zone" && world) {
      const bounds = world.bounds;
      if (nextPos.x < bounds.minX || nextPos.x > bounds.maxX) {
        nextVel = { x: -nextVel.x, y: nextVel.y };
        nextPos = {
          x: Math.max(bounds.minX, Math.min(bounds.maxX, nextPos.x)),
          y: nextPos.y,
        };
      }
      if (nextPos.y < bounds.minY || nextPos.y > bounds.maxY) {
        nextVel = { x: nextVel.x, y: -nextVel.y };
        nextPos = {
          x: nextPos.x,
          y: Math.max(bounds.minY, Math.min(bounds.maxY, nextPos.y)),
        };
      }
      if (!world.isWalkable(nextPos)) {
        nextPos = world.resolveCollision(nextPos);
        nextVel = { x: -nextVel.x, y: -nextVel.y };
      }
    }
    survivingEntities.push({
      ...entity,
      position: nextPos,
      velocity: nextVel,
    });
  }

  // Enforce single-fire expiration bursts (black-hole scaling burst & decoy burst).
  for (const burst of baseStep.expirationBursts) {
    if (state.detonatedEntityIds[burst.id]) {
      continue;
    }
    state.detonatedEntityIds[burst.id] = true;
    const pre = preEntitiesById.get(burst.id);
    const baseDamage = pre?.damage ?? (burst.kind === "black-hole" ? 40 : 28);
    const damage = Math.round(baseDamage * burst.damageMultiplier);
    const absorbed = pre?.absorbedProjectiles ?? 0;
    expirationBursts.push({
      absorbedProjectiles: absorbed,
      damage,
      damageMultiplier: burst.damageMultiplier,
      id: burst.id,
      kind: burst.kind,
      position: burst.position,
      radius: burst.radius,
    });
    events.push({
      kind: "payload-fired",
      tags: [burst.kind, "expired", "detonated", burst.id],
      targetId: burst.id,
    });
    visualCues.push({
      color: pre?.color ?? "#312e81",
      durationSeconds: 0.45,
      kind: "aftershock-ring",
      label:
        burst.kind === "black-hole"
          ? `Burst x${burst.damageMultiplier.toFixed(2)}`
          : "Decoy Burst",
      layer: "dissipation",
      origin: { ...burst.position },
      radius: burst.radius,
      remainingSeconds: 0.45,
    });
  }

  const nextActors = actors.map((actor) => ({
    ...actor,
    position: { ...actor.position },
    prevPosition: actor.prevPosition ? { ...actor.prevPosition } : undefined,
  }));
  const timeBubbles = survivingEntities.filter((e) => e.kind === "time-bubble");
  const timeMultipliers: Record<string, number> = {};
  const tripwireTriggers: TripwireTriggerEvent[] = [];

  for (const actor of nextActors) {
    const prevPos =
      actor.prevPosition ??
      state.prevActorPositions?.[actor.id] ??
      actor.position;
    let currentPos = { ...actor.position };

    // Time bubble speed multiplier (enemies slowed).
    timeMultipliers[actor.id] =
      actor.team === "enemy"
        ? evaluateTimeBubbleMultiplier(
            currentPos,
            timeBubbles,
            timeBubbles[0]?.slowFactor ?? DEFAULT_TIME_BUBBLE_SLOW,
          )
        : 1;

    // Gravity wells & black holes pull enemies inward.
    if (actor.team === "enemy") {
      for (const well of survivingEntities) {
        if (well.kind !== "gravity-well" && well.kind !== "black-hole") {
          continue;
        }
        currentPos = applyGravityPull(
          currentPos,
          well.position,
          well.radius,
          DEFAULT_GRAVITY_PULL_SPEED,
          dt,
        );
      }
    }

    // Temporary walls block movement.
    for (const wall of survivingEntities) {
      if (wall.kind !== "temporary-wall") continue;
      const res = resolveActorAgainstTemporaryWall(
        prevPos,
        currentPos,
        actor.radius ?? 0.45,
        wall,
      );
      if (res.blocked) {
        currentPos = res.position;
      }
    }

    // Portal pair teleportation with per-actor cooldown guard.
    const actorPortalCooldowns = state.portalCooldowns[actor.id] ?? {};
    for (const portal of survivingEntities) {
      if (portal.kind !== "portal-pair" || !portal.anchorB) continue;
      if ((actorPortalCooldowns[portal.id] ?? 0) > 0) continue;
      const hitA = evaluateSweptCircleCrossing(
        prevPos,
        currentPos,
        portal.position,
        portal.radius,
      );
      const hitB = evaluateSweptCircleCrossing(
        prevPos,
        currentPos,
        portal.anchorB,
        portal.radius,
      );
      if (!hitA.crossed && !hitB.crossed) continue;
      currentPos = hitA.crossed
        ? { ...portal.anchorB }
        : { ...portal.position };
      state.portalCooldowns[actor.id] = {
        ...actorPortalCooldowns,
        [portal.id]:
          portal.portalCooldownSeconds ?? DEFAULT_PORTAL_COOLDOWN_SECONDS,
      };
      events.push({
        kind: "movement-executed",
        tags: ["portal-pair", "actor-teleport", portal.id],
        targetId: actor.id,
      });
      break;
    }

    // Tripwire segment crossings by moving actors.
    for (const wire of survivingEntities) {
      if (wire.kind !== "tripwire") continue;
      const seen = state.tripwireTriggeredBy[wire.id] ?? {};
      if (seen[actor.id]) continue;
      const { a, b } = getSpatialSegmentEndpoints(wire);
      const hit = evaluateWallSegmentCrossing(prevPos, currentPos, a, b);
      if (!hit) continue;
      seen[actor.id] = true;
      state.tripwireTriggeredBy[wire.id] = seen;
      tripwireTriggers.push({
        crossingPoint: hit.point,
        damage: wire.damage ?? 18,
        entityId: actor.id,
        tripwireId: wire.id,
      });
      events.push({
        kind: "payload-fired",
        tags: ["tripwire", actor.id, wire.id],
        targetId: actor.id,
      });
    }

    actor.position = world ? world.resolveCollision(currentPos) : currentPos;
  }

  // Tether segment link damage against enemies with per-target tick cooldown.
  const tetherHits: TetherDamageEvent[] = [];
  for (const tether of survivingEntities) {
    if (tether.kind !== "tether") continue;
    const { a, b } = getSpatialSegmentEndpoints(tether);
    const halfWidth = tether.wallHalfThickness ?? DEFAULT_TETHER_HALF_WIDTH;
    const cooldowns = state.tetherCooldowns[tether.id] ?? {};
    for (const actor of nextActors) {
      if (actor.team !== "enemy") continue;
      if ((cooldowns[actor.id] ?? 0) > 0) continue;
      const proj = closestPointOnSegment(actor.position, a, b);
      const threshold = halfWidth + (actor.radius ?? 0.45);
      if (proj.distance > threshold) continue;
      cooldowns[actor.id] =
        tether.tickIntervalSeconds || DEFAULT_TETHER_TICK_SECONDS;
      const dmg = tether.damage ?? 14;
      tetherHits.push({
        damage: dmg,
        point: proj.point,
        targetId: actor.id,
        tetherId: tether.id,
      });
      events.push({
        kind: "damage-dealt",
        tags: ["tether", tether.id],
        targetId: actor.id,
      });
    }
    if (Object.keys(cooldowns).length > 0) {
      state.tetherCooldowns[tether.id] = cooldowns;
    }
  }

  // Periodic fires: totem pulse, sanctuary heal/shield, turret shot.
  const totemPulses: TotemPulseEvent[] = [];
  const sanctuaryPulses: SanctuaryPulseEvent[] = [];
  const turretShots: TurretFiredShot[] = [];
  const enemies = nextActors.filter((a) => a.team === "enemy");
  const allies = nextActors.filter((a) => a.team === "player");

  for (const fire of baseStep.periodicFires) {
    const entity = survivingEntities.find((e) => e.id === fire.id);
    if (!entity) continue;

    if (entity.kind === "totem") {
      const hitEnemyIds = enemies
        .filter(
          (enemy) =>
            Math.hypot(
              enemy.position.x - entity.position.x,
              enemy.position.y - entity.position.y,
            ) <= entity.radius,
        )
        .map((e) => e.id);
      totemPulses.push({
        damage: entity.damage ?? 15,
        hitEnemyIds,
        position: { ...entity.position },
        radius: entity.radius,
        totemId: entity.id,
      });
      visualCues.push({
        color: entity.color,
        durationSeconds: 0.35,
        kind: "field-ring",
        label: "Totem Pulse",
        layer: "hit",
        origin: { ...entity.position },
        radius: entity.radius,
        remainingSeconds: 0.35,
      });
    } else if (entity.kind === "sanctuary") {
      const healedAllyIds = allies
        .filter(
          (ally) =>
            Math.hypot(
              ally.position.x - entity.position.x,
              ally.position.y - entity.position.y,
            ) <= entity.radius,
        )
        .map((a) => a.id);
      sanctuaryPulses.push({
        healAmount: entity.damage ?? 12,
        healedAllyIds,
        position: { ...entity.position },
        radius: entity.radius,
        sanctuaryId: entity.id,
        shieldAmount: Math.round((entity.damage ?? 12) * 0.6),
      });
      visualCues.push({
        color: entity.color,
        durationSeconds: 0.35,
        kind: "field-ring",
        label: "Sanctuary",
        layer: "status",
        origin: { ...entity.position },
        radius: entity.radius,
        remainingSeconds: 0.35,
      });
    } else if (entity.kind === "turret") {
      let nearest: SpatialActorSnapshot | undefined;
      let bestDist = Number.POSITIVE_INFINITY;
      for (const enemy of enemies) {
        const dist = Math.hypot(
          enemy.position.x - entity.position.x,
          enemy.position.y - entity.position.y,
        );
        if (dist <= entity.radius && dist < bestDist) {
          bestDist = dist;
          nearest = enemy;
        }
      }
      const direction = nearest
        ? normalizeVector({
            x: nearest.position.x - entity.position.x,
            y: nearest.position.y - entity.position.y,
          })
        : { x: 1, y: 0 };
      turretShots.push({
        damage: entity.damage ?? 16,
        direction,
        origin: { ...entity.position },
        targetEnemyId: nearest?.id,
        turretId: entity.id,
        velocity: {
          x: direction.x * DEFAULT_TURRET_PROJECTILE_SPEED,
          y: direction.y * DEFAULT_TURRET_PROJECTILE_SPEED,
        },
      });
      visualCues.push({
        color: entity.color,
        durationSeconds: 0.2,
        kind: "beam",
        label: "Turret Shot",
        layer: "cast",
        origin: { ...entity.position },
        radius: 0.12,
        remainingSeconds: 0.2,
        target: nearest
          ? { ...nearest.position }
          : {
              x: entity.position.x + direction.x * 2,
              y: entity.position.y + direction.y * 2,
            },
      });
    }
  }

  const aggroTargets = redirectEnemyAggro(enemies, survivingEntities);
  const survivingIds = new Set(survivingEntities.map((e) => e.id));
  pruneExpiredEntityState(state, survivingIds);
  const nextPrevPositions: Record<string, GridPoint> = {};
  for (const actor of nextActors) {
    nextPrevPositions[actor.id] = { ...actor.position };
  }
  state.prevActorPositions = nextPrevPositions;

  return {
    actors: nextActors,
    aggroTargets,
    entities: survivingEntities,
    events,
    expirationBursts,
    sanctuaryPulses,
    state,
    tetherHits,
    timeMultipliers,
    totemPulses,
    tripwireTriggers,
    turretShots,
    visualCues,
  };
}
