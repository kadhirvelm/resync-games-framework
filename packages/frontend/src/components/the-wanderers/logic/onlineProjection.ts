import type { WanderersDomainEvent } from "@resync-game-framework/api";
import { getWeaponIconSrc } from "../data/weaponVisualSet";
import type { WanderersClientWorldState } from "./coopMultiplayer";
import {
  type ActiveAttackEffect,
  createInitialGameplayState,
  type FloatingText,
  type GameplayState,
  type HotbarSlotIndex,
  type RunStatus,
  spawnDebugEnemy,
} from "./gameplayLoop";
import { createInitialPowerLabRuntime } from "./powerLab/dispatcher";
import { applyInitialStatusesToEnemyRuntime } from "./powerLab/simulationAdapter";
import type { PlayerProjectile } from "./rangedProjectiles";
import { type ExtendedStatusId, STATUS_CATALOG } from "./statusReactions";
import type { WandererState } from "./wandererSimulation";

const ONLINE_PROJECTILE_SPEED = 14.0;
const ONLINE_MELEE_RANGE = 2.8;
const ONLINE_NOVA_RADIUS = 3.8;
const MAX_COSMETIC_EFFECTS = 64;
const MAX_COSMETIC_PROJECTILES = 48;
const MAX_FLOATING_TEXTS = 48;

/** Canonical server slot identifiers accepted by `submitCastSlot`. */
export type OnlineServerCastSlot =
  0 | 1 | 2 | "basic-melee" | "basic-ranged" | "ink-nova";

/** Unified online co-op hotbar descriptor shared across HUD, mouse, and keyboard. */
export interface OnlineHotbarSlotSpec {
  color: string;
  description: string;
  iconUrl?: string;
  manaCost: number;
  name: string;
  serverSlot: OnlineServerCastSlot;
  shortCode: string;
}

/**
 * Authoritative 4-slot co-op hotbar mapping (`LMB`, `RMB`, `Q`, `E`):
 * - `LMB`: Punch (`"basic-melee"`, 0 MP, uses hand-drawn fist icon)
 * - `RMB`: Tide Bolt (`0`, Wet primer, 8 MP)
 * - `Q`: Storm Bolt (`1`, Shock detonator, 8 MP)
 * - `E`: Stormwake Triad (`2`, 3 homing Wet+Shock bolts, 15 MP)
 */
export const ONLINE_HOTBAR_SLOTS: Record<
  HotbarSlotIndex,
  OnlineHotbarSlotSpec
> = {
  0: {
    color: "#3b82f6",
    description: "Close-range brawler punch (0 MP)",
    iconUrl: getWeaponIconSrc("punch"),
    manaCost: 0,
    name: "Punch",
    serverSlot: "basic-melee",
    shortCode: "PUN",
  },
  1: {
    color: "#38bdf8",
    description: "Soaking water bolt that primes Wet (8 MP)",
    manaCost: 8,
    name: "Tide Bolt",
    serverSlot: 0,
    shortCode: "WET",
  },
  2: {
    color: "#facc15",
    description: "Lightning bolt that applies Shock & triggers Conduct (8 MP)",
    manaCost: 8,
    name: "Storm Bolt",
    serverSlot: 1,
    shortCode: "SHK",
  },
  3: {
    color: "#a855f7",
    description: "3 homing bolts applying Wet + Shock (15 MP)",
    manaCost: 15,
    name: "Stormwake Triad",
    serverSlot: 2,
    shortCode: "TRI",
  },
};

/** Create an empty rendering surface for a server-owned encounter; never run solo combat against it. */
export function onlineScene(): GameplayState {
  const base = createInitialGameplayState();
  return {
    ...base,
    boostPickups: [],
    enemies: [],
    foragePickups: [],
    gemPickups: [],
    itemPickups: [],
    toast: null,
    weaponPickups: [],
  };
}

