/**
 * @file Combat feedback helpers (floating texts, Ink Shards, camera shake) and
 * boss lifecycle/visibility utilities extracted from `gameplayLoop.ts`.
 */

import { BOSS_INTRO_CUTSCENE_SECONDS } from "../bossIntroCutscene";
import {
  type CombatShard,
  type DiscoveryToast,
  type EnemyInstance,
  type FloatingText,
  type GameplayState,
} from "../gameplayTypes";
import { type GridPoint } from "../wandererSimulation";

/** Maximum retained floating combat text entries per frame. */
export const MAX_FLOATING_TEXTS = 28;

/** Maximum retained active attack visual effects per frame. */
export const MAX_ACTIVE_EFFECTS = 32;

/** Immediate HP restored whenever the player levels up. */
export const LEVEL_UP_HEAL_AMOUNT = 25;

/**
 * Duration (in seconds) of a zone-sealed boss's full entrance cutscene (camera pan-in,
 * roar animation with title slam, and pan-out). Bosses remain untouchable and nearby
 * players are protected & locked while this plays.
 */
export const BOSS_REVEAL_DURATION_SECONDS = BOSS_INTRO_CUTSCENE_SECONDS;

const COMBAT_SHARD_COLOR = "#38bdf8";
const COMBAT_SHARD_LIFETIME_SECONDS = 7.5;
const COMBAT_SHARD_MAGNET_RADIUS = 3.4;
const COMBAT_SHARD_COLLECT_RADIUS = 0.85;

/**
 * Returns `true` when defeating `enemy` should end the run with region victory.
 * - Built-in Meadow Golem (`isBoss && !bossConstruct && victoryPolicy === undefined`): `true`.
 * - Custom bosses with `victoryPolicy === "region-victory"`: `true`.
 * - Custom bosses with `victoryPolicy === "encounter-reward"`: `false`.
 * - Boss Lab sandbox constructs (`bossConstruct && victoryPolicy === undefined`): `false`.
 * @param enemy - Enemy instance to evaluate
 * @returns `true` if defeating this boss triggers region victory
 */
export function isRegionVictoryBoss(
  enemy: Pick<EnemyInstance, "bossConstruct" | "isBoss" | "victoryPolicy">,
): boolean {
  if (!enemy.isBoss) return false;
  if (enemy.victoryPolicy === "encounter-reward") return false;
  if (enemy.victoryPolicy === "region-victory") return true;
  return !enemy.bossConstruct;
}

/**
 * Returns `true` while a boss is sealed inside its arena zone waiting for the
 * player to wander inside and awaken it. Damaged or already-telegraphing bosses
 * (including debug/test setups) are never treated as dormant.
 * @param enemy - Enemy instance to inspect
 * @returns `true` if the boss is dormant inside its arena zone
 */
export function isBossDormant(
  enemy: Pick<
    EnemyInstance,
    | "bossActivated"
    | "bossZoneRadius"
    | "health"
    | "isBoss"
    | "maxHealth"
    | "telegraphRemainingSeconds"
  >,
): boolean {
  if (!enemy.isBoss) return false;
  if (!enemy.bossZoneRadius || enemy.bossZoneRadius <= 0) return false;
  if (enemy.bossActivated) return false;
  if (enemy.health < enemy.maxHealth) return false;
  if (enemy.telegraphRemainingSeconds > 0) return false;
  return true;
}

/**
 * Records a defeated boss outcome: appends `encounterId` to `defeatedEncounterIds`
 * once, awards an encounter-reward toast without ending the run when
 * `victoryPolicy === "encounter-reward"`, and sets `bossDefeated = true` only
 * for region-victory bosses (including the built-in Meadow Golem).
 * @param enemy - Defeated enemy instance
 * @param defeatedEncounterIds - Mutable list of defeated encounter IDs
 * @param alreadyBossDefeated - Whether region victory was already achieved
 * @returns Updated defeat flags and optional discovery toast
 */
