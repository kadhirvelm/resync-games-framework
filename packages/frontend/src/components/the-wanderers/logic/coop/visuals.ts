/** @file Lasting effects around a teammate: sent every frame, drawn, never simulated. */

import {
  WANDERERS_COOP_MAX_VISUALS_CHARS,
  type WanderersCoopEchoState,
} from "@resync-game-framework/api";
import { getEvolutionCompanionVisualSet } from "../../data/companionVisualSet";
import type { GroundHazard } from "../abilities";
import type { CompanionInstance } from "../companions";
import {
  EMBER_WISP_ORBIT_SPEED,
  type EvolutionRuntimeState,
} from "../evolutionRuntime";
import type { ActiveAttackEffect, GameplayState } from "../gameplayTypes";
import type { PowerLabRuntimeState } from "../powerLab/types";
import type { PlayerProjectile } from "../rangedProjectiles";
import type { GridPoint } from "../wandererSimulation";
import type { InterpolatedCoopPeer } from "./session";

/** Evolution state peers draw. Queued damage and other rules stay local. */
type EvolutionVisuals = Partial<
  Pick<
    EvolutionRuntimeState,
    | "activeCharge"
    | "basaltCrowns"
    | "citadels"
    | "fallenStars"
    | "firePhantoms"
    | "firestorms"
    | "obeliskForm"
    | "starfallHop"
  >
>;

/** Movement and field state peers draw. */
type LabVisuals = Partial<
  Pick<
    PowerLabRuntimeState,
    | "activeBurrow"
    | "activeLeap"
    | "activeMovementEffects"
    | "dashClones"
    | "movementForm"
    | "movementTrailSegments"
    | "spatialEntities"
    | "visualCues"
  >
>;

/** Everything lasting that peers draw for one player. */
export interface CoopVisuals {
  auras?: GameplayState["activeAuras"];
  barrier?: GameplayState["playerBarrier"];
  casts?: ActiveAttackEffect[];
  companions?: CompanionInstance[];
  defense?: GameplayState["playerDefenseState"];
  evolution?: EvolutionVisuals;
  hazards?: GroundHazard[];
  lab?: LabVisuals;
  projectiles?: PlayerProjectile[];
}

/** A teammate's effects moved forward to the current frame. */
export interface LiveCoopVisuals extends CoopVisuals {
  echoes: WanderersCoopEchoState[];
}

/** A peer silent for longer than this has stale effects. */
const MAX_VISUAL_AGE_SECONDS = 2;
/** Motion is only predicted this far past the last frame. */
const MAX_EXTRAPOLATION_SECONDS = 0.15;
/** Rolling boulders with known friction can predict slightly longer smoothly. */
const MAX_BOULDER_PREDICTION_SECONDS = 0.35;
/** Trail points sent per moving effect. */
const MAX_TRAIL_POINTS = 4;

/** Whether peers get this shot from the snapshot instead of a one-off event. */
export function isSnapshotProjectile(projectile: PlayerProjectile): boolean {
  return Boolean(
    projectile.visualSlot ||
      projectile.isStationaryBoulder ||
      projectile.boomerang ||
      projectile.orbit ||
      projectile.recall ||
      (projectile.extendedBehaviors && projectile.extendedBehaviors.length > 0),
  );
}

/** Newest entries, or `undefined` so empty lists cost no bandwidth. */
function newest<T>(list: readonly T[] | undefined, max: number) {
  return list && list.length > 0 ? list.slice(-max) : undefined;
}

/** Copies a value as plain JSON with short numbers. */
function compact(value: unknown): unknown {
  if (typeof value === "number") {
    return Number.isFinite(value) ? Math.round(value * 100) / 100 : 0;
  }
  if (Array.isArray(value)) return value.map(compact);
  if (!value || typeof value !== "object") return value;
  const result: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (entry !== undefined && entry !== null) result[key] = compact(entry);
  }
  return result;
}

function shortTrail<T extends { trail: unknown[] }>(entry: T): T {
  return { ...entry, trail: entry.trail.slice(-MAX_TRAIL_POINTS) };
}