/** Reconcile an accepted frame without treating a local input prediction as damage or a revive. */
export function projectOnlineFrame(
  net: WanderersClientWorldState,
  game: GameplayState,
  actor: WandererState,
) {
  const room = net.roomState;
  const player = room?.members[net.localPlayerId];
  if (!room?.runId || !player) return;
  let runStatus: RunStatus = "playing";
  if (room.phase === "victory") runStatus = "victory";
  else if (room.phase === "wiped") runStatus = "dead";
  else if (player.status === "downed") runStatus = "downed";
  const byId = new Map(game.enemies.map((e) => [e.id, e]));
  let lab = createInitialPowerLabRuntime();
  const enemies = room.enemies.flatMap((e) => {
    const prev = byId.get(e.id);
    const template =
      prev ??
      spawnDebugEnemy({ ...game, enemies: [] }, e.kind, e.position, e.isAlpha)
        .enemies[0];
    if (!template) return [];
    const statuses = e.statuses
      .map((s) => s.id)
      .filter((id): id is ExtendedStatusId =>
        Object.hasOwn(STATUS_CATALOG, id),
      );
    if (statuses.length)
      lab = applyInitialStatusesToEnemyRuntime(lab, e.id, statuses);
    return [
      {
        ...template,
        health: e.health,
        hitFlashSeconds:
          prev && prev.health > e.health ? 0.2 : (prev?.hitFlashSeconds ?? 0),
        id: e.id,
        maxHealth: e.maxHealth,
        position: e.position,
      },
    ];
  });
  const defeatedEncounterIds = new Set(game.defeatedEncounterIds ?? []);
  for (const id of room.defeatedEnemyIds) {
    const prev = byId.get(id);
    if (prev?.encounterId) defeatedEncounterIds.add(prev.encounterId);
  }
  const gameplay: GameplayState = {
    ...game,
    defeatedEncounterIds: [...defeatedEncounterIds],
    enemies,
    level: player.level,
    powerLab: lab,
    runStats: {
      ...game.runStats,
      bossDefeated: room.phase === "victory",
      enemiesDefeated: room.defeatedEnemyIds.length,
    },
    runStatus,
    stats: {
      ...game.stats,
      maxHealth: player.maxHealth,
      maxMana: player.maxMana,
    },
  };
  const wanderer: WandererState = {
    ...actor,
    facing: net.predictedLocalFacing,
    health: player.health,
    mana: player.mana,
    maxHealth: player.maxHealth,
    maxMana: player.maxMana,
    position: net.predictedLocalPosition,
  };
  return { gameplay, wanderer };
}

/**
 * Translates authoritative server domain events into client-only visual feedback
 * (hand-drawn punch slashes, nova rings, traveling bolts, hit sparks, floating
 * damage/reaction numbers, and local hurt flash) without mutating authoritative HP.
 * @param game - Current projected online gameplay state
 * @param events - Ordered domain events from the server delta
 * @param localPlayerId - Local player's actor ID
 * @returns Updated gameplay state with cosmetic VFX queued
 */
