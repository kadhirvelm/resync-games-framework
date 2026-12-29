/** @file Applies events sent by other party members. */

import { type WanderersCoopEvent } from "@resync-game-framework/api";
import { REVIVE_RESTORE_HP_RATIO } from "../coopMultiplayer";
import {
  BOSS_REVEAL_DURATION_SECONDS,
  createSplitChildren,
  type EnemyInstance,
  type GameplayState,
  grantSharedKillXp,
  isBossDormant,
} from "../gameplayLoop";
import { createInitialPowerLabRuntime } from "../powerLab/dispatcher";
import {
  RANGED_WEAPON_CATALOG,
  type RangedWeaponKind,
} from "../rangedProjectiles";
import { type GridPoint, type WandererState } from "../wandererSimulation";
import { rollWildsSpoils } from "../wildsLoot";
import {
  damageAfterArmor,
  enemyKillXp,
  rollWildsCombatGearDrops,
} from "../wildsRun";
import { shareBossOutcome } from "./guestWorld";
import {
  applySharedRemotePickup,
  insertDroppedPickup,
  removePickupById,
} from "./pickups";
import {
  type CoopWildsSession,
  nextCoopEventId,
  queueLocalEvent,
} from "./session";

/** Local state an event is applied to. */
interface CoopEventContext {
  actor: WandererState;
  game: GameplayState;
  isHost: boolean;
  resolveCollision: (point: GridPoint) => GridPoint;
  session: CoopWildsSession;
}

interface CoopEventResult {
  gameplay: GameplayState;
  wanderer: WandererState;
}

type CoopEventOf<Kind extends WanderersCoopEvent["kind"]> = Extract<
  WanderersCoopEvent,
  { kind: Kind }
>;

/** For events handled elsewhere: sounds by the audio layer, votes by the server. */
function keepState({ actor, game }: CoopEventContext): CoopEventResult {
  return { gameplay: game, wanderer: actor };
}

/** Grants a kill's shared XP and healing once, whoever reports the kill first. */
function creditSharedKill(
  session: CoopWildsSession,
  game: GameplayState,
  actor: WandererState,
  kill: { enemyId: string; isAlpha: boolean; xpReward: number },
): CoopEventResult {
  if (session.creditedEnemyKills.has(kill.enemyId)) {
    return { gameplay: game, wanderer: actor };
  }
  session.creditedEnemyKills.add(kill.enemyId);
  const { gameplay, healAmount } = grantSharedKillXp(
    game,
    actor.position,
    kill.xpReward,
    kill.isAlpha,
  );
  if (healAmount <= 0 || gameplay.runStatus !== "playing") {
    return { gameplay, wanderer: actor };
  }
  const { maxHealth } = gameplay.stats;
  return {
    gameplay,
    wanderer: {
      ...actor,
      health: Math.min(maxHealth, actor.health + healAmount),
      maxHealth,
    },
  };
}

