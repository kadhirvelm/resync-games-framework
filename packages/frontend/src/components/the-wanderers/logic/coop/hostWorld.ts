/** @file Outgoing state: the local player packet and the host's world updates. */

import {
  type WanderersCoopEnemyHazard,
  type WanderersCoopEnemyProjectile,
  type WanderersCoopEnemyState,
  type WanderersCoopPlayerState,
  type WanderersCoopSpawnedEnemy,
  type WanderersCoopWorldCheckpoint,
} from "@resync-game-framework/api";
import { type EnemyInstance, type GameplayState } from "../gameplayLoop";
import { getOpenedRoomDoorIds } from "../homeTown";
import { type GridPoint, type WandererState } from "../wandererSimulation";
import { type CoopWildsSession } from "./session";
import {
  buildCoopVisuals,
  collectEvolutionSkillIds,
  computeCoopVisualsSignature,
} from "./visuals";

/** Minimum spacing between host world updates; urgent events may go sooner. */
const WORLD_SYNC_INTERVAL_MS = 55;

/** Interval between complete worlds, which heal anything a partial omitted. */
const FULL_WORLD_INTERVAL_MS = 4_000;

/** Interval between periodic visual heartbeats when lasting effects are stationary. */
const VISUALS_HEARTBEAT_MS = 1_500;

/** Enemies farther than this from every living player wait for a full world. */
const ENEMY_INTEREST_RADIUS = 28;

const MAX_SPAWNED_ENEMIES = 24;

const MAX_ENEMY_HAZARDS = 48;

/**
 * Builds the local player's compact network state packet from live 60fps refs.
 * @param session - Active co-op session
 * @param game - Current local gameplay state
 * @param actor - Current local wanderer movement/vitals state
 * @param nowMs - Monotonic time of this state, which paces playback on peers
 * @param options - Optional flags (`deferVisuals` keeps last visuals on heavy full-world ticks)
 * @returns Serializable `WanderersCoopPlayerState`
 */
export function buildLocalCoopPlayerState(
  session: CoopWildsSession,
  game: GameplayState,
  actor: WandererState,
  nowMs = performance.now(),
  options?: { deferVisuals?: boolean },
): WanderersCoopPlayerState {
  const isDowned =
    game.runStatus === "downed" ||
    game.runStatus === "dead" ||
    actor.health <= 0;
  let activity: WanderersCoopPlayerState["activity"] = "idle";
  if (actor.dodgeRemainingSeconds > 0) {
    activity = "dodging";
  } else if (actor.activity === "walking" || actor.isMoving) {
    activity = "walking";
  }
  const seq = session.nextSeq;
  session.nextSeq += 1;
  const rawEchoes = game.evolutionRuntime?.echoes;
  const echoes =
    rawEchoes && rawEchoes.length > 0
      ? rawEchoes.slice(0, 12).map((echo) => ({
          affinity: echo.affinity,
          ...(echo.health !== undefined
            ? { health: Math.round(echo.health) }
            : {}),
          id: echo.id,
          ...(echo.maxHealth !== undefined
            ? { maxHealth: Math.round(echo.maxHealth) }
            : {}),
          ...(echo.maxLifetimeSeconds !== undefined
            ? { maxLifetimeSeconds: Number(echo.maxLifetimeSeconds.toFixed(2)) }
            : {}),
          position: {
            x: Number(echo.position.x.toFixed(3)),
            y: Number(echo.position.y.toFixed(3)),
          },
          remainingSeconds: Number(echo.remainingSeconds.toFixed(2)),
        }))
      : undefined;
  const skillIds = collectEvolutionSkillIds(game);
  const rawVisuals = buildCoopVisuals(game);
  let visuals: Record<string, unknown> | undefined;
  let visualsKeep: true | undefined;
  if (rawVisuals) {
    const signature = computeCoopVisualsSignature(rawVisuals);
    const unchanged =
      signature === session.lastVisualsSignature &&
      nowMs - session.lastVisualsSentAtMs < VISUALS_HEARTBEAT_MS;
    const deferForBudget =
      Boolean(options?.deferVisuals) && session.lastVisualsSignature !== null;
    if (unchanged || deferForBudget) {
      visualsKeep = true;
    } else {
      visuals = rawVisuals;
      session.lastVisualsSignature = signature;
      session.lastVisualsSentAtMs = nowMs;
    }
  } else {
    session.lastVisualsSignature = null;
  }
  return {
    activity,
    affinityPath: game.affinityPath,
    characterScale: game.stats.characterScale,
    dodgeRemainingSeconds: Math.max(0, actor.dodgeRemainingSeconds),
    ...(echoes ? { echoes } : {}),
    evolutionFormId: game.evolutionFormId ?? null,
    evolutionTier: game.evolutionTier ?? 0,
    facing: actor.facing,
    health: isDowned ? 0 : Math.max(0, Math.round(actor.health)),
    id: session.localPlayerId,
    level: game.level,
    mana: Math.max(0, Math.round(actor.mana)),
    maxHealth: Math.max(1, Math.round(game.stats.maxHealth)),
    maxMana: Math.max(1, Math.round(game.stats.maxMana)),
    name: session.localPlayerName,
    position: {
      x: Number(actor.position.x.toFixed(3)),
      y: Number(actor.position.y.toFixed(3)),
    },
    reviveProgress: isDowned
      ? Number(session.localReviveProgress.toFixed(3))
      : 0,
    sentAtMs: Math.round(nowMs),
    seq,
    ...(skillIds ? { skillIds } : {}),
    ...(visuals ? { visuals } : {}),
    ...(visualsKeep ? { visualsKeep: true } : {}),
    status: isDowned ? "downed" : "alive",
    velocity: {
      x: Number(actor.velocity.x.toFixed(2)),
      y: Number(actor.velocity.y.toFixed(2)),
    },
  };
}