export function applyOnlineDomainEvents(
  game: GameplayState,
  events: readonly WanderersDomainEvent[],
  localPlayerId: string,
): GameplayState {
  if (events.length === 0) return game;

  const activeEffects: ActiveAttackEffect[] = [...game.activeEffects];
  const floatingTexts: FloatingText[] = [...game.floatingTexts];
  let playerProjectiles: PlayerProjectile[] = [...game.playerProjectiles];
  let playerHurtFlashSeconds = game.playerHurtFlashSeconds;

  const existingEffectIds = new Set(activeEffects.map((e) => e.id));
  const existingTextIds = new Set(floatingTexts.map((t) => t.id));
  const existingProjIds = new Set(playerProjectiles.map((p) => p.id));

  const castMeta = new Map<
    string,
    { color: string; homing: boolean; range: number }
  >();

  for (const ev of events) {
    if (ev.kind === "ability-cast") {
      const slotTag = ev.tags.find(
        (t) =>
          t.startsWith("slot-") ||
          t === "basic-melee" ||
          t === "basic-ranged" ||
          t === "ink-nova",
      );
      let color = "#60a5fa";
      let homing = false;
      let range = 9.0;
      if (slotTag === "slot-0") {
        color = "#38bdf8";
      } else if (slotTag === "slot-1") {
        color = "#facc15";
      } else if (slotTag === "slot-2") {
        color = "#a855f7";
        homing = true;
        range = 8.5;
      } else if (slotTag === "ink-nova") {
        color = "#a855f7";
      }
      castMeta.set(ev.castId, { color, homing, range });

      const effectId = `net-cast-${ev.eventId}`;
      if (!existingEffectIds.has(effectId)) {
        const aimAngle = ev.aim ? Math.atan2(ev.aim.y, ev.aim.x) : 0;
        if (ev.tags.includes("melee")) {
          activeEffects.push({
            affinity: null,
            angle: aimAngle,
            color: "#3b82f6",
            durationSeconds: 0.24,
            id: effectId,
            kind: "slash",
            origin: { ...ev.origin },
            radius: ONLINE_MELEE_RANGE,
            remainingSeconds: 0.24,
            sweepDirection: 1,
            weaponKind: "punch",
          });
          existingEffectIds.add(effectId);
        } else if (ev.tags.includes("area")) {
          activeEffects.push({
            affinity: null,
            angle: aimAngle,
            color,
            durationSeconds: 0.3,
            id: effectId,
            kind: "nova",
            origin: { ...ev.origin },
            radius: ONLINE_NOVA_RADIUS,
            remainingSeconds: 0.3,
          });
          existingEffectIds.add(effectId);
        }
      }
      continue;
    }

    if (ev.kind === "projectile-spawned") {
      const projId = `net-proj-${ev.eventId}`;
      if (existingProjIds.has(projId)) continue;
      const meta = castMeta.get(ev.castId) ?? {
        color: "#38bdf8",
        homing: false,
        range: 9.0,
      };
      const aimX = ev.aim?.x ?? 1;
      const aimY = ev.aim?.y ?? 0;
      const angle = Math.atan2(aimY, aimX);
      playerProjectiles.push({
        affinity: null,
        angle,
        baseSpeed: ONLINE_PROJECTILE_SPEED,
        boomerang: null,
        castId: ev.castId,
        chain: null,
        chainRemaining: 0,
        chargeRatio: 0,
        color: meta.color,
        damage: 0,
        distanceTraveled: 0,
        elapsedSeconds: 0,
        hitCooldowns: {},
        hitEnemyIds: [],
        homing: meta.homing ? { acquireRadius: 9, turnRateRadPerSec: 8 } : null,
        id: projId,
        isSplitChild: false,
        maxLifetimeSeconds: 1.5,
        maxRange: meta.range,
        orbit: null,
        orbitAngle: 0,
        ownerActorId: ev.actorId,
        phase: "outbound",
        pierceRemaining: 0,
        position: { ...ev.origin },
        radius: 0.36,
        recall: null,
        speed: ONLINE_PROJECTILE_SPEED,
        split: null,
        trail: [{ ...ev.origin }],
        velocity: {
          x: Math.cos(angle) * ONLINE_PROJECTILE_SPEED,
          y: Math.sin(angle) * ONLINE_PROJECTILE_SPEED,
        },
      });
      existingProjIds.add(projId);
      continue;
    }

    if (ev.kind === "projectile-impact") {
      let bestIdx = -1;
      let bestDist = Number.POSITIVE_INFINITY;
      playerProjectiles.forEach((proj, idx) => {
        if (proj.castId !== ev.castId) return;
        const d = Math.hypot(
          proj.position.x - ev.origin.x,
          proj.position.y - ev.origin.y,
        );
        if (d < bestDist) {
          bestDist = d;
          bestIdx = idx;
        }
      });
      if (bestIdx >= 0) {
        playerProjectiles = playerProjectiles.filter(
          (_, idx) => idx !== bestIdx,
        );
      }
      continue;
    }

    if (ev.kind === "damage-dealt" && (ev.damage ?? 0) > 0) {
      const textId = `net-dmg-${ev.eventId}`;
      const sparkId = `net-spark-${ev.eventId}`;
      const dmg = Math.max(1, Math.round(ev.damage ?? 0));
      const isPlayerHurt = ev.team === "enemy";
      if (isPlayerHurt && ev.targetId === localPlayerId) {
        playerHurtFlashSeconds = 0.22;
      }
      if (!existingTextIds.has(textId)) {
        let color = "#fffaf0";
        let emphasis: FloatingText["emphasis"] = "normal";
        let text = `${dmg}`;
        if (isPlayerHurt) {
          color = "#ef4444";
          emphasis = "player-hurt";
          text = `-${dmg}`;
        } else if (ev.isCrit) {
          color = "#facc15";
          emphasis = "heavy";
          text = `${dmg}!`;
        }
        floatingTexts.push({
          color,
          durationSeconds: 0.75,
          emphasis,
          id: textId,
          point: {
            x: ev.origin.x,
            y: ev.origin.y + 0.35,
          },
          remainingSeconds: 0.75,
          text,
        });
        existingTextIds.add(textId);
      }
      if (!existingEffectIds.has(sparkId)) {
        activeEffects.push({
          affinity: null,
          angle: 0,
          color: isPlayerHurt ? "#ef4444" : "#facc15",
          durationSeconds: 0.18,
          id: sparkId,
          kind: isPlayerHurt ? "player-hit" : "hit-spark",
          origin: { ...ev.origin },
          radius: 0.85,
          remainingSeconds: 0.18,
        });
        existingEffectIds.add(sparkId);
      }
      continue;
    }

    if (ev.kind === "reaction-triggered" && ev.reactionId) {
      const textId = `net-rxn-${ev.eventId}`;
      const ringId = `net-rxn-ring-${ev.eventId}`;
      if (!existingTextIds.has(textId)) {
        floatingTexts.push({
          color: "#38bdf8",
          durationSeconds: 0.95,
          emphasis: "heavy",
          id: textId,
          point: { x: ev.origin.x, y: ev.origin.y + 0.65 },
          remainingSeconds: 0.95,
          text: `${ev.reactionId.toUpperCase()}!`,
        });
        existingTextIds.add(textId);
      }
      if (!existingEffectIds.has(ringId)) {
        activeEffects.push({
          affinity: null,
          angle: 0,
          color: "#38bdf8",
          durationSeconds: 0.28,
          id: ringId,
          kind: "nova",
          origin: { ...ev.origin },
          radius: 2.2,
          remainingSeconds: 0.28,
        });
        existingEffectIds.add(ringId);
      }
      continue;
    }

    if (ev.kind === "enemy-killed") {
      const deathId = `net-kill-${ev.eventId}`;
      if (!existingEffectIds.has(deathId)) {
        activeEffects.push({
          affinity: null,
          angle: 0,
          color: "#ef4444",
          durationSeconds: 0.34,
          id: deathId,
          kind: "death",
          origin: { ...ev.origin },
          radius: 1.15,
          remainingSeconds: 0.34,
        });
        existingEffectIds.add(deathId);
      }
      continue;
    }

    if (ev.kind === "actor-revived") {
      const revTextId = `net-rev-txt-${ev.eventId}`;
      const revRingId = `net-rev-ring-${ev.eventId}`;
      if (!existingTextIds.has(revTextId)) {
        floatingTexts.push({
          color: "#22c55e",
          durationSeconds: 1.1,
          emphasis: "heavy",
          id: revTextId,
          point: { x: ev.origin.x, y: ev.origin.y + 0.6 },
          remainingSeconds: 1.1,
          text: "REVIVED!",
        });
        existingTextIds.add(revTextId);
      }
      if (!existingEffectIds.has(revRingId)) {
        activeEffects.push({
          affinity: null,
          angle: 0,
          color: "#22c55e",
          durationSeconds: 0.45,
          id: revRingId,
          kind: "levelup",
          origin: { ...ev.origin },
          radius: 1.8,
          remainingSeconds: 0.45,
        });
        existingEffectIds.add(revRingId);
      }
    }
  }

  return {
    ...game,
    activeEffects: activeEffects.slice(-MAX_COSMETIC_EFFECTS),
    floatingTexts: floatingTexts.slice(-MAX_FLOATING_TEXTS),
    playerHurtFlashSeconds,
    playerProjectiles: playerProjectiles.slice(-MAX_COSMETIC_PROJECTILES),
  };
}