/** Host: applies a guest's hit, including status effects and kills. */
function applyDamage(
  { actor, game, isHost, resolveCollision, session }: CoopEventContext,
  ev: CoopEventOf<"damage-enemy">,
): CoopEventResult {
  const prevAck = session.ackedDamageSeqByActor[ev.attackerId] ?? 0;
  if (ev.seq > prevAck) {
    session.ackedDamageSeqByActor[ev.attackerId] = ev.seq;
  }
  if (!isHost) {
    return { gameplay: game, wanderer: actor };
  }

  const idx = game.enemies.findIndex((e) => e.id === ev.enemyId);
  if (idx === -1) {
    return { gameplay: game, wanderer: actor };
  }
  const target = game.enemies[idx];
  if (!target) {
    return { gameplay: game, wanderer: actor };
  }

  if (
    isBossDormant(target) ||
    (target.isBoss &&
      target.bossActivated &&
      (target.bossRevealSeconds ?? 0) > 0) ||
    target.bossRuntime?.pylonEnemyIds.length ||
    (target.bossRuntime?.invulnerableTransitionSeconds ?? 0) > 0
  )
    return { gameplay: game, wanderer: actor };
  const isImmortalDummy = Boolean(
    target.construct?.interactionTraits.includes("target-dummy"),
  );
  let nextHp = Math.max(
    isImmortalDummy ? 1 : 0,
    target.health - Math.max(0, ev.damage),
  );
  if (
    nextHp <= 0 &&
    target.bossConstruct?.phases
      .slice(1)
      .some((p) => p.transition === "rebirth-bar") &&
    !target.bossRuntime?.rebirthTriggered
  ) {
    nextHp = 1;
  }

  let nextPos = target.position;
  if (ev.knockbackDir && (ev.knockbackDist ?? 0) > 0 && !target.isBoss) {
    nextPos = resolveCollision({
      x: target.position.x + ev.knockbackDir.x * (ev.knockbackDist ?? 0),
      y: target.position.y + ev.knockbackDir.y * (ev.knockbackDist ?? 0),
    });
  }

  const nextId = game.nextEffectId + 1;
  const floatingTexts = [
    ...game.floatingTexts,
    {
      color: ev.isCrit ? "#facc15" : "#fffaf0",
      durationSeconds: 0.72,
      emphasis: (ev.isCrit ? "heavy" : "normal") as "heavy" | "normal",
      id: `coop-dmg-txt-${ev.eventId}`,
      point: { x: target.position.x, y: target.position.y + 0.35 },
      remainingSeconds: 0.72,
      text: ev.isCrit ? `-${ev.damage}!` : `-${ev.damage}`,
    },
  ];

  if (nextHp <= 0) {
    const nextIdRef = { value: nextId };
    const remainingEnemies = [
      ...game.enemies.filter((e) => e.id !== target.id),
      ...createSplitChildren(target, resolveCollision, nextIdRef),
    ];
    session.defeatedEnemyIds.add(target.id);
    const xpReward = enemyKillXp(target);

    const activeEffects = [
      ...game.activeEffects,
      {
        affinity: null,
        angle: 0,
        color: "#ef4444",
        durationSeconds: 0.32,
        id: `coop-death-${ev.eventId}`,
        kind: "death" as const,
        origin: { ...target.position },
        radius: 1.15,
        remainingSeconds: 0.32,
      },
    ];

    const gearDrops = rollWildsCombatGearDrops(
      game.wildsSeed ?? 1,
      target.id,
      target.position,
      target.isBoss,
      Boolean(target.isAlpha),
      resolveCollision,
    );
    let updatedGame: GameplayState = {
      ...game,
      activeEffects,
      enemies: remainingEnemies,
      floatingTexts,
      ...(gearDrops.gems.length > 0
        ? { gemPickups: [...(game.gemPickups ?? []), ...gearDrops.gems] }
        : {}),
      lootPickups: [
        ...(game.lootPickups ?? []),
        ...rollWildsSpoils(
          game.wildsSeed ?? 1,
          target.id,
          target.position,
          target.isBoss,
          Boolean(target.isAlpha),
          resolveCollision,
        ),
      ],
      nextEffectId: nextIdRef.value,
      ...(gearDrops.weapons.length > 0
        ? {
            weaponPickups: [
              ...(game.weaponPickups ?? []),
              ...gearDrops.weapons,
            ],
          }
        : {}),
    };
    updatedGame = shareBossOutcome(updatedGame, target);
    const credited = creditSharedKill(session, updatedGame, actor, {
      enemyId: target.id,
      isAlpha: Boolean(target.isAlpha),
      xpReward,
    });

    const killEv: WanderersCoopEvent = {
      ...(target.encounterId ? { encounterId: target.encounterId } : {}),
      enemyId: target.id,
      eventId: nextCoopEventId(session, "kill"),
      isAlpha: Boolean(target.isAlpha),
      isBoss: Boolean(target.isBoss),
      killerId: ev.attackerId,
      kind: "enemy-killed",
      position: { ...target.position },
      xpReward,
    };
    queueLocalEvent(session, killEv);

    return credited;
  }

  const updatedEnemy: EnemyInstance = {
    ...target,
    bleedDamagePerSecond: Math.max(
      target.bleedDamagePerSecond,
      ev.bleedDps ?? 0,
    ),
    bleedRemainingSeconds: Math.max(
      target.bleedRemainingSeconds,
      ev.bleedSeconds ?? 0,
    ),
    bossActivated: target.isBoss ? true : target.bossActivated,
    burnDamagePerSecond: Math.max(target.burnDamagePerSecond, ev.burnDps ?? 0),
    burnRemainingSeconds: Math.max(
      target.burnRemainingSeconds,
      ev.burnSeconds ?? 0,
    ),
    chillRemainingSeconds: Math.max(
      target.chillRemainingSeconds,
      ev.chillSeconds ?? 0,
    ),
    health: nextHp,
    hitFlashSeconds: 0.2,
    poisonDamagePerSecond: Math.max(
      target.poisonDamagePerSecond,
      ev.poisonDps ?? 0,
    ),
    poisonRemainingSeconds: Math.max(
      target.poisonRemainingSeconds,
      ev.poisonSeconds ?? 0,
    ),
    poisonStacks: Math.min(
      5,
      Math.max(target.poisonStacks, ev.poisonStacks ?? 0),
    ),
    position: nextPos,
    stunRemainingSeconds: Math.max(
      target.stunRemainingSeconds,
      ev.stunSeconds ?? 0,
    ),
  };
  const nextEnemies = [...game.enemies];
  nextEnemies[idx] = updatedEnemy;
  return {
    gameplay: {
      ...game,
      enemies: nextEnemies,
      floatingTexts,
      nextEffectId: nextId,
    },
    wanderer: actor,
  };
}

