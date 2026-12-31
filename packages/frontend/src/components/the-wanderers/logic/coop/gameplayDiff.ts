/** @file Turns local gameplay changes into events for the party. */

import {
  type WanderersCoopDroppedPickup,
  type WanderersCoopEvent,
} from "@resync-game-framework/api";
import { type GameplayState, isBossDormant } from "../gameplayLoop";
import { type GridPoint } from "../wandererSimulation";
import { enemyKillXp } from "../wildsRun";
import {
  type CoopWildsSession,
  nextCoopEventId,
  queueLocalEvent,
} from "./session";
import { isSnapshotProjectile } from "./visuals";

/** Instant enemy attack recorded while the host simulated a frame. */
export interface CapturedEnemyAoe {
  beamEnd?: GridPoint;
  center: GridPoint;
  damage: number;
  radius: number;
  shape: "beam" | "circle";
}

/**
 * Captures outbound co-op events by diffing `prevGame` -> `nextGame` around
 * any local input or frame step (damage dealt, kills, boss awakening, pickups
 * collected/dropped, and weapon/beam/projectile VFX).
 * @param session - Active co-op session (mutates `queuedEvents` & tracking sets)
 * @param prevGame - Gameplay state before the local step/action
 * @param nextGame - Gameplay state after the local step/action
 * @param options - Role (`isHost`), current timestamp, and optional captured enemy AoEs
 */
export function captureCoopGameplayDiff(
  session: CoopWildsSession,
  prevGame: GameplayState,
  nextGame: GameplayState,
  options: {
    capturedEnemyAoes?: readonly CapturedEnemyAoe[];
    isHost: boolean;
    nowMs?: number;
  },
): void {
  if (prevGame === nextGame && !options.capturedEnemyAoes?.length) {
    return;
  }

  diffEnemies(session, prevGame, nextGame, options.isHost);
  diffTakenPickups(session, prevGame, nextGame);
  diffDroppedPickups(session, prevGame, nextGame);
  diffAttackVisuals(session, prevGame, nextGame, options.nowMs ?? Date.now());
  queueEnemyAoes(session, options.capturedEnemyAoes ?? []);
}

