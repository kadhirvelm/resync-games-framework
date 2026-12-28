/** @file Applies the host's world updates on guests. */

import {
  type WanderersCoopEnemyHazard,
  type WanderersCoopEnemyProjectile,
  type WanderersCoopEnemyState,
  type WanderersCoopSpawnedEnemy,
  type WanderersCoopWorldCheckpoint,
} from "@resync-game-framework/api";
import { ENEMY_ARCHETYPES } from "../../data/regionContent";
import { type GroundHazard } from "../abilities";
import {
  type BossActiveMechanic,
  projectBossPhaseToEnemyConstruct,
} from "../bossLab";
import {
  createMotionTrack,
  holdMotion,
  pushMotionSample,
} from "../coopPlayback";
import {
  createInitialBehaviorRuntime,
  type EnemyBehaviorPhase,
  type EnemyConstructBlueprint,
} from "../enemyLab";
import {
  type EnemyInstance,
  type EnemyProjectile,
  type GameplayState,
  grantSharedKillXp,
  MAX_CHARACTER_LEVEL,
  recordDefeatedBossOutcome,
} from "../gameplayLoop";
import {
  isRoomDoorOpen,
  openTowerRoomDoor,
  WILDS_ORIGIN_SPAWN,
} from "../homeTown";
import { type GridPoint } from "../wandererSimulation";
import { insertDroppedPickup, removePickupsByIds } from "./pickups";
import {
  type CoopWildsSession,
  computeCumulativePartyXp,
  type FrameTiming,
} from "./session";

const ENEMY_SNAP_DISTANCE = 4.5;

/** Older ticks inside this window are reordered packets; larger gaps are restarts. */
const STALE_TICK_WINDOW = 64;

/** Homing shots can diverge; past this distance the host's position wins. */
const PROJECTILE_SNAP_DISTANCE = 1.5;

const REMOTE_HAZARD_PREFIX = "coop-hz-";

/**
 * Detects a world that arrived after a newer one from the same host.
 * @param session - Active co-op session
 * @param world - Incoming host world
 * @returns Whether the world should be ignored
 */
export function isStaleWorld(
  session: CoopWildsSession,
  world: WanderersCoopWorldCheckpoint,
): boolean {
  if (session.lastWorldHostId !== world.hostId) return false;
  const behindBy = session.lastWorldTick - world.tick;
  return behindBy >= 0 && behindBy < STALE_TICK_WINDOW;
}

/**
 * Gives the whole party a boss's outcome no matter who landed the final hit, so
 * progression gates open and victory triggers for everyone together.
 * @param game - Current local gameplay state
 * @param enemy - Enemy the party just defeated
 * @returns Gameplay with the encounter recorded, or the same reference
 */
export function shareBossOutcome(
  game: GameplayState,
  enemy: EnemyInstance,
): GameplayState {
  if (!enemy.isBoss) return game;
  const defeatedEncounterIds = [...(game.defeatedEncounterIds ?? [])];
  const wasDefeated = game.runStats.bossDefeated;
  const outcome = recordDefeatedBossOutcome(
    enemy,
    defeatedEncounterIds,
    wasDefeated,
  );
  const isNewVictory = outcome.bossDefeated && !wasDefeated;
  return {
    ...game,
    defeatedEncounterIds,
    runStats: { ...game.runStats, bossDefeated: outcome.bossDefeated },
    runStatus:
      isNewVictory && game.runStatus === "playing" ? "victory" : game.runStatus,
    toast: outcome.toast ?? game.toast,
  };
}

/**
 * Buffers host enemy motion, marking unlisted enemies as standing still.
 * @param session - Active non-host co-op session
 * @param world - Incoming host world
 * @param timing - Timing of the frame that carried the world
 */