/** Starts a boss intro another player triggered. */
function awakenBoss(
  { actor, game }: CoopEventContext,
  ev: CoopEventOf<"awaken-boss">,
): CoopEventResult {
  const nextEnemies = game.enemies.map((e) =>
    e.id === ev.enemyId && isBossDormant(e)
      ? {
          ...e,
          bossActivated: true,
          bossRevealSeconds: BOSS_REVEAL_DURATION_SECONDS,
        }
      : e,
  );
  return {
    gameplay: { ...game, enemies: nextEnemies },
    wanderer: actor,
  };
}

/** Removes an enemy the host confirmed dead and shares its rewards. */
function applyKill(
  { actor, game, session }: CoopEventContext,
  ev: CoopEventOf<"enemy-killed">,
): CoopEventResult {
  session.defeatedEnemyIds.add(ev.enemyId);
  const locallyKilled = session.locallyKilledEnemies.get(ev.enemyId);
  session.locallyKilledEnemies.delete(ev.enemyId);
  session.enemyTracks.delete(ev.enemyId);
  const killedEnemy =
    game.enemies.find((e) => e.id === ev.enemyId) ?? locallyKilled;
  const hadEnemy = game.enemies.some((e) => e.id === ev.enemyId);
  const remainingEnemies = hadEnemy
    ? game.enemies.filter((e) => e.id !== ev.enemyId)
    : game.enemies;
  const activeEffects = hadEnemy
    ? [
        ...game.activeEffects,
        {
          affinity: null,
          angle: 0,
          color: "#ef4444",
          durationSeconds: 0.32,
          id: `coop-death-${ev.eventId}`,
          kind: "death" as const,
          origin: { ...ev.position },
          radius: 1.15,
          remainingSeconds: 0.32,
        },
      ]
    : game.activeEffects;

  let updatedGame: GameplayState = {
    ...game,
    activeEffects,
    enemies: remainingEnemies,
  };
  if (killedEnemy) {
    updatedGame = shareBossOutcome(updatedGame, killedEnemy);
  } else if (ev.encounterId) {
    const prevEncounters = updatedGame.defeatedEncounterIds ?? [];
    if (!prevEncounters.includes(ev.encounterId)) {
      updatedGame = {
        ...updatedGame,
        defeatedEncounterIds: [...prevEncounters, ev.encounterId],
      };
    }
  }
  return creditSharedKill(session, updatedGame, actor, ev);
}

/** Takes a pickup off the ground and grants shared copies. */
function applyPickupCollected(
  { actor, game, session }: CoopEventContext,
  ev: CoopEventOf<"pickup-collected">,
): CoopEventResult {
  const alreadyCollected = session.collectedPickupIds.has(ev.pickupId);
  session.droppedPickups.delete(ev.pickupId);
  if (!alreadyCollected && ev.collectorId !== session.localPlayerId) {
    return applySharedRemotePickup(session, game, actor, ev);
  }
  session.collectedPickupIds.add(ev.pickupId);
  return {
    gameplay: removePickupById(game, ev.pickupId),
    wanderer: actor,
  };
}