function collectEvolution(game: GameplayState): EvolutionVisuals | undefined {
  const runtime = game.evolutionRuntime;
  if (!runtime) return undefined;
  return {
    activeCharge: runtime.activeCharge,
    basaltCrowns: newest(runtime.basaltCrowns, 3),
    citadels: newest(runtime.citadels, 3),
    fallenStars: newest(runtime.fallenStars, 16),
    firePhantoms: newest(runtime.firePhantoms, 8)?.map(shortTrail),
    firestorms: newest(runtime.firestorms, 2)?.map((storm) => ({
      ...storm,
      meteors: storm.meteors.slice(-16).map(shortTrail),
    })),
    obeliskForm: runtime.obeliskForm,
    starfallHop: runtime.starfallHop,
  };
}

function collectLab(game: GameplayState): LabVisuals | undefined {
  const lab = game.powerLab;
  if (!lab) return undefined;
  const form = lab.movementForm;
  const isTransformed =
    form.phaseRemainingSeconds > 0 || form.transformRemainingSeconds > 0;
  return {
    activeBurrow: lab.activeBurrow?.active ? lab.activeBurrow : undefined,
    activeLeap: lab.activeLeap?.active ? lab.activeLeap : undefined,
    activeMovementEffects: newest(lab.activeMovementEffects, 6),
    dashClones: newest(lab.dashClones, 6),
    movementForm: isTransformed ? form : undefined,
    movementTrailSegments: newest(lab.movementTrailSegments, 16),
    spatialEntities: newest(
      lab.spatialEntities.filter((entity) => entity.team !== "enemy"),
      12,
    ),
    // Beams already travel as events, together with their sound.
    visualCues: newest(
      lab.visualCues.filter(
        (cue) => cue.kind !== "beam" && !cue.id.startsWith("coop-"),
      ),
      12,
    ),
  };
}

/** Companion without rules or artwork, which peers look up themselves. */
function toCompanionVisual(companion: CompanionInstance): CompanionInstance {
  return {
    ...companion,
    personalModifiers: undefined,
    rangedModifiers: [],
    statusEffects: [],
    visualSet: undefined,
  };
}

/** Hazard reduced to what `drawGroundHazards` reads (strips sim-only DPS/tick fields). */
function toHazardVisual(hazard: GroundHazard): Partial<GroundHazard> {
  return {
    color: hazard.color,
    durationSeconds: hazard.durationSeconds,
    ...(hazard.followPlayer ? { followPlayer: true } : {}),
    id: hazard.id,
    kind: hazard.kind,
    ownerTeam: hazard.ownerTeam,
    position: hazard.position,
    radius: hazard.radius,
    remainingSeconds: hazard.remainingSeconds,
    ...(hazard.trailGroupId ? { trailGroupId: hazard.trailGroupId } : {}),
    ...(hazard.trailStyle ? { trailStyle: hazard.trailStyle } : {}),
    ...(hazard.velocity ? { velocity: hazard.velocity } : {}),
    ...(hazard.visualParticleSlot
      ? { visualParticleSlot: hazard.visualParticleSlot }
      : {}),
    ...(hazard.visualSourceKey
      ? { visualSourceKey: hazard.visualSourceKey }
      : {}),
  };
}