function bufferEnemyMotion(
  session: CoopWildsSession,
  world: WanderersCoopWorldCheckpoint,
  timing: FrameTiming,
  localById: ReadonlyMap<string, EnemyInstance>,
): void {
  for (const enemy of world.enemies) {
    let track = session.enemyTracks.get(enemy.id);
    if (!track) {
      const local = localById.get(enemy.id);
      const stationary =
        !enemy.velocity &&
        local !== undefined &&
        Math.abs(local.position.x - enemy.position.x) < 1e-2 &&
        Math.abs(local.position.y - enemy.position.y) < 1e-2;
      if (stationary) continue;
      track = createMotionTrack(ENEMY_SNAP_DISTANCE);
      session.enemyTracks.set(enemy.id, track);
    }
    pushMotionSample(
      track,
      {
        position: { ...enemy.position },
        sentAtMs: timing.sentAtMs,
        velocity: enemy.velocity ? { ...enemy.velocity } : { x: 0, y: 0 },
      },
      timing.playbackMs,
    );
  }
  // Listed enemies already hold this timestamp, so only the others change.
  for (const track of session.enemyTracks.values()) {
    holdMotion(track, timing.sentAtMs, timing.playbackMs);
  }
}

/**
 * Applies the host's world to a client.
 * @param session - Active co-op session
 * @param game - Current local gameplay state
 * @param world - Host world, complete or partial
 * @param timing - Live frame timing, or `null` for a stored recovery world
 * @returns Reconciled gameplay state
 */