export function recordDefeatedBossOutcome(
  enemy: EnemyInstance,
  defeatedEncounterIds: string[],
  alreadyBossDefeated: boolean,
): {
  alreadyAwardedEncounter: boolean;
  bossDefeated: boolean;
  toast: DiscoveryToast | null;
} {
  let bossDefeated = alreadyBossDefeated;
  let toast: DiscoveryToast | null = null;
  let alreadyAwardedEncounter = false;
  if (!enemy.isBoss) {
    return { alreadyAwardedEncounter, bossDefeated, toast };
  }
  const regionVictory = isRegionVictoryBoss(enemy);
  if (enemy.encounterId) {
    if (defeatedEncounterIds.includes(enemy.encounterId)) {
      alreadyAwardedEncounter = true;
    } else {
      defeatedEncounterIds.push(enemy.encounterId);
      if (!regionVictory) {
        let body = enemy.encounterRewardId
          ? `Defeated ${enemy.name} and claimed ${enemy.encounterRewardId}!`
          : `Defeated ${enemy.name} and claimed the encounter reward!`;
        let title = `${enemy.name} Defeated!`;
        if (enemy.encounterId === "boss-meadow-golem") {
          body =
            "The ascending stairs are unsealed — climb higher to Floor 2 · Frostspire Reach (Lv. 10–20)!";
          title = `${enemy.name} Defeated · Floor 2 Stairs Unsealed!`;
        } else if (enemy.encounterId === "boss-frost-colossus") {
          body =
            "The ascending stairs are unsealed — climb higher to Floor 3 · Ember Caldera (Lv. 20–30)!";
          title = `${enemy.name} Defeated · Floor 3 Stairs Unsealed!`;
        } else if (enemy.encounterId === "boss-ember-wyrm") {
          body =
            "The Summit stairs are unsealed — climb to Floor 4 · Astral Threshold and face the Astral Archon!";
          title = `${enemy.name} Defeated · Summit Stairs Unsealed!`;
        }
        toast = {
          accentColor: enemy.bossConstruct?.accentColor ?? "#22c55e",
          body,
          remainingSeconds: 6,
          title,
        };
      }
    }
  }
  if (regionVictory && !bossDefeated) {
    bossDefeated = true;
    const isBuiltInGolem = !enemy.bossConstruct && enemy.kind === "meadow-boss";
    toast = {
      accentColor: "#22c55e",
      body: isBuiltInGolem
        ? "You felled the Mossroot Golem and cleared Floor 1 of the Tower!"
        : `You felled ${enemy.name} and ascended to the Tower Summit! Climb the final stairs to the Return Gate.`,
      remainingSeconds: 6,
      title: "Tower Summit Conquered!",
    };
  }
  return { alreadyAwardedEncounter, bossDefeated, toast };
}

/**
 * Evaluates authored `bossPhases` HP thresholds strictly ONCE per phase,
 * emitting a floating banner and toast when a boss crosses into a new phase.
 * @param enemy - Boss instance
 * @param currentHealth - Post-damage health value
 * @param floatingTexts - Mutable floating text buffer
 * @param nextIdRef - Mutable effect ID counter
 * @returns Optional banner toast and updated triggered phase ID list
 */
export function stepCustomBossPhases(
  enemy: EnemyInstance,
  currentHealth: number,
  floatingTexts: FloatingText[],
  nextIdRef: { value: number },
): {
  bannerToast: DiscoveryToast | null;
  triggeredPhaseIds: string[];
} {
  const existing = enemy.triggeredPhaseIds ? [...enemy.triggeredPhaseIds] : [];
  if (!enemy.bossPhases || enemy.bossPhases.length === 0) {
    return { bannerToast: null, triggeredPhaseIds: existing };
  }
  const hpRatio = currentHealth / Math.max(1, enemy.maxHealth);
  let bannerToast: DiscoveryToast | null = null;
  const ordered = [...enemy.bossPhases].sort(
    (a, b) => b.hpThresholdRatio - a.hpThresholdRatio,
  );
  for (const phase of ordered) {
    if (phase.hpThresholdRatio >= 1) continue;
    if (hpRatio > phase.hpThresholdRatio) continue;
    if (existing.includes(phase.id)) continue;
    existing.push(phase.id);
    pushFloatingText(
      floatingTexts,
      nextIdRef,
      { x: enemy.position.x, y: enemy.position.y + 0.85 },
      phase.name.toUpperCase(),
      enemy.bossConstruct?.accentColor ?? "#f59e0b",
      "heavy",
    );
    bannerToast = {
      accentColor: enemy.bossConstruct?.accentColor ?? "#f59e0b",
      body: `${enemy.name} entered ${phase.name}!`,
      remainingSeconds: 3.2,
      title: `${enemy.name} · ${phase.name}`,
    };
  }
  return { bannerToast, triggeredPhaseIds: existing };
}