/** Reports hits, kills and boss wake-ups. Guests report hits; only the host confirms kills. */
function diffEnemies(
  session: CoopWildsSession,
  prevGame: GameplayState,
  nextGame: GameplayState,
  isHost: boolean,
): void {
  if (prevGame.enemies !== nextGame.enemies) {
    const nextEnemyById = new Map(nextGame.enemies.map((e) => [e.id, e]));

    for (const prevEnemy of prevGame.enemies) {
      const nextEnemy = nextEnemyById.get(prevEnemy.id);
      if (!isHost) {
        const nextHp = nextEnemy ? nextEnemy.health : 0;
        const dmg = Math.round(prevEnemy.health - nextHp);
        if (dmg > 0) {
          const seq = session.nextSeq;
          session.nextSeq += 1;
          session.pendingClientDamage.push({
            damage: dmg,
            enemyId: prevEnemy.id,
            seq,
          });
          if (nextHp <= 0) {
            // Only the host confirms deaths; keep the enemy so it can return if
            // the host disagrees (boss rebirth, healing, or a lost hit).
            session.creditedEnemyKills.add(prevEnemy.id);
            session.locallyKilledEnemies.set(prevEnemy.id, prevEnemy);
          }
          let knockbackDir: GridPoint | undefined;
          let knockbackDist: number | undefined;
          if (nextEnemy) {
            const kdx = nextEnemy.position.x - prevEnemy.position.x;
            const kdy = nextEnemy.position.y - prevEnemy.position.y;
            const kd = Math.hypot(kdx, kdy);
            if (kd > 0.05) {
              knockbackDir = { x: kdx / kd, y: kdy / kd };
              knockbackDist = Math.min(3.5, kd);
            }
          }
          const ev: WanderersCoopEvent = {
            attackerId: session.localPlayerId,
            bleedDps:
              nextEnemy &&
              nextEnemy.bleedRemainingSeconds > prevEnemy.bleedRemainingSeconds
                ? nextEnemy.bleedDamagePerSecond
                : undefined,
            bleedSeconds:
              nextEnemy &&
              nextEnemy.bleedRemainingSeconds > prevEnemy.bleedRemainingSeconds
                ? nextEnemy.bleedRemainingSeconds
                : undefined,
            burnDps:
              nextEnemy &&
              nextEnemy.burnRemainingSeconds > prevEnemy.burnRemainingSeconds
                ? nextEnemy.burnDamagePerSecond
                : undefined,
            burnSeconds:
              nextEnemy &&
              nextEnemy.burnRemainingSeconds > prevEnemy.burnRemainingSeconds
                ? nextEnemy.burnRemainingSeconds
                : undefined,
            chillSeconds:
              nextEnemy &&
              nextEnemy.chillRemainingSeconds > prevEnemy.chillRemainingSeconds
                ? nextEnemy.chillRemainingSeconds
                : undefined,
            damage: dmg,
            enemyId: prevEnemy.id,
            eventId: nextCoopEventId(session, "dmg"),
            kind: "damage-enemy",
            knockbackDir,
            knockbackDist,
            poisonDps:
              nextEnemy &&
              nextEnemy.poisonRemainingSeconds >
                prevEnemy.poisonRemainingSeconds
                ? nextEnemy.poisonDamagePerSecond
                : undefined,
            poisonSeconds:
              nextEnemy &&
              nextEnemy.poisonRemainingSeconds >
                prevEnemy.poisonRemainingSeconds
                ? nextEnemy.poisonRemainingSeconds
                : undefined,
            poisonStacks:
              nextEnemy && nextEnemy.poisonStacks > prevEnemy.poisonStacks
                ? nextEnemy.poisonStacks
                : undefined,
            seq,
            stunSeconds:
              nextEnemy &&
              nextEnemy.stunRemainingSeconds > prevEnemy.stunRemainingSeconds
                ? nextEnemy.stunRemainingSeconds
                : undefined,
          };
          queueLocalEvent(session, ev);
        }
        if (
          isBossDormant(prevEnemy) &&
          nextEnemy &&
          !isBossDormant(nextEnemy)
        ) {
          const ev: WanderersCoopEvent = {
            actorId: session.localPlayerId,
            enemyId: prevEnemy.id,
            eventId: nextCoopEventId(session, "awaken"),
            kind: "awaken-boss",
          };
          queueLocalEvent(session, ev);
        }
      } else if (!nextEnemy) {
        // Host authoritative kill -> share XP and death burst with all peers!
        session.creditedEnemyKills.add(prevEnemy.id);
        session.defeatedEnemyIds.add(prevEnemy.id);
        const xpReward = enemyKillXp(prevEnemy);
        const ev: WanderersCoopEvent = {
          ...(prevEnemy.encounterId
            ? { encounterId: prevEnemy.encounterId }
            : {}),
          enemyId: prevEnemy.id,
          eventId: nextCoopEventId(session, "kill"),
          isAlpha: Boolean(prevEnemy.isAlpha),
          isBoss: Boolean(prevEnemy.isBoss),
          killerId: session.localPlayerId,
          kind: "enemy-killed",
          position: { ...prevEnemy.position },
          xpReward,
        };
        queueLocalEvent(session, ev);
      }
    }
  }
}

/** Reports pickups the local player took. */
function diffTakenPickups(
  session: CoopWildsSession,
  prevGame: GameplayState,
  nextGame: GameplayState,
): void {
  if (prevGame.itemPickups !== nextGame.itemPickups) {
    diffCollectedPickups(
      session,
      prevGame.itemPickups,
      nextGame.itemPickups,
      "item",
    );
  }
  if (prevGame.boostPickups !== nextGame.boostPickups) {
    diffCollectedPickups(
      session,
      prevGame.boostPickups,
      nextGame.boostPickups,
      "boost",
    );
  }
  if (prevGame.foragePickups !== nextGame.foragePickups) {
    diffCollectedPickups(
      session,
      prevGame.foragePickups,
      nextGame.foragePickups,
      "forage",
    );
  }
  if (prevGame.lootPickups !== nextGame.lootPickups) {
    diffCollectedPickups(
      session,
      prevGame.lootPickups ?? [],
      nextGame.lootPickups ?? [],
      "loot",
    );
  }
  if (prevGame.weaponPickups !== nextGame.weaponPickups) {
    diffCollectedPickups(
      session,
      prevGame.weaponPickups ?? [],
      nextGame.weaponPickups ?? [],
      "weapon",
    );
  }
  if (prevGame.gemPickups !== nextGame.gemPickups) {
    diffCollectedPickups(
      session,
      prevGame.gemPickups ?? [],
      nextGame.gemPickups ?? [],
      "gem",
    );
  }
}