export function applyHostWorldCheckpoint(
  session: CoopWildsSession,
  game: GameplayState,
  world: WanderersCoopWorldCheckpoint,
  timing: FrameTiming | null,
  localPlayerPos: GridPoint = { ...WILDS_ORIGIN_SPAWN },
): GameplayState {
  const localById = new Map(game.enemies.map((e) => [e.id, e]));
  if (session.lastWorldHostId !== world.hostId) session.enemyTracks.clear();
  if (timing) bufferEnemyMotion(session, world, timing, localById);
  session.lastWorldHostId = world.hostId;
  session.lastWorldTick = world.tick;
  // Continue the same tick sequence if this client is promoted to host later.
  session.hostTick = Math.max(session.hostTick, world.tick);

  // Prune acknowledged client damage entries so enemy HP never rubber-bands
  const ackedSeq = world.ackedDamageSeqByActor[session.localPlayerId] ?? 0;
  session.pendingClientDamage = session.pendingClientDamage.filter(
    (entry) => entry.seq > ackedSeq,
  );
  const unackedByEnemy = new Map<string, number>();
  for (const entry of session.pendingClientDamage) {
    unackedByEnemy.set(
      entry.enemyId,
      (unackedByEnemy.get(entry.enemyId) ?? 0) + entry.damage,
    );
  }

  for (const id of world.defeatedEnemyIds) {
    session.defeatedEnemyIds.add(id);
  }
  for (const id of world.collectedPickupIds) {
    session.collectedPickupIds.add(id);
    session.droppedPickups.delete(id);
  }

  const spawnedById = new Map(
    (world.spawnedEnemies ?? []).map((spawned) => [spawned.id, spawned]),
  );
  const reconciledEnemies: EnemyInstance[] = [];

  for (const hostEnemy of world.enemies) {
    if (session.defeatedEnemyIds.has(hostEnemy.id)) {
      continue;
    }
    const existing =
      localById.get(hostEnemy.id) ??
      session.locallyKilledEnemies.get(hostEnemy.id) ??
      createSpawnedEnemy(spawnedById.get(hostEnemy.id), hostEnemy);
    if (!existing) {
      continue;
    }
    const unackedDmg = unackedByEnemy.get(hostEnemy.id) ?? 0;
    const effectiveHp = Math.max(0, hostEnemy.health - unackedDmg);
    if (effectiveHp <= 0) {
      if (!session.locallyKilledEnemies.has(hostEnemy.id)) {
        session.locallyKilledEnemies.set(hostEnemy.id, existing);
      }
      continue;
    }
    session.locallyKilledEnemies.delete(hostEnemy.id);

    // Playback moves tracked enemies; a stored world has no motion to play.
    const nextPosition = session.enemyTracks.has(hostEnemy.id)
      ? existing.position
      : { ...hostEnemy.position };

    let nextConstruct = existing.construct;
    let nextBossRuntime = existing.bossRuntime;
    if (
      existing.bossConstruct &&
      existing.bossRuntime &&
      hostEnemy.bossPhaseIndex !== undefined &&
      hostEnemy.bossPhaseIndex !== existing.bossRuntime.activePhaseIndex
    ) {
      nextConstruct = projectBossPhaseToEnemyConstruct(
        existing.bossConstruct,
        hostEnemy.bossPhaseIndex,
      );
      nextBossRuntime = {
        ...existing.bossRuntime,
        activePhaseIndex: hostEnemy.bossPhaseIndex,
        rebirthTriggered: Boolean(hostEnemy.bossRebirthTriggered),
      };
    }

    const guard = hostEnemy.bossGuard;
    if (nextBossRuntime && guard) {
      let nextMechanic: BossActiveMechanic | null = null;
      if (guard.mechanic && typeof guard.mechanic.kind === "string") {
        const incomingMech = guard.mechanic as unknown as BossActiveMechanic;
        const prevMech = nextBossRuntime.activeMechanic;
        // Keep local 60fps countdown smooth when the same signature move is running.
        if (
          prevMech &&
          prevMech.kind === incomingMech.kind &&
          "remainingSeconds" in prevMech &&
          "remainingSeconds" in incomingMech &&
          Math.abs(prevMech.remainingSeconds - incomingMech.remainingSeconds) <
            0.22
        ) {
          nextMechanic = {
            ...incomingMech,
            remainingSeconds: Math.min(
              prevMech.remainingSeconds,
              incomingMech.remainingSeconds,
            ),
          } as BossActiveMechanic;
        } else {
          nextMechanic = incomingMech;
        }
      }
      nextBossRuntime = {
        ...nextBossRuntime,
        activeMechanic: nextMechanic,
        chargingRoar: guard.chargingRoar,
        elapsedFightSeconds: guard.elapsed,
        invulnerableTransitionSeconds: guard.transition,
        nextSlotIndex: guard.slot,
        postureMeter: guard.posture,
        pylonEnemyIds: guard.pylons,
        vulnerableRemainingSeconds: guard.vulnerable,
      };
    }

    let nextBehaviorState = existing.behaviorState;
    if (nextBehaviorState) {
      const b = hostEnemy.behavior;
      const targetPhase =
        (b?.phase as EnemyBehaviorPhase | undefined) ?? "active";
      const keepSmoothPhaseTimer =
        nextBehaviorState.phase === targetPhase &&
        targetPhase !== "active" &&
        b?.phaseRemaining !== undefined &&
        Math.abs(nextBehaviorState.phaseRemainingSeconds - b.phaseRemaining) <
          0.22;
      nextBehaviorState = {
        ...nextBehaviorState,
        enraged: Boolean(b?.enraged),
        isInvulnerableShell: Boolean(b?.shell),
        isUntargetable: Boolean(b?.untargetable),
        nextPowerSlotIndex: b?.slot ?? 0,
        phase: targetPhase,
        phaseDurationSeconds:
          b?.phaseDuration ??
          (targetPhase === "active"
            ? 0
            : nextBehaviorState.phaseDurationSeconds),
        phaseRemainingSeconds: keepSmoothPhaseTimer
          ? Math.min(
              nextBehaviorState.phaseRemainingSeconds,
              b?.phaseRemaining ?? 0,
            )
          : (b?.phaseRemaining ?? 0),
        phaseTargetPos: b?.phaseTarget ? { ...b.phaseTarget } : null,
        shieldAngleRad: b?.shieldAngle ?? nextBehaviorState.shieldAngleRad,
      };
    }

    const latenessSeconds = (timing?.latenessMs ?? 0) / 1000;
    let nextBossRevealSeconds = existing.bossRevealSeconds;
    if (hostEnemy.bossRevealSeconds !== undefined) {
      const adjusted = Math.max(
        0,
        hostEnemy.bossRevealSeconds - latenessSeconds,
      );
      nextBossRevealSeconds =
        !existing.bossActivated || existing.bossRevealSeconds === undefined
          ? adjusted
          : Math.min(existing.bossRevealSeconds, adjusted);
    } else if (
      hostEnemy.bossActivated &&
      (existing.bossRevealSeconds ?? 0) > 0
    ) {
      // Host finished the awakening cutscene; let the final beat complete without stalling.
      nextBossRevealSeconds = Math.min(existing.bossRevealSeconds ?? 0, 0.18);
    }

    const nextTelegraphRemaining = hostEnemy.telegraphRemainingSeconds ?? 0;
    reconciledEnemies.push({
      ...existing,
      behaviorState: nextBehaviorState,
      bossActivated: Boolean(hostEnemy.bossActivated ?? existing.bossActivated),
      bossRevealSeconds: nextBossRevealSeconds,
      bossRuntime: nextBossRuntime,
      burnRemainingSeconds: hostEnemy.burnRemainingSeconds ?? 0,
      chillRemainingSeconds: hostEnemy.chillRemainingSeconds ?? 0,
      construct: nextConstruct,
      facing: hostEnemy.facing,
      health: effectiveHp,
      hitFlashSeconds:
        effectiveHp < existing.health ? 0.2 : existing.hitFlashSeconds,
      maxHealth: hostEnemy.maxHealth,
      poisonStacks: hostEnemy.poisonStacks ?? 0,
      position: nextPosition,
      stunRemainingSeconds: hostEnemy.stunRemainingSeconds ?? 0,
      telegraphDurationSeconds:
        nextTelegraphRemaining > 0
          ? (hostEnemy.telegraphDuration ?? existing.telegraphDurationSeconds)
          : undefined,
      telegraphKind:
        nextTelegraphRemaining > 0
          ? ((hostEnemy.telegraphKind as EnemyInstance["telegraphKind"]) ??
            existing.telegraphKind)
          : undefined,
      telegraphRadius:
        nextTelegraphRemaining > 0
          ? (hostEnemy.telegraphRadius ?? existing.telegraphRadius)
          : undefined,
      telegraphRemainingSeconds: nextTelegraphRemaining,
      telegraphTarget:
        nextTelegraphRemaining > 0 && hostEnemy.telegraphTarget
          ? { ...hostEnemy.telegraphTarget }
          : null,
      velocity: hostEnemy.velocity ? { ...hostEnemy.velocity } : { x: 0, y: 0 },
    });
  }

  const mergedDefeatedEncounterIds =
    world.defeatedEncounterIds && world.defeatedEncounterIds.length > 0
      ? Array.from(
          new Set([
            ...(game.defeatedEncounterIds ?? []),
            ...world.defeatedEncounterIds,
          ]),
        )
      : game.defeatedEncounterIds;

  let updated: GameplayState = {
    ...game,
    defeatedEncounterIds: mergedDefeatedEncounterIds,
    enemies: world.partial
      ? mergePartialEnemies(session, game.enemies, reconciledEnemies)
      : reconciledEnemies,
    groundHazards: mergeEnemyHazards(game.groundHazards, world.enemyHazards),
    projectiles: reconcileEnemyProjectiles(
      session,
      game.projectiles,
      world.enemyProjectiles,
      (timing?.latenessMs ?? 0) / 1000,
    ),
    runStats: {
      ...game.runStats,
      bossDefeated: game.runStats.bossDefeated || world.bossDefeated,
    },
  };
  updated = syncClientToPartyXp(
    session,
    updated,
    localPlayerPos,
    world.partyLevel,
    world.partyXp,
  );
  if (world.partial) return updated;

  const liveIds = new Set(world.enemies.map((enemy) => enemy.id));
  for (const id of session.enemyTracks.keys()) {
    if (!liveIds.has(id)) session.enemyTracks.delete(id);
  }

  // Late joiners and clients whose local kill arrived first learn about
  // earlier boss kills from defeatedEnemyIds + locallyKilledEnemies before pruning.
  let withBosses = updated;
  const defeatedIdSet = new Set(world.defeatedEnemyIds);
  for (const enemy of game.enemies) {
    if (enemy.isBoss && defeatedIdSet.has(enemy.id)) {
      withBosses = shareBossOutcome(withBosses, enemy);
    }
  }
  for (const [id, enemy] of session.locallyKilledEnemies.entries()) {
    if (enemy.isBoss && defeatedIdSet.has(id)) {
      withBosses = shareBossOutcome(withBosses, enemy);
    }
  }
  for (const id of session.locallyKilledEnemies.keys()) {
    if (!liveIds.has(id)) session.locallyKilledEnemies.delete(id);
  }

  let withPickups = removePickupsByIds(withBosses, session.collectedPickupIds);
  if (world.openedDoorIds && world.openedDoorIds.length > 0) {
    for (const doorId of world.openedDoorIds) {
      if (!isRoomDoorOpen(withPickups.worldFlags, doorId)) {
        withPickups = openTowerRoomDoor(withPickups, doorId).gameplay;
      }
    }
  }
  for (const drop of world.droppedPickups) {
    if (
      !session.collectedPickupIds.has(drop.pickupId) &&
      !session.locallyCollectedBossDropIds.has(drop.pickupId)
    ) {
      session.droppedPickups.set(drop.pickupId, drop);
      withPickups = insertDroppedPickup(withPickups, drop);
    }
  }
  return withPickups;
}