/**
 * Builds the world update due at `nowMs`: a complete world once per second and
 * compact changes near the party in between. Returns nothing when an update was
 * sent moments ago, so urgent combat events do not drag the world along.
 * @param session - Active host co-op session
 * @param game - Host's authoritative gameplay state
 * @param actor - Host's movement state, used to find nearby enemies
 * @param nowMs - Current monotonic time in milliseconds
 * @returns World update, or `undefined` when none is due
 */
export function buildDueHostWorldUpdate(
  session: CoopWildsSession,
  game: GameplayState,
  actor: WandererState,
  nowMs: number,
): WanderersCoopWorldCheckpoint | undefined {
  if (nowMs - session.lastWorldAtMs < WORLD_SYNC_INTERVAL_MS) return undefined;
  session.lastWorldAtMs = nowMs;
  if (nowMs - session.lastFullWorldAtMs >= FULL_WORLD_INTERVAL_MS) {
    session.lastFullWorldAtMs = nowMs;
    return buildHostCoopWorldCheckpoint(session, game);
  }
  const partyPositions = [
    actor.position,
    ...Object.values(session.remotePlayers).map((peer) => peer.state.position),
  ];
  return buildHostCoopWorldCheckpoint(session, game, partyPositions);
}

/**
 * Lists the static identity of enemies peers cannot derive from the world seed.
 * @param session - Active host co-op session
 * @param game - Host's authoritative gameplay state
 * @param onlyNew - Whether to skip enemies already announced
 * @returns Spawn descriptors, newest last
 */
function collectSpawnedEnemies(
  session: CoopWildsSession,
  game: GameplayState,
  onlyNew: boolean,
): WanderersCoopSpawnedEnemy[] {
  const baseline = session.baselineEnemyIds;
  if (!baseline) return [];
  const spawned = game.enemies.filter(
    (enemy) =>
      !baseline.has(enemy.id) &&
      !enemy.bossConstruct &&
      !(onlyNew && session.sentSpawnIds.has(enemy.id)),
  );
  return spawned.slice(-MAX_SPAWNED_ENEMIES).map((enemy) => {
    session.sentSpawnIds.add(enemy.id);
    return {
      construct: enemy.construct as unknown as
        | Record<string, unknown>
        | undefined,
      homePoint: { ...enemy.homePoint },
      id: enemy.id,
      isAlpha: enemy.isAlpha,
      isBoss: enemy.isBoss,
      kind: enemy.kind,
      name: enemy.name,
      ring: enemy.ring,
    };
  });
}

/**
 * Lists enemy-owned ground hazards for peers, who then simulate them locally.
 * @param session - Active host co-op session
 * @param game - Host's authoritative gameplay state
 * @param onlyNew - Whether to skip hazards already announced
 * @returns Serializable hazards, newest last
 */