/** Shot reduced to what the projectile renderer reads, omitting defaults & stationary trails. */
function toProjectileVisual(shot: PlayerProjectile): Partial<PlayerProjectile> {
  const isStationary = Boolean(shot.isStationaryBoulder);
  const hasVelocity =
    !isStationary &&
    (Math.abs(shot.velocity.x) > 0.01 || Math.abs(shot.velocity.y) > 0.01);
  return {
    angle: shot.angle,
    ...(shot.boomerang ? { boomerang: shot.boomerang } : {}),
    ...((shot.boulderFriction ?? 0) > 0 && !isStationary
      ? { boulderFriction: shot.boulderFriction }
      : {}),
    ...(shot.boulderSpinAngle
      ? { boulderSpinAngle: shot.boulderSpinAngle }
      : {}),
    ...(shot.chargeRatio ? { chargeRatio: shot.chargeRatio } : {}),
    color: shot.color,
    elapsedSeconds: shot.elapsedSeconds,
    ...(shot.eruptDurationSeconds
      ? { eruptDurationSeconds: shot.eruptDurationSeconds }
      : {}),
    ...(shot.extendedBehaviors && shot.extendedBehaviors.length > 0
      ? { extendedBehaviors: newest(shot.extendedBehaviors, 4) }
      : {}),
    // Its behaviors repeat `extendedBehaviors`; `readCoopVisuals` puts them back.
    ...(shot.extendedState
      ? {
          extendedState: {
            ...shot.extendedState,
            attachedOffset: { x: 0, y: 0 },
            attachedPosition: undefined,
            behaviors: [],
            castId: undefined,
            impactPosition: undefined,
            ownerActorId: undefined,
            satelliteHitCooldowns: undefined,
          },
        }
      : {}),
    ...(shot.homing ? { homing: shot.homing } : {}),
    id: shot.id,
    ...(isStationary ? { isStationaryBoulder: true } : {}),
    maxLifetimeSeconds: shot.maxLifetimeSeconds,
    ...(shot.phase !== "outbound" ? { phase: shot.phase } : {}),
    position: shot.position,
    radius: shot.radius,
    ...(shot.restAsBarrierSeconds
      ? { restAsBarrierSeconds: shot.restAsBarrierSeconds }
      : {}),
    ...(!isStationary && shot.trail.length > 1
      ? { trail: shot.trail.slice(-MAX_TRAIL_POINTS) }
      : {}),
    ...(hasVelocity ? { velocity: shot.velocity } : {}),
    ...(shot.visualSlot ? { visualSlot: shot.visualSlot } : {}),
    ...(!shot.visualSlot && shot.weaponKind
      ? { weaponKind: shot.weaponKind }
      : {}),
  };
}

/** Drops empty groups; returns `undefined` when nothing is left. */
function pruneEmpty(value: unknown): Record<string, unknown> | undefined {
  const result = Object.fromEntries(
    Object.entries(value as Record<string, unknown>).filter(
      ([, entry]) =>
        entry !== null &&
        entry !== undefined &&
        !(typeof entry === "object" && Object.keys(entry).length === 0),
    ),
  );
  return Object.keys(result).length > 0 ? result : undefined;
}

/**
 * Collects the local player's lasting effects for teammates to draw.
 * @param game - Local gameplay state
 * @returns JSON-safe snapshot, or `undefined` when nothing is active
 */
export function buildCoopVisuals(
  game: GameplayState,
): Record<string, unknown> | undefined {
  const defense = game.playerDefenseState;
  const isDefending = Object.entries(defense).some(
    ([key, value]) =>
      key.endsWith("RemainingSeconds") &&
      typeof value === "number" &&
      value > 0,
  );
  const visuals: CoopVisuals = {
    auras: newest(game.activeAuras, 4),
    barrier: game.playerBarrier.amount > 0 ? game.playerBarrier : undefined,
    casts: newest(
      game.activeEffects.filter((effect) => effect.kind === "ranged-cast"),
      2,
    ),
    companions: newest(game.companions, 10)?.map(toCompanionVisual),
    defense: isDefending ? defense : undefined,
    evolution: collectEvolution(game),
    hazards: newest(
      game.groundHazards.filter((hazard) => hazard.ownerTeam !== "enemy"),
      32,
    )?.map(toHazardVisual) as GroundHazard[] | undefined,
    lab: collectLab(game),
    projectiles: newest(
      game.playerProjectiles.filter(isSnapshotProjectile),
      32,
    )?.map(toProjectileVisual) as PlayerProjectile[] | undefined,
  };
  const snapshot = compact(visuals) as Record<string, unknown>;
  for (const group of ["evolution", "lab"]) {
    snapshot[group] = snapshot[group] ? pruneEmpty(snapshot[group]) : undefined;
  }
  const pruned = pruneEmpty(snapshot);
  if (!pruned) return undefined;
  // Trim lower-priority groups first so boulders/projectiles are preserved.
  if (JSON.stringify(pruned).length > WANDERERS_COOP_MAX_VISUALS_CHARS) {
    const labGroup = pruned.lab as Record<string, unknown> | undefined;
    if (labGroup?.movementTrailSegments) {
      delete labGroup.movementTrailSegments;
    }
  }
  for (const group of ["companions", "hazards", "projectiles"]) {
    if (JSON.stringify(pruned).length <= WANDERERS_COOP_MAX_VISUALS_CHARS)
      break;
    const list = pruned[group];
    if (Array.isArray(list) && list.length > 12) {
      pruned[group] = list.slice(-12);
      if (JSON.stringify(pruned).length <= WANDERERS_COOP_MAX_VISUALS_CHARS)
        break;
    }
    delete pruned[group];
  }
  return pruned;
}