/**
 * Catches a client up to the host's authoritative `(partyLevel, partyXp)` if
 * behind (e.g. after packet loss or late-join), guaranteeing all co-op party
 * members reach Evolution milestones together at the same level.
 */
function syncClientToPartyXp(
  session: CoopWildsSession,
  game: GameplayState,
  playerPos: GridPoint,
  partyLevel?: number,
  partyXp?: number,
): GameplayState {
  if (partyLevel === undefined || partyXp === undefined) return game;
  const hostTotal = computeCumulativePartyXp(partyLevel, partyXp);
  session.lastHostTotalXp = hostTotal;
  if (game.level >= MAX_CHARACTER_LEVEL) return game;
  const maxTotal = computeCumulativePartyXp(MAX_CHARACTER_LEVEL, 0);
  const targetTotal = Math.min(
    maxTotal,
    Math.max(0, hostTotal + session.partyXpOffset),
  );
  const localTotal = computeCumulativePartyXp(game.level, game.xp);
  const deltaXp = targetTotal - localTotal;
  if (deltaXp <= 0) return game;
  return grantSharedKillXp(game, playerPos, deltaXp, false, {
    countKill: false,
  }).gameplay;
}

/**
 * Overlays a partial host update on local enemies, keeping unlisted ones.
 * @param session - Active co-op session
 * @param current - Local enemies before the update
 * @param changed - Reconciled enemies from the partial update
 * @returns Complete local enemy list
 */