/** Places gear or loot another player dropped. */
function applyPickupDropped(
  { actor, game, session }: CoopEventContext,
  ev: CoopEventOf<"pickup-dropped">,
): CoopEventResult {
  if (
    session.collectedPickupIds.has(ev.drop.pickupId) ||
    session.locallyCollectedBossDropIds.has(ev.drop.pickupId)
  ) {
    return { gameplay: game, wanderer: actor };
  }
  session.droppedPickups.set(ev.drop.pickupId, ev.drop);
  return {
    gameplay: insertDroppedPickup(game, ev.drop),
    wanderer: actor,
  };
}

/** Advances a revive channelled by another player. */
function applyReviveProgress(
  { actor, game, session }: CoopEventContext,
  ev: CoopEventOf<"revive-progress">,
): CoopEventResult {
  if (
    ev.targetPlayerId === session.localPlayerId &&
    game.runStatus === "downed"
  ) {
    session.localReviveProgress = Math.min(
      1,
      session.localReviveProgress + Math.max(0, ev.deltaProgress),
    );
    if (session.localReviveProgress >= 1) {
      return reviveLocalPlayer(session, game, actor, ev.eventId);
    }
  } else {
    const peer = session.remotePlayers[ev.targetPlayerId];
    if (peer && peer.state.status === "downed") {
      peer.state = {
        ...peer.state,
        reviveProgress: Math.min(
          1,
          peer.state.reviveProgress + Math.max(0, ev.deltaProgress),
        ),
      };
    }
  }
  return { gameplay: game, wanderer: actor };
}

/** Brings a downed player back up. */
function applyPlayerRevived(
  { actor, game, session }: CoopEventContext,
  ev: CoopEventOf<"player-revived">,
): CoopEventResult {
  if (ev.targetPlayerId === session.localPlayerId) {
    return reviveLocalPlayer(session, game, actor, ev.eventId);
  }
  session.recentlyRevivedUntilMs.set(
    ev.targetPlayerId,
    performance.now() + 1_200,
  );
  const peer = session.remotePlayers[ev.targetPlayerId];
  if (peer) {
    peer.state = {
      ...peer.state,
      health: Math.max(
        peer.state.health,
        Math.round(peer.state.maxHealth * REVIVE_RESTORE_HP_RATIO),
      ),
      reviveProgress: 0,
      status: "alive",
    };
  }
  return { gameplay: game, wanderer: actor };
}

/** Accept only known weapon keys before selecting a remote shot's sprite. */
function isRangedWeapon(key: string | undefined): key is RangedWeaponKind {
  return !!key && Object.hasOwn(RANGED_WEAPON_CATALOG, key);
}