function getBossRuntimeStatusSuffix(
  bossRuntime: NonNullable<EnemyInstance["bossRuntime"]>,
): string {
  if (bossRuntime.pylonEnemyIds.length > 0) {
    return " · SHIELDED (BREAK PYLONS)";
  }
  if (bossRuntime.vulnerableRemainingSeconds > 0) {
    return " · VULNERABLE!";
  }
  return "";
}

/**
 * Returns the closest active boss within HUD display range (or already damaged)
 * so the top-center Boss HP bar can render cleanly.
 * @param gameplay - Current gameplay state
 * @param playerPos - Current player world position
 * @returns Boss enemy instance when within display range, otherwise `null`
 */
export function getVisibleBoss(
  gameplay: GameplayState,
  playerPos: GridPoint,
): EnemyInstance | null {
  let bestBoss: EnemyInstance | null = null;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const enemy of gameplay.enemies) {
    if (!enemy.isBoss) continue;
    if (isBossDormant(enemy)) continue;
    const dist = Math.hypot(
      enemy.position.x - playerPos.x,
      enemy.position.y - playerPos.y,
    );
    const visibleRange = enemy.triggerRadius ?? (enemy.bossConstruct ? 15 : 11);
    if (dist > visibleRange && enemy.health >= enemy.maxHealth) continue;
    if (dist < bestDist) {
      bestDist = dist;
      bestBoss = enemy;
    }
  }
  if (!bestBoss) return null;
  if (bestBoss.bossConstruct && bestBoss.bossRuntime) {
    const suffix = getBossRuntimeStatusSuffix(bestBoss.bossRuntime);
    return {
      ...bestBoss,
      name: `${bestBoss.name}${suffix}`,
    };
  }
  return bestBoss;
}

/**
 * Appends a floating text and increments the id counter on a mutable draft,
 * enforcing a strict frame-budget cap so heavy combat bursts never stall GC.
 * @param texts - Mutable floating text buffer
 * @param nextIdRef - Mutable effect ID counter
 * @param point - World coordinate for the floating text anchor
 * @param text - Display string
 * @param color - CSS hex color
 * @param emphasis - Visual emphasis style
 */
export function pushFloatingText(
  texts: FloatingText[],
  nextIdRef: { value: number },
  point: GridPoint,
  text: string,
  color: string,
  emphasis: FloatingText["emphasis"] = "normal",
): void {
  const durationSeconds = emphasis === "player-hurt" ? 0.8 : 0.7;
  texts.push({
    color,
    durationSeconds,
    emphasis,
    id: `ft-${nextIdRef.value}`,
    point: { x: point.x, y: point.y + 0.55 },
    remainingSeconds: durationSeconds,
    text,
  });
  if (texts.length > MAX_FLOATING_TEXTS) {
    texts.shift();
  }
  nextIdRef.value += 1;
}

/**
 * Spawns deterministic Ink Shards bursting outward from a struck or defeated enemy.
 * @param shards - Mutable target shard array
 * @param nextIdRef - Monotonic effect id counter
 * @param origin - World coordinate where the shards pop loose
 * @param count - Number of shards to spawn
 * @param manaValue - Mana granted by each collected shard
 * @param color - Visual accent color of the shard
 */