/**
 * Strips pure countdown fields so stationary visuals (parked boulders, hazards,
 * citadels, stars, pillars) hash identically across frames and can be skipped
 * with `visualsKeep: true` while peers advance timers locally at 60fps.
 */
function stripCountdownFields(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripCountdownFields);
  if (!value || typeof value !== "object") return value;
  const out: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (
      key === "elapsedSeconds" ||
      key === "remainingSeconds" ||
      key === "boulderSpinAngle"
    ) {
      continue;
    }
    out[key] = stripCountdownFields(entry);
  }
  return out;
}

/**
 * Computes a compact signature for a built `visuals` snapshot so callers can
 * send `visualsKeep: true` instead of re-transmitting identical stationary
 * effects 18–35 times per second.
 * @param visuals - Snapshot returned by `buildCoopVisuals`
 * @returns Stable signature string
 */
export function computeCoopVisualsSignature(
  visuals: Record<string, unknown>,
): string {
  return JSON.stringify(stripCountdownFields(visuals));
}

/**
 * Lists equipped evolution skills, so peers can load their art early.
 * @param game - Local gameplay state
 * @returns Skill IDs, or `undefined` when none are equipped
 */
export function collectEvolutionSkillIds(
  game: GameplayState,
): string[] | undefined {
  const ids = [...game.equippedAbilities, game.equippedMovementAbility]
    .map((ability) => ability?.id)
    .filter((id): id is string => Boolean(id?.startsWith("evo-")));
  return ids.length > 0 ? ids : undefined;
}

type Timed = { elapsedSeconds?: number; remainingSeconds?: number };

/** Moves an effect's timers forward. */
function advanceTimers<T extends object>(entry: T, seconds: number): T {
  const timed = entry as Timed;
  return {
    ...entry,
    ...(timed.elapsedSeconds === undefined
      ? {}
      : { elapsedSeconds: timed.elapsedSeconds + seconds }),
    ...(timed.remainingSeconds === undefined
      ? {}
      : { remainingSeconds: timed.remainingSeconds - seconds }),
  };
}

function advanceList<T extends object>(
  list: readonly T[] | undefined,
  seconds: number,
): T[] | undefined {
  return list
    ?.map((entry) => advanceTimers(entry, seconds))
    .filter((entry) => ((entry as Timed).remainingSeconds ?? 1) > 0);
}

function offsetBy(
  point: GridPoint,
  velocity: GridPoint | undefined,
  seconds: number,
): GridPoint {
  if (!velocity) return point;
  return {
    x: point.x + velocity.x * seconds,
    y: point.y + velocity.y * seconds,
  };
}

/** Keeps Wisps circling where the teammate is drawn; Seeds and Pylons stay put. */
function advanceEcho(
  echo: WanderersCoopEchoState,
  peer: InterpolatedCoopPeer,
  seconds: number,
): WanderersCoopEchoState {
  const aged = advanceTimers(echo, seconds);
  if (echo.affinity !== "ember") return aged;
  const dx = echo.position.x - peer.state.position.x;
  const dy = echo.position.y - peer.state.position.y;
  const angle =
    Math.atan2(dy, dx) +
    EMBER_WISP_ORBIT_SPEED * Math.min(seconds, MAX_EXTRAPOLATION_SECONDS);
  const radius = Math.hypot(dx, dy);
  return {
    ...aged,
    position: {
      x: peer.renderPosition.x + Math.cos(angle) * radius,
      y: peer.renderPosition.y + Math.sin(angle) * radius,
    },
  };
}