function collectEnemyHazards(
  session: CoopWildsSession,
  game: GameplayState,
  onlyNew: boolean,
): WanderersCoopEnemyHazard[] {
  const active = game.groundHazards.filter(
    (hazard) => hazard.ownerTeam === "enemy",
  );
  const activeIds = new Set(active.map((hazard) => hazard.id));
  for (const id of session.sentHazardIds) {
    if (!activeIds.has(id)) session.sentHazardIds.delete(id);
  }
  return active
    .filter((hazard) => !(onlyNew && session.sentHazardIds.has(hazard.id)))
    .slice(-MAX_ENEMY_HAZARDS)
    .map((hazard) => {
      session.sentHazardIds.add(hazard.id);
      return {
        color: hazard.color,
        damagePerTick: hazard.damagePerTick,
        durationSeconds: hazard.durationSeconds,
        id: hazard.id,
        kind: hazard.kind,
        position: { ...hazard.position },
        radius: hazard.radius,
        remainingSeconds: Number(hazard.remainingSeconds.toFixed(2)),
        slowRatio: hazard.slowRatio,
        tickIntervalSeconds: hazard.tickIntervalSeconds,
      };
    });
}

const ENEMY_INTEREST_RADIUS_SQ = ENEMY_INTEREST_RADIUS * ENEMY_INTEREST_RADIUS;

function isNearAnyPartyMember(
  position: GridPoint,
  partyPositions: readonly GridPoint[],
): boolean {
  for (const point of partyPositions) {
    const dx = point.x - position.x;
    if (Math.abs(dx) > ENEMY_INTEREST_RADIUS) continue;
    const dy = point.y - position.y;
    if (Math.abs(dy) > ENEMY_INTEREST_RADIUS) continue;
    if (dx * dx + dy * dy <= ENEMY_INTEREST_RADIUS_SQ) return true;
  }
  return false;
}

function serializeCoopEnemySignature(enemy: WanderersCoopEnemyState): string {
  const tt = enemy.telegraphTarget
    ? `${enemy.telegraphTarget.x},${enemy.telegraphTarget.y}`
    : "";
  const mechKind =
    enemy.bossGuard?.mechanic &&
    typeof enemy.bossGuard.mechanic.kind === "string"
      ? enemy.bossGuard.mechanic.kind
      : "";
  const bg = enemy.bossGuard
    ? `${enemy.bossGuard.chargingRoar ?? ""}:${enemy.bossGuard.elapsed}:${enemy.bossGuard.posture}:${enemy.bossGuard.slot}:${enemy.bossGuard.transition}:${enemy.bossGuard.vulnerable}:${mechKind}:${enemy.bossGuard.pylons.join(",")}`
    : "";
  const bh = enemy.behavior
    ? `${enemy.behavior.phase ?? ""}:${enemy.behavior.slot ?? 0}:${enemy.behavior.enraged ? 1 : 0}:${enemy.behavior.shell ? 1 : 0}:${enemy.behavior.untargetable ? 1 : 0}:${enemy.behavior.phaseTarget ? `${enemy.behavior.phaseTarget.x},${enemy.behavior.phaseTarget.y}` : ""}`
    : "";
  const vx = enemy.velocity?.x ?? 0;
  const vy = enemy.velocity?.y ?? 0;
  return `${enemy.position.x},${enemy.position.y}|${vx},${vy}|${enemy.health}/${enemy.maxHealth}|${enemy.facing}|${enemy.burnRemainingSeconds ?? 0}:${enemy.chillRemainingSeconds ?? 0}:${enemy.poisonStacks ?? 0}:${enemy.stunRemainingSeconds ?? 0}|${enemy.telegraphRemainingSeconds ?? 0}:${enemy.telegraphKind ?? ""}:${tt}|${enemy.bossActivated ?? ""}:${enemy.bossPhaseIndex ?? ""}:${enemy.bossRebirthTriggered ?? ""}:${enemy.bossRevealSeconds ?? ""}|${bg}|${bh}`;
}