/** Shows a teammate's attack; its damage arrives separately. */
function showTeammateCast(
  { actor, game, session }: CoopEventContext,
  ev: CoopEventOf<"vfx-cast">,
): CoopEventResult {
  if (ev.actorId === session.localPlayerId) {
    return { gameplay: game, wanderer: actor };
  }
  if (ev.effectKind === "slash" || ev.effectKind === "nova") {
    const fallbackSeconds = ev.variant === "finisher" ? 0.3 : 0.24;
    const durationSeconds = Math.max(
      0.05,
      Math.min(12, ev.durationSeconds ?? fallbackSeconds),
    );
    return {
      gameplay: {
        ...game,
        activeEffects: [
          ...game.activeEffects.slice(-48),
          {
            affinity: ev.affinity,
            angle: ev.angle,
            arc: ev.arc,
            color: ev.color,
            contracts: ev.contracts,
            durationSeconds,
            // Keeps the caster's prefix, which selects some of the artwork.
            id: `${ev.effectId ?? ""}coop-vfx-${ev.eventId}`,
            kind: ev.effectKind,
            origin: { ...ev.origin },
            radius: ev.radius,
            remainingSeconds: durationSeconds,
            singleSpriteScale: ev.singleSpriteScale,
            sweepDirection: ev.sweepDirection ?? 1,
            variant: ev.variant,
            ...(ev.visualSlot
              ? {
                  visualParticleSlot: ev.visualSlot,
                  visualSourceKey: "player-ability",
                }
              : {}),
            weaponKind: ev.weaponKind as never,
          },
        ],
      },
      wanderer: actor,
    };
  }
  if (ev.effectKind === "projectile") {
    const speed = Math.max(0.1, ev.speed ?? 13.5);
    const range = ev.range ?? 9.5;
    return {
      gameplay: {
        ...game,
        playerProjectiles: [
          ...game.playerProjectiles.slice(-40),
          {
            affinity: ev.affinity,
            angle: ev.angle,
            baseSpeed: speed,
            boomerang: null,
            chain: null,
            chainRemaining: 0,
            chargeRatio: 0,
            color: ev.color,
            damage: 0,
            distanceTraveled: 0,
            elapsedSeconds: 0,
            hitCooldowns: {},
            hitEnemyIds: [],
            homing: ev.homing
              ? { acquireRadius: 9, turnRateRadPerSec: 8 }
              : null,
            id: `coop-proj-${ev.eventId}`,
            isSplitChild: false,
            maxLifetimeSeconds: 1.4,
            maxRange: range,
            orbit: null,
            orbitAngle: 0,
            ownerActorId: ev.actorId,
            phase: "outbound",
            pierceRemaining: 0,
            position: { ...ev.origin },
            radius: ev.radius,
            recall: null,
            speed,
            split: null,
            trail: [{ ...ev.origin }],
            velocity: {
              x: Math.cos(ev.angle) * speed,
              y: Math.sin(ev.angle) * speed,
            },
            weaponKind: isRangedWeapon(ev.weaponKind)
              ? ev.weaponKind
              : undefined,
          },
        ],
      },
      wanderer: actor,
    };
  }
  if (ev.effectKind === "beam" && ev.beamTarget) {
    const lab = game.powerLab ?? createInitialPowerLabRuntime();
    const beamId = `coop-beam-${ev.actorId}-${ev.effectId ?? "main"}`;
    const filteredCues = lab.visualCues.filter((cue) => cue.id !== beamId);
    return {
      gameplay: {
        ...game,
        powerLab: {
          ...lab,
          visualCues: [
            ...filteredCues,
            {
              color: ev.color,
              durationSeconds: 0.16,
              id: beamId,
              kind: "beam",
              layer: "travel",
              origin: { ...ev.origin },
              progress: 0.6,
              radius: ev.beamWidth ?? 0.35,
              remainingSeconds: 0.16,
              target: { ...ev.beamTarget },
            },
          ],
        },
      },
      wanderer: actor,
    };
  }
  return { gameplay: game, wanderer: actor };
}

/** Guests: shows an enemy area attack and checks whether it hits us. */
function applyEnemyAoe(
  { actor, game, isHost, session }: CoopEventContext,
  ev: CoopEventOf<"enemy-aoe">,
): CoopEventResult {
  if (isHost) return { gameplay: game, wanderer: actor };
  let updatedGame = game;
  if (ev.shape === "circle") {
    updatedGame = {
      ...updatedGame,
      activeEffects: [
        ...updatedGame.activeEffects.slice(-48),
        {
          affinity: null,
          angle: 0,
          color: "#ef4444",
          durationSeconds: 0.34,
          id: `coop-eaoe-${ev.eventId}`,
          kind: "nova",
          origin: { ...ev.center },
          radius: ev.radius,
          remainingSeconds: 0.34,
        },
      ],
    };
  } else if (ev.beamEnd && updatedGame.powerLab) {
    updatedGame = {
      ...updatedGame,
      powerLab: {
        ...updatedGame.powerLab,
        visualCues: [
          ...updatedGame.powerLab.visualCues.slice(-24),
          {
            color: "#ef4444",
            durationSeconds: 0.22,
            id: `coop-ebeam-${ev.eventId}`,
            kind: "beam",
            layer: "travel",
            origin: { ...ev.center },
            progress: 0.85,
            radius: ev.radius,
            remainingSeconds: 0.22,
            target: { ...ev.beamEnd },
          },
        ],
      },
    };
  }
  if (
    updatedGame.runStatus !== "playing" ||
    actor.dodgeRemainingSeconds > 0 ||
    updatedGame.playerInvulnSeconds > 0
  ) {
    return { gameplay: updatedGame, wanderer: actor };
  }
  let hit = false;
  if (ev.shape === "circle") {
    const d = Math.hypot(
      actor.position.x - ev.center.x,
      actor.position.y - ev.center.y,
    );
    hit = d <= ev.radius + 0.38;
  } else if (ev.beamEnd) {
    const d = distToSegment(actor.position, ev.center, ev.beamEnd);
    hit = d <= ev.radius + 0.38;
  }
  if (!hit) {
    return { gameplay: updatedGame, wanderer: actor };
  }
  const reducedDmg = damageAfterArmor(ev.damage, updatedGame.stats.defense);
  const nextHp = Math.max(0, actor.health - reducedDmg);
  const hasLivingAlly = Object.values(session.remotePlayers).some(
    (p) => p.state.status === "alive",
  );
  let nextStatus: GameplayState["runStatus"] = updatedGame.runStatus;
  if (nextHp <= 0) {
    nextStatus = hasLivingAlly ? "downed" : "dead";
  }
  return {
    gameplay: {
      ...updatedGame,
      floatingTexts: [
        ...updatedGame.floatingTexts,
        {
          color: "#ef4444",
          durationSeconds: 0.75,
          emphasis: "player-hurt",
          id: `coop-aoe-hurt-${ev.eventId}`,
          point: { x: actor.position.x, y: actor.position.y + 0.4 },
          remainingSeconds: 0.75,
          text: `-${reducedDmg}`,
        },
      ],
      playerHurtFlashSeconds: 0.22,
      playerInvulnSeconds: 0.45,
      runStatus: nextStatus,
    },
    wanderer: {
      ...actor,
      health: nextHp,
    },
  };
}