export function spawnCombatShards(
  shards: CombatShard[],
  nextIdRef: { value: number },
  origin: GridPoint,
  count: number,
  manaValue: number,
  color = COMBAT_SHARD_COLOR,
): void {
  const safeCount = Math.max(0, Math.floor(count));
  const baseAngle = nextIdRef.value * 1.17;
  for (let i = 0; i < safeCount; i += 1) {
    const angle = baseAngle + (i * Math.PI * 2) / Math.max(1, safeCount);
    const speed = 2.1 + (i % 3) * 0.45;
    shards.push({
      color,
      id: `shard-${nextIdRef.value}`,
      manaValue,
      position: { ...origin },
      remainingSeconds: COMBAT_SHARD_LIFETIME_SECONDS,
      velocity: {
        x: Math.cos(angle) * speed,
        y: Math.sin(angle) * speed,
      },
    });
    nextIdRef.value += 1;
  }
}

/**
 * Advances active Ink Shards: damps pop-out velocity, magnetically pulls nearby
 * shards into the player (even wider while dodging), and collects shards in range.
 * @param shards - Current active shards
 * @param dt - Elapsed tick seconds
 * @param playerPos - Current player world position
 * @param playerIsDodging - Whether the player is mid-dodge (widens magnet pull)
 * @returns Collected mana total and remaining uncollected shards
 */
export function stepCombatShards(
  shards: readonly CombatShard[],
  dt: number,
  playerPos: GridPoint,
  playerIsDodging: boolean,
): { collectedMana: number; remainingShards: CombatShard[] } {
  if (shards.length === 0) {
    return { collectedMana: 0, remainingShards: [] };
  }
  const magnetRadius = playerIsDodging
    ? COMBAT_SHARD_MAGNET_RADIUS * 1.45
    : COMBAT_SHARD_MAGNET_RADIUS;
  const damping = Math.exp(-dt * 5.2);
  let collectedMana = 0;
  const remainingShards: CombatShard[] = [];

  for (const shard of shards) {
    const nextRemaining = shard.remainingSeconds - dt;
    if (nextRemaining <= 0) continue;

    let vx = shard.velocity.x * damping;
    let vy = shard.velocity.y * damping;
    const dx = playerPos.x - shard.position.x;
    const dy = playerPos.y - shard.position.y;
    const dist = Math.hypot(dx, dy);

    if (dist <= COMBAT_SHARD_COLLECT_RADIUS) {
      collectedMana += shard.manaValue;
      continue;
    }

    if (dist <= magnetRadius && dist > 0.001) {
      const pullSpeed = playerIsDodging ? 11.5 : 8.2;
      const pullBlend = Math.min(1, dt * 10);
      vx += ((dx / dist) * pullSpeed - vx) * pullBlend;
      vy += ((dy / dist) * pullSpeed - vy) * pullBlend;
    }

    const nextPos = {
      x: shard.position.x + vx * dt,
      y: shard.position.y + vy * dt,
    };
    const postDist = Math.hypot(
      playerPos.x - nextPos.x,
      playerPos.y - nextPos.y,
    );
    if (postDist <= COMBAT_SHARD_COLLECT_RADIUS) {
      collectedMana += shard.manaValue;
      continue;
    }

    remainingShards.push({
      ...shard,
      position: nextPos,
      remainingSeconds: nextRemaining,
      velocity: { x: vx, y: vy },
    });
  }

  return { collectedMana, remainingShards };
}

/**
 * Combines two camera-shake impulses by taking the stronger amplitude and longer duration.
 * @param currentSeconds - Active shake remaining seconds
 * @param currentIntensity - Active shake pixel amplitude
 * @param nextSeconds - Candidate shake duration
 * @param nextIntensity - Candidate shake pixel amplitude
 * @returns Combined shake duration and intensity
 */
export function mergeShake(
  currentSeconds: number,
  currentIntensity: number,
  nextSeconds: number,
  nextIntensity: number,
): { intensity: number; seconds: number } {
  return {
    intensity: Math.max(currentIntensity, nextIntensity),
    seconds: Math.max(currentSeconds, nextSeconds),
  };
}