/**
 * Advances purely cosmetic timers, floating damage numbers, and visual projectiles
 * during an authoritative online co-op session without running solo combat rules.
 * @param game - Current projected online gameplay state
 * @param dtSeconds - Frame delta in seconds
 * @returns Updated gameplay state with expired VFX pruned
 */
export function stepOnlineCosmetics(
  game: GameplayState,
  dtSeconds: number,
): GameplayState {
  if (dtSeconds <= 0) return game;

  const activeEffects = game.activeEffects
    .map((effect) => ({
      ...effect,
      remainingSeconds: effect.remainingSeconds - dtSeconds,
    }))
    .filter((effect) => effect.remainingSeconds > 0);

  const floatingTexts = game.floatingTexts
    .map((ft) => ({
      ...ft,
      point: { x: ft.point.x, y: ft.point.y + dtSeconds * 0.85 },
      remainingSeconds: ft.remainingSeconds - dtSeconds,
    }))
    .filter((ft) => ft.remainingSeconds > 0);

  const playerProjectiles = game.playerProjectiles
    .map((proj) => {
      let vx = proj.velocity.x;
      let vy = proj.velocity.y;
      let angle = proj.angle;
      if (proj.homing && game.enemies.length > 0) {
        let nearest = game.enemies[0];
        let bestDist = Number.POSITIVE_INFINITY;
        for (const enemy of game.enemies) {
          if (enemy.health <= 0) continue;
          const d = Math.hypot(
            enemy.position.x - proj.position.x,
            enemy.position.y - proj.position.y,
          );
          if (d < bestDist) {
            bestDist = d;
            nearest = enemy;
          }
        }
        if (nearest && bestDist <= proj.homing.acquireRadius) {
          const dx = nearest.position.x - proj.position.x;
          const dy = nearest.position.y - proj.position.y;
          const len = Math.hypot(dx, dy) || 1;
          vx = (dx / len) * proj.speed;
          vy = (dy / len) * proj.speed;
          angle = Math.atan2(vy, vx);
        }
      }
      const stepX = vx * dtSeconds;
      const stepY = vy * dtSeconds;
      const nextPos = {
        x: proj.position.x + stepX,
        y: proj.position.y + stepY,
      };
      const stepDist = Math.hypot(stepX, stepY);
      return {
        ...proj,
        angle,
        distanceTraveled: proj.distanceTraveled + stepDist,
        elapsedSeconds: proj.elapsedSeconds + dtSeconds,
        position: nextPos,
        trail: [...proj.trail.slice(-5), nextPos],
        velocity: { x: vx, y: vy },
      };
    })
    .filter(
      (proj) =>
        proj.elapsedSeconds < proj.maxLifetimeSeconds &&
        proj.distanceTraveled < proj.maxRange,
    );

  const hasFlashingEnemy = game.enemies.some((e) => e.hitFlashSeconds > 0);
  const enemies = hasFlashingEnemy
    ? game.enemies.map((e) =>
        e.hitFlashSeconds > 0
          ? {
              ...e,
              hitFlashSeconds: Math.max(0, e.hitFlashSeconds - dtSeconds),
            }
          : e,
      )
    : game.enemies;

  return {
    ...game,
    activeEffects,
    enemies,
    floatingTexts,
    playerHurtFlashSeconds: Math.max(
      0,
      game.playerHurtFlashSeconds - dtSeconds,
    ),
    playerProjectiles,
  };
}