function mergePartialEnemies(
  session: CoopWildsSession,
  current: readonly EnemyInstance[],
  changed: readonly EnemyInstance[],
): EnemyInstance[] {
  const changedById = new Map(changed.map((enemy) => [enemy.id, enemy]));
  const merged: EnemyInstance[] = [];
  for (const enemy of current) {
    if (session.defeatedEnemyIds.has(enemy.id)) continue;
    merged.push(changedById.get(enemy.id) ?? enemy);
    changedById.delete(enemy.id);
  }
  merged.push(...changedById.values());
  return merged;
}

/**
 * Creates an enemy the host spawned mid-run (boss adds, pylons, split children).
 * @param spawned - Static identity from the host, if included in this update
 * @param state - Live state from the host
 * @returns Local enemy instance, or `undefined` until its identity arrives
 */
function createSpawnedEnemy(
  spawned: WanderersCoopSpawnedEnemy | undefined,
  state: WanderersCoopEnemyState,
): EnemyInstance | undefined {
  if (!spawned || !(spawned.kind in ENEMY_ARCHETYPES)) return undefined;
  const construct = spawned.construct as unknown as
    | EnemyConstructBlueprint
    | undefined;
  return {
    attackCooldownSeconds: 1,
    behaviorState: construct
      ? createInitialBehaviorRuntime(construct, 1, 1)
      : undefined,
    bleedDamagePerSecond: 0,
    bleedRemainingSeconds: 0,
    bleedTickAccumulator: 0,
    burnDamagePerSecond: 0,
    burnRemainingSeconds: 0,
    burnTickAccumulator: 0,
    chillRemainingSeconds: 0,
    confusionBuildup: 0,
    confusionRemainingSeconds: 0,
    construct,
    facing: state.facing,
    health: state.health,
    hitFlashSeconds: 0,
    hitRecoilDir: { x: 0, y: 0 },
    homePoint: { ...spawned.homePoint },
    id: spawned.id,
    isAlpha: spawned.isAlpha,
    isBoss: spawned.isBoss,
    kind: spawned.kind as EnemyInstance["kind"],
    marks: [],
    maxHealth: state.maxHealth,
    name: spawned.name,
    patrolPhase: 0,
    poisonDamagePerSecond: 0,
    poisonRemainingSeconds: 0,
    poisonStacks: 0,
    poisonTickAccumulator: 0,
    position: { ...state.position },
    ring: spawned.ring,
    stunRemainingSeconds: 0,
    telegraphRemainingSeconds: 0,
    telegraphTarget: null,
    velocity: { x: 0, y: 0 },
  };
}