/** Projects a single snapshot projectile forward locally (with boulder friction & spin). */
function projectSnapshotProjectile(
  shot: PlayerProjectile,
  visualAgeSeconds: number,
  motionSeconds: number,
): PlayerProjectile {
  const isStationary = Boolean(shot.isStationaryBoulder);
  const velocity = shot.velocity ?? { x: 0, y: 0 };
  const friction = shot.boulderFriction ?? 0;
  let position = shot.position;
  let boulderSpinAngle = shot.boulderSpinAngle ?? 0;

  if (!isStationary && friction > 0 && (velocity.x !== 0 || velocity.y !== 0)) {
    const t = Math.min(visualAgeSeconds, MAX_BOULDER_PREDICTION_SECONDS);
    const factor = (1 - Math.exp(-friction * t)) / friction;
    const dx = velocity.x * factor;
    const dy = velocity.y * factor;
    position = { x: shot.position.x + dx, y: shot.position.y + dy };
    const dist = Math.hypot(dx, dy);
    const spinDir = velocity.x < -0.05 ? -1 : 1;
    boulderSpinAngle += spinDir * (dist / Math.max(0.35, shot.radius * 0.65));
  } else if (!isStationary) {
    position = offsetBy(shot.position, velocity, motionSeconds);
  }

  return {
    ...advanceTimers(shot, visualAgeSeconds),
    boulderSpinAngle,
    extendedState: shot.extendedState && {
      ...shot.extendedState,
      behaviors: shot.extendedBehaviors ?? [],
      explosionTimerSeconds: shot.extendedState.explosionTimerSeconds ?? null,
      lingerTimerSeconds: shot.extendedState.lingerTimerSeconds ?? null,
      mineTimerSeconds: shot.extendedState.mineTimerSeconds ?? null,
    },
    phase: shot.phase ?? "outbound",
    position,
    trail: shot.trail ?? [],
    velocity,
  };
}

/**
 * Projects a teammate's last snapshot to the current frame.
 * @param peer - Remote player
 * @param nowMs - Current time on the clock used for frame arrival
 * @returns Effects to draw, or `null` when there are none or they are stale
 */
export function readCoopVisuals(
  peer: InterpolatedCoopPeer,
  nowMs: number,
): LiveCoopVisuals | null {
  const { echoes, visuals: raw } = peer.state;
  if ((!raw && !echoes?.length) || peer.receivedAtMs === undefined) return null;
  const peerAgeSeconds = Math.max(0, (nowMs - peer.receivedAtMs) / 1000);
  if (peerAgeSeconds > MAX_VISUAL_AGE_SECONDS) return null;
  const visualOriginMs = peer.visualsReceivedAtMs ?? peer.receivedAtMs;
  const seconds = Math.max(0, (nowMs - visualOriginMs) / 1000);
  const echoSeconds = peerAgeSeconds;
  const motionSeconds = Math.min(seconds, MAX_EXTRAPOLATION_SECONDS);
  const visuals = (raw ?? {}) as CoopVisuals;
  const { evolution, lab } = visuals;
  return {
    ...visuals,
    casts: advanceList(visuals.casts, seconds),
    companions: advanceList(visuals.companions, 0)?.map((companion) => ({
      ...companion,
      visualSet: getEvolutionCompanionVisualSet(companion.archetypeId),
    })),
    echoes: (echoes ?? [])
      .map((echo) => advanceEcho(echo, peer, echoSeconds))
      .filter((echo) => echo.remainingSeconds > 0),
    evolution: evolution && {
      ...evolution,
      basaltCrowns: advanceList(evolution.basaltCrowns, seconds),
      citadels: advanceList(evolution.citadels, seconds),
      fallenStars: advanceList(evolution.fallenStars, seconds),
      firestorms: advanceList(evolution.firestorms, seconds)?.map((storm) => ({
        ...storm,
        center: storm.followCaster ? peer.renderPosition : storm.center,
        meteors: storm.meteors.map((meteor) => advanceTimers(meteor, seconds)),
      })),
      obeliskForm:
        evolution.obeliskForm && advanceTimers(evolution.obeliskForm, seconds),
    },
    hazards: advanceList(visuals.hazards, seconds)?.map((hazard) => ({
      ...hazard,
      position: hazard.followPlayer
        ? peer.renderPosition
        : offsetBy(hazard.position, hazard.velocity, motionSeconds),
    })),
    lab: lab && {
      ...lab,
      spatialEntities: advanceList(lab.spatialEntities, seconds) ?? [],
      visualCues: advanceList(lab.visualCues, seconds) ?? [],
    },
    projectiles: visuals.projectiles
      ?.map((shot) => projectSnapshotProjectile(shot, seconds, motionSeconds))
      .filter(
        (shot) =>
          shot.maxLifetimeSeconds === undefined ||
          shot.elapsedSeconds < shot.maxLifetimeSeconds,
      ),
  };
}