function projectCoopEnemyState(e: EnemyInstance): WanderersCoopEnemyState {
  const bs = e.behaviorState;
  const hasNonDefaultBehavior = Boolean(
    bs &&
      (bs.phase !== "active" ||
        bs.enraged ||
        bs.isInvulnerableShell ||
        bs.isUntargetable ||
        bs.nextPowerSlotIndex > 0 ||
        Math.abs(bs.shieldAngleRad) > 0.01),
  );
  const burn = Number(e.burnRemainingSeconds.toFixed(2));
  const chill = Number(e.chillRemainingSeconds.toFixed(2));
  const stun = Number(e.stunRemainingSeconds.toFixed(2));
  const telegraph = Number(e.telegraphRemainingSeconds.toFixed(2));
  const vx = Number(e.velocity.x.toFixed(2));
  const vy = Number(e.velocity.y.toFixed(2));

  return {
    ...(hasNonDefaultBehavior && bs
      ? {
          behavior: {
            ...(bs.enraged ? { enraged: true } : {}),
            ...(bs.phase !== "active" ? { phase: bs.phase } : {}),
            ...(bs.phase !== "active" && bs.phaseDurationSeconds > 0
              ? { phaseDuration: Number(bs.phaseDurationSeconds.toFixed(2)) }
              : {}),
            ...(bs.phase !== "active" && bs.phaseRemainingSeconds > 0
              ? { phaseRemaining: Number(bs.phaseRemainingSeconds.toFixed(2)) }
              : {}),
            ...(bs.phaseTargetPos
              ? {
                  phaseTarget: {
                    x: Number(bs.phaseTargetPos.x.toFixed(2)),
                    y: Number(bs.phaseTargetPos.y.toFixed(2)),
                  },
                }
              : {}),
            ...(bs.isInvulnerableShell ? { shell: true } : {}),
            ...(Math.abs(bs.shieldAngleRad) > 0.01
              ? { shieldAngle: Number(bs.shieldAngleRad.toFixed(2)) }
              : {}),
            ...(bs.nextPowerSlotIndex > 0
              ? { slot: bs.nextPowerSlotIndex }
              : {}),
            ...(bs.isUntargetable ? { untargetable: true } : {}),
          },
        }
      : {}),
    ...(e.bossActivated ? { bossActivated: true } : {}),
    ...(e.bossRuntime && e.bossActivated
      ? {
          bossGuard: {
            ...(e.bossRuntime.chargingRoar ? { chargingRoar: true } : {}),
            elapsed: Number(e.bossRuntime.elapsedFightSeconds.toFixed(2)),
            ...(e.bossRuntime.activeMechanic
              ? {
                  mechanic: e.bossRuntime.activeMechanic as unknown as Record<
                    string,
                    unknown
                  >,
                }
              : {}),
            posture: Number(e.bossRuntime.postureMeter.toFixed(1)),
            pylons: e.bossRuntime.pylonEnemyIds,
            slot: e.bossRuntime.nextSlotIndex,
            transition: Number(
              e.bossRuntime.invulnerableTransitionSeconds.toFixed(2),
            ),
            vulnerable: Number(
              e.bossRuntime.vulnerableRemainingSeconds.toFixed(2),
            ),
          },
        }
      : {}),
    ...(e.bossRuntime !== undefined
      ? { bossPhaseIndex: e.bossRuntime.activePhaseIndex }
      : {}),
    ...(e.bossRuntime?.rebirthTriggered ? { bossRebirthTriggered: true } : {}),
    ...(e.bossRevealSeconds && e.bossRevealSeconds > 0
      ? { bossRevealSeconds: Number(e.bossRevealSeconds.toFixed(2)) }
      : {}),
    ...(burn > 0 ? { burnRemainingSeconds: burn } : {}),
    ...(chill > 0 ? { chillRemainingSeconds: chill } : {}),
    facing: e.facing,
    health: Math.max(0, Math.round(e.health)),
    id: e.id,
    maxHealth: Math.max(1, Math.round(e.maxHealth)),
    ...(e.poisonStacks > 0 ? { poisonStacks: e.poisonStacks } : {}),
    position: {
      x: Number(e.position.x.toFixed(2)),
      y: Number(e.position.y.toFixed(2)),
    },
    ...(stun > 0 ? { stunRemainingSeconds: stun } : {}),
    ...(telegraph > 0
      ? {
          ...(e.telegraphDurationSeconds
            ? {
                telegraphDuration: Number(
                  e.telegraphDurationSeconds.toFixed(2),
                ),
              }
            : {}),
          ...(e.telegraphKind ? { telegraphKind: e.telegraphKind } : {}),
          ...(e.telegraphRadius
            ? { telegraphRadius: Number(e.telegraphRadius.toFixed(2)) }
            : {}),
          telegraphRemainingSeconds: telegraph,
          telegraphTarget: e.telegraphTarget
            ? {
                x: Number(e.telegraphTarget.x.toFixed(2)),
                y: Number(e.telegraphTarget.y.toFixed(2)),
              }
            : null,
        }
      : {}),
    ...(vx !== 0 || vy !== 0 ? { velocity: { x: vx, y: vy } } : {}),
  };
}