/**
 * Adds host hazards the local simulation does not have yet.
 * @param current - Local ground hazards
 * @param incoming - Enemy hazards announced by the host
 * @returns Combined hazards, or the original list when nothing is new
 */
function mergeEnemyHazards(
  current: GroundHazard[],
  incoming: readonly WanderersCoopEnemyHazard[] | undefined,
): GroundHazard[] {
  if (!incoming || incoming.length === 0) return current;
  const knownIds = new Set(current.map((hazard) => hazard.id));
  const added: GroundHazard[] = [];
  for (const hazard of incoming) {
    // A promoted host re-announces hazards that already carry the prefix.
    const id = hazard.id.startsWith(REMOTE_HAZARD_PREFIX)
      ? hazard.id
      : `${REMOTE_HAZARD_PREFIX}${hazard.id}`;
    if (knownIds.has(id) || hazard.remainingSeconds < 0.1) continue;
    added.push({
      ...hazard,
      id,
      kind: hazard.kind as GroundHazard["kind"],
      ownerTeam: "enemy",
      position: { ...hazard.position },
      tickAccumulator: 0,
    });
  }
  return added.length > 0 ? [...current, ...added] : current;
}

/**
 * Reconciles enemy projectiles without rewinding ones already flying locally or
 * reviving ones that already hit something on this client.
 * @param session - Active co-op session
 * @param current - Locally simulated enemy projectiles
 * @param incoming - Host's live enemy projectiles
 * @param latenessSeconds - How late the update was; projectiles kept flying
 * meanwhile, so comparing with their raw position would pull them back
 * @returns Projectiles to keep simulating
 */
function reconcileEnemyProjectiles(
  session: CoopWildsSession,
  current: readonly EnemyProjectile[],
  incoming: readonly WanderersCoopEnemyProjectile[],
  latenessSeconds: number,
): EnemyProjectile[] {
  const localById = new Map(current.map((entry) => [entry.id, entry]));
  const reconciled: EnemyProjectile[] = [];
  for (const projectile of incoming) {
    const local = localById.get(projectile.id);
    if (!local && session.knownProjectileIds.has(projectile.id)) continue;
    const expected = {
      x: projectile.position.x + projectile.velocity.x * latenessSeconds,
      y: projectile.position.y + projectile.velocity.y * latenessSeconds,
    };
    const keepsLocalPath =
      local !== undefined &&
      Math.hypot(
        local.position.x - expected.x,
        local.position.y - expected.y,
      ) <= PROJECTILE_SNAP_DISTANCE;
    reconciled.push({
      ...projectile,
      position: keepsLocalPath ? local.position : expected,
      velocity: { ...projectile.velocity },
    });
  }
  session.knownProjectileIds = new Set(incoming.map((entry) => entry.id));
  return reconciled;
}