/**
 * One handler per event kind. The mapped type makes a new kind fail to compile
 * until someone decides what peers should do with it.
 */
const COOP_EVENT_HANDLERS: {
  [Kind in WanderersCoopEvent["kind"]]: (
    context: CoopEventContext,
    event: CoopEventOf<Kind>,
  ) => CoopEventResult;
} = {
  "awaken-boss": awakenBoss,
  "damage-enemy": applyDamage,
  "enemy-action": keepState,
  "enemy-aoe": applyEnemyAoe,
  "enemy-killed": applyKill,
  "party-sound": keepState,
  "pickup-collected": applyPickupCollected,
  "pickup-dropped": applyPickupDropped,
  "player-revived": applyPlayerRevived,
  "revive-progress": applyReviveProgress,
  "tower-vote": keepState,
  "vfx-cast": showTeammateCast,
};

/**
 * Applies one event from another party member.
 * @param context - Local state, role and collision
 * @param event - Event that has not been processed before
 * @returns Updated gameplay and actor
 */
export function applySingleCoopEvent(
  context: CoopEventContext,
  event: WanderersCoopEvent,
): CoopEventResult {
  // Kinds from a newer client are ignored rather than breaking the frame.
  const handler = Object.hasOwn(COOP_EVENT_HANDLERS, event.kind)
    ? (COOP_EVENT_HANDLERS[event.kind] as (
        context: CoopEventContext,
        event: WanderersCoopEvent,
      ) => CoopEventResult)
    : keepState;
  return handler(context, event);
}

function reviveLocalPlayer(
  session: CoopWildsSession,
  game: GameplayState,
  actor: WandererState,
  eventId: string,
): { gameplay: GameplayState; wanderer: WandererState } {
  session.localReviveProgress = 0;
  const restoredHp = Math.max(
    1,
    Math.round(game.stats.maxHealth * REVIVE_RESTORE_HP_RATIO),
  );
  return {
    gameplay: {
      ...game,
      activeEffects: [
        ...game.activeEffects,
        {
          affinity: null,
          angle: 0,
          color: "#22c55e",
          durationSeconds: 0.45,
          id: `coop-rev-ring-${eventId}`,
          kind: "levelup",
          origin: { ...actor.position },
          radius: 1.8,
          remainingSeconds: 0.45,
        },
      ],
      floatingTexts: [
        ...game.floatingTexts,
        {
          color: "#22c55e",
          durationSeconds: 1.1,
          emphasis: "heavy",
          id: `coop-rev-txt-${eventId}`,
          point: { x: actor.position.x, y: actor.position.y + 0.6 },
          remainingSeconds: 1.1,
          text: "REVIVED!",
        },
      ],
      playerInvulnSeconds: 1.2,
      runStatus: "playing",
    },
    wanderer: {
      ...actor,
      health: restoredHp,
      maxHealth: game.stats.maxHealth,
    },
  };
}

function distToSegment(p: GridPoint, a: GridPoint, b: GridPoint): number {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const lenSq = abx * abx + aby * aby;
  if (lenSq <= 0.0001) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(
    0,
    Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby) / lenSq),
  );
  return Math.hypot(p.x - (a.x + abx * t), p.y - (a.y + aby * t));
}