/** Reports gear, relics and loot that appeared on the ground. */
function diffDroppedPickups(
  session: CoopWildsSession,
  prevGame: GameplayState,
  nextGame: GameplayState,
): void {
  if (
    prevGame.weaponPickups !== nextGame.weaponPickups &&
    (nextGame.weaponPickups?.length ?? 0) > 0
  ) {
    const prevWpnIds = new Set((prevGame.weaponPickups ?? []).map((p) => p.id));
    for (const wpn of nextGame.weaponPickups ?? []) {
      if (!prevWpnIds.has(wpn.id) && !session.droppedPickups.has(wpn.id)) {
        const drop: WanderersCoopDroppedPickup = {
          baseId: wpn.baseId,
          pickupId: wpn.id,
          pickupKind: "weapon",
          point: { ...wpn.point },
          preInstalledGemIds: wpn.preInstalledGemIds
            ? [...wpn.preInstalledGemIds]
            : undefined,
        };
        session.droppedPickups.set(wpn.id, drop);
        const ev: WanderersCoopEvent = {
          actorId: session.localPlayerId,
          drop,
          eventId: nextCoopEventId(session, "drop-wpn"),
          kind: "pickup-dropped",
        };
        queueLocalEvent(session, ev);
      }
    }
  }

  if (
    prevGame.gemPickups !== nextGame.gemPickups &&
    (nextGame.gemPickups?.length ?? 0) > 0
  ) {
    const prevGemIds = new Set((prevGame.gemPickups ?? []).map((p) => p.id));
    for (const gem of nextGame.gemPickups ?? []) {
      if (!prevGemIds.has(gem.id) && !session.droppedPickups.has(gem.id)) {
        const drop: WanderersCoopDroppedPickup = {
          gemId: gem.gemId,
          pickupId: gem.id,
          pickupKind: "gem",
          point: { ...gem.point },
        };
        session.droppedPickups.set(gem.id, drop);
        const ev: WanderersCoopEvent = {
          actorId: session.localPlayerId,
          drop,
          eventId: nextCoopEventId(session, "drop-gem"),
          kind: "pickup-dropped",
        };
        queueLocalEvent(session, ev);
      }
    }
  }

  if (
    prevGame.itemPickups !== nextGame.itemPickups &&
    nextGame.itemPickups.length > 0
  ) {
    const prevItemIds = new Set(prevGame.itemPickups.map((p) => p.id));
    for (const itemPickup of nextGame.itemPickups) {
      const isPlayerDrop =
        itemPickup.id.startsWith("dropped-item-") ||
        itemPickup.id.startsWith("dropped-passive-");
      if (
        isPlayerDrop &&
        !prevItemIds.has(itemPickup.id) &&
        !session.droppedPickups.has(itemPickup.id)
      ) {
        const passiveIds = itemPickup.onPickup?.passives?.map((p) => p.id);
        const drop: WanderersCoopDroppedPickup = {
          itemPayload: {
            attackBonus: itemPickup.item.attackBonus,
            color: itemPickup.item.color,
            description: itemPickup.item.description,
            flavor: itemPickup.item.flavor,
            id: itemPickup.item.id,
            maxHealthBonus: itemPickup.item.maxHealthBonus,
            moveSpeedBonus: itemPickup.item.moveSpeedBonus,
            name: itemPickup.item.name,
            ...(passiveIds?.length ? { passiveIds } : {}),
            rarity: itemPickup.item.rarity,
            shortTag: itemPickup.item.shortTag,
            ...(itemPickup.item.wildsTrait
              ? { wildsTrait: itemPickup.item.wildsTrait }
              : {}),
          },
          pickupId: itemPickup.id,
          pickupKind: "item",
          point: { ...itemPickup.point },
        };
        session.droppedPickups.set(itemPickup.id, drop);
        const ev: WanderersCoopEvent = {
          actorId: session.localPlayerId,
          drop,
          eventId: nextCoopEventId(session, "drop-item"),
          kind: "pickup-dropped",
        };
        queueLocalEvent(session, ev);
      }
    }
  }

  if (
    prevGame.lootPickups !== nextGame.lootPickups &&
    (nextGame.lootPickups?.length ?? 0) > 0
  ) {
    const prevLootIds = new Set((prevGame.lootPickups ?? []).map((p) => p.id));
    for (const loot of nextGame.lootPickups ?? []) {
      if (!prevLootIds.has(loot.id) && !session.droppedPickups.has(loot.id)) {
        const drop: WanderersCoopDroppedPickup = {
          itemId: loot.definition.id,
          pickupId: loot.id,
          pickupKind: "loot",
          point: { ...loot.point },
          quantity: loot.quantity,
        };
        session.droppedPickups.set(loot.id, drop);
        const ev: WanderersCoopEvent = {
          actorId: session.localPlayerId,
          drop,
          eventId: nextCoopEventId(session, "drop-loot"),
          kind: "pickup-dropped",
        };
        queueLocalEvent(session, ev);
      }
    }
  }
}