/**
 * Keeps enemies near the party whose state changed since the last update,
 * skipping object allocation & `JSON.stringify` for far enemies on partials.
 * @param session - Active host co-op session
 * @param sourceEnemies - Live host gameplay enemies
 * @param partyPositions - Player positions, or `null` for a complete world
 * @returns Enemies to transmit
 */
function selectEnemiesToSend(
  session: CoopWildsSession,
  sourceEnemies: readonly EnemyInstance[],
  partyPositions: readonly GridPoint[] | null,
): WanderersCoopEnemyState[] {
  const selected: WanderersCoopEnemyState[] = [];
  if (partyPositions !== null) {
    // Partial update: mutate `sentEnemyStates` in place for nearby enemies only.
    for (const raw of sourceEnemies) {
      if (!isNearAnyPartyMember(raw.position, partyPositions)) continue;
      const previous = session.sentEnemyStates.get(raw.id);
      const projected = projectCoopEnemyState(raw);
      const serialized = serializeCoopEnemySignature(projected);
      session.sentEnemyStates.set(raw.id, serialized);
      if (serialized !== previous) {
        selected.push(projected);
      }
    }
    return selected;
  }
  const nextSent = new Map<string, string>();
  for (const raw of sourceEnemies) {
    const projected = projectCoopEnemyState(raw);
    const serialized = serializeCoopEnemySignature(projected);
    nextSent.set(raw.id, serialized);
    selected.push(projected);
  }
  session.sentEnemyStates = nextSent;
  return selected;
}

/**
 * Builds the host-authoritative world checkpoint containing enemy states,
 * active enemy projectiles, collected pickup IDs, and dropped gear.
 * @param session - Active host co-op session
 * @param game - Host's authoritative gameplay state
 * @param partyPositions - When given, builds a partial update limited to
 * changed enemies near these points
 * @returns Serializable `WanderersCoopWorldCheckpoint`
 */
export function buildHostCoopWorldCheckpoint(
  session: CoopWildsSession,
  game: GameplayState,
  partyPositions: readonly GridPoint[] | null = null,
): WanderersCoopWorldCheckpoint {
  const partial = partyPositions !== null;
  session.hostTick += 1;
  let phase: WanderersCoopWorldCheckpoint["phase"] = "playing";
  if (game.runStatus === "victory" || game.runStats.bossDefeated) {
    phase = "victory";
  } else if (game.runStatus === "dead") {
    phase = "wiped";
  }

  const enemyProjectiles: WanderersCoopEnemyProjectile[] = game.projectiles
    .slice(0, 64)
    .map((p) => ({
      color: p.color,
      damage: p.damage,
      id: p.id,
      position: {
        x: Number(p.position.x.toFixed(2)),
        y: Number(p.position.y.toFixed(2)),
      },
      radius: p.radius,
      remainingSeconds: Number(p.remainingSeconds.toFixed(2)),
      velocity: {
        x: Number(p.velocity.x.toFixed(2)),
        y: Number(p.velocity.y.toFixed(2)),
      },
    }));

  const spawnedEnemies = collectSpawnedEnemies(session, game, partial);
  const enemyHazards = collectEnemyHazards(session, game, partial);
  const allOpenedDoors = getOpenedRoomDoorIds(game.worldFlags).slice(-256);
  const openedDoorIds = partial
    ? allOpenedDoors.filter((doorId) => !session.sentOpenedDoorIds.has(doorId))
    : allOpenedDoors;
  for (const doorId of openedDoorIds) {
    session.sentOpenedDoorIds.add(doorId);
  }
  return {
    ackedDamageSeqByActor: { ...session.ackedDamageSeqByActor },
    bossDefeated: Boolean(game.runStats.bossDefeated),
    collectedPickupIds: partial
      ? []
      : [...session.collectedPickupIds].slice(-1024),
    defeatedEncounterIds: [...(game.defeatedEncounterIds ?? [])],
    defeatedEnemyIds: partial ? [] : [...session.defeatedEnemyIds].slice(-1024),
    droppedPickups: partial
      ? []
      : [...session.droppedPickups.values()].slice(-128),
    enemies: selectEnemiesToSend(session, game.enemies, partyPositions),
    enemyHazards: enemyHazards.length > 0 ? enemyHazards : undefined,
    enemyProjectiles,
    hostId: session.localPlayerId,
    ...(openedDoorIds.length > 0 ? { openedDoorIds } : {}),
    partial: partial || undefined,
    partyLevel: game.level,
    partyXp: game.xp,
    phase,
    spawnedEnemies: spawnedEnemies.length > 0 ? spawnedEnemies : undefined,
    tick: session.hostTick,
  };
}