/**
 * Diffs only local attack, shot and beam visuals (used in Haven Town where
 * combat/pickup sync is disabled so teammates still see casts).
 * @param session - Active co-op session
 * @param prevGame - Gameplay state before this frame
 * @param nextGame - Gameplay state after this frame
 * @param nowMs - Frame timestamp
 */
export function captureCoopVisualDiff(
  session: CoopWildsSession,
  prevGame: GameplayState,
  nextGame: GameplayState,
  nowMs = performance.now(),
): void {
  diffAttackVisuals(session, prevGame, nextGame, nowMs);
}

/** Reports the local player's attacks so teammates can see them. */
function diffAttackVisuals(
  session: CoopWildsSession,
  prevGame: GameplayState,
  nextGame: GameplayState,
  nowMs: number,
): void {
  if (
    prevGame.activeEffects !== nextGame.activeEffects &&
    nextGame.activeEffects.length > 0
  ) {
    const prevEffectIds = new Set(prevGame.activeEffects.map((e) => e.id));
    for (const eff of nextGame.activeEffects) {
      if (prevEffectIds.has(eff.id)) continue;
      if (eff.id.includes("coop-")) continue;
      if (eff.kind !== "slash" && eff.kind !== "nova") continue;
      const ev: WanderersCoopEvent = {
        actorId: session.localPlayerId,
        affinity: eff.affinity,
        angle: eff.angle,
        arc: eff.arc,
        color: eff.color,
        contracts: eff.contracts,
        durationSeconds: eff.durationSeconds,
        effectId: eff.id,
        effectKind: eff.kind,
        eventId: nextCoopEventId(session, "vfx"),
        kind: "vfx-cast",
        origin: { ...eff.origin },
        radius: eff.radius,
        singleSpriteScale: eff.singleSpriteScale,
        sweepDirection: eff.sweepDirection,
        variant: eff.variant,
        ...(eff.visualSourceKey === "player-ability" && eff.visualParticleSlot
          ? { visualSlot: eff.visualParticleSlot }
          : {}),
        weaponKind: eff.weaponKind,
      };
      queueLocalEvent(session, ev);
    }
  }

  if (
    prevGame.playerProjectiles !== nextGame.playerProjectiles &&
    nextGame.playerProjectiles.length > 0
  ) {
    const prevProjIds = new Set(prevGame.playerProjectiles.map((p) => p.id));
    for (const proj of nextGame.playerProjectiles) {
      if (prevProjIds.has(proj.id)) continue;
      if (proj.id.startsWith("coop-proj-")) continue;
      if (isSnapshotProjectile(proj)) continue;
      const ev: WanderersCoopEvent = {
        actorId: session.localPlayerId,
        affinity: proj.affinity,
        angle: proj.angle,
        color: proj.color,
        effectKind: "projectile",
        eventId: nextCoopEventId(session, "vfx-proj"),
        homing: Boolean(proj.homing),
        kind: "vfx-cast",
        origin: { ...proj.position },
        radius: proj.radius,
        range: proj.maxRange,
        speed: proj.speed,
        weaponKind: proj.weaponKind,
      };
      queueLocalEvent(session, ev);
    }
  }

  const nextVisualCues = nextGame.powerLab?.visualCues;
  if (nextVisualCues && nextVisualCues.length > 0) {
    const refreshBeams = nowMs - session.lastBeamVfxAtMs >= 90;
    const prevCueIds = new Set(
      (prevGame.powerLab?.visualCues ?? []).map((c) => c.id),
    );
    for (const cue of nextVisualCues) {
      if (cue.kind !== "beam" || !cue.target) continue;
      if (cue.id.startsWith("coop-beam-")) continue;
      if (prevCueIds.has(cue.id) && !refreshBeams) {
        continue;
      }
      session.lastBeamVfxAtMs = nowMs;
      const ev: WanderersCoopEvent = {
        actorId: session.localPlayerId,
        affinity: nextGame.affinityPath,
        angle: Math.atan2(
          cue.target.y - cue.origin.y,
          cue.target.x - cue.origin.x,
        ),
        beamTarget: { ...cue.target },
        beamWidth: cue.radius ?? 0.35,
        color: cue.color,
        effectId: cue.id,
        effectKind: "beam",
        eventId: nextCoopEventId(session, "vfx-beam"),
        kind: "vfx-cast",
        origin: { ...cue.origin },
        radius: cue.radius ?? 0.35,
      };
      queueLocalEvent(session, ev);
    }
  }
}

/** Reports the host's instant enemy attacks, which guests test against themselves. */
function queueEnemyAoes(
  session: CoopWildsSession,
  aoes: readonly CapturedEnemyAoe[],
): void {
  for (const aoe of aoes) {
    const ev: WanderersCoopEvent = {
      beamEnd: aoe.beamEnd ? { ...aoe.beamEnd } : undefined,
      center: { ...aoe.center },
      damage: aoe.damage,
      eventId: nextCoopEventId(session, "eaoe"),
      kind: "enemy-aoe",
      radius: aoe.radius,
      shape: aoe.shape,
    };
    queueLocalEvent(session, ev);
  }
}

/**
 * Returns true for boss-dropped weapons and gems (`boss-wpn-*` / `boss-gem-*`)
 * which stay instanced per player so every party member receives their own drop.
 * @param pickupId - World pickup identifier
 * @returns True when the drop is private/instanced per player
 */
export function isPerPlayerBossDrop(pickupId: string): boolean {
  return pickupId.startsWith("boss-wpn-") || pickupId.startsWith("boss-gem-");
}

function diffCollectedPickups(
  session: CoopWildsSession,
  prevList: ReadonlyArray<{
    definition?: { id: string };
    id: string;
    quantity?: number;
    unlockAbility?: unknown;
  }>,
  nextList: ReadonlyArray<{ id: string }>,
  pickupKind: "boost" | "forage" | "gem" | "item" | "loot" | "weapon",
): void {
  if (prevList.length === nextList.length) return;
  const nextIds = new Set(nextList.map((entry) => entry.id));
  for (const entry of prevList) {
    if (nextIds.has(entry.id) || session.collectedPickupIds.has(entry.id)) {
      continue;
    }
    // Boss-dropped weapons & gems stay instanced per player so every teammate
    // gets their own boss reward; normal scattered map weapons, gems, and
    // abilities are single-copy and broadcast `pickup-collected` to the party.
    if (isPerPlayerBossDrop(entry.id)) {
      session.locallyCollectedBossDropIds.add(entry.id);
      continue;
    }

    session.collectedPickupIds.add(entry.id);
    session.droppedPickups.delete(entry.id);
    const ev: WanderersCoopEvent = {
      collectorId: session.localPlayerId,
      eventId: nextCoopEventId(session, "pick"),
      itemId: entry.definition?.id,
      kind: "pickup-collected",
      pickupId: entry.id,
      pickupKind,
      quantity: entry.quantity,
    };
    queueLocalEvent(session, ev);
  }
}

/**
 * Records local actions taken since the last frame before network state is
 * applied. Input handlers change gameplay between frames, so resetting the
 * baseline without this would silently drop hits, kills, and pickups.
 * @param session - Active co-op session
 * @param game - Current local gameplay state
 * @param isHost - Whether the local player is currently the room host
 */
export function flushLocalGameplayDiff(
  session: CoopWildsSession,
  game: GameplayState,
  isHost: boolean,
): void {
  if (!session.lastObservedGameplay) return;
  captureCoopGameplayDiff(session, session.lastObservedGameplay, game, {
    isHost,
    nowMs: session.lastObservedAtMs,
  });
  session.lastObservedGameplay = game;
}
