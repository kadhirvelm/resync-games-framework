import type { AffinityPath } from "../data/regionContent";
import type {
  EvolutionCue,
  EvolutionStep,
  EvolutionVfxSlot,
} from "./evolutionSkillDefs/types";
import type { EnemyInstance } from "./gameplayTypes";
import type { MeleeStatusEffectId } from "./meleeSkills";
import type { GridPoint } from "./wandererSimulation";

/** Seconds a chain phantom lingers searching for a new enemy before fizzling out. */
export const CHAIN_PHANTOM_FIZZLE_SEARCH_SECONDS = 1.2;

/**
 * Reusable element-agnostic chain-hopping spirit/phantom entity that bounces
 * between distinct enemies, stacking a status effect on each hit and fizzling
 * out if no other foe is within `searchRadius`.
 */
export interface ActiveChainPhantom {
  affinity?: AffinityPath;
  burnSeconds: number;
  burnStackRatio: number;
  color: string;
  damageScale: number;
  facing: -1 | 1;
  hitCue?: EvolutionCue;
  hopArcHeight: number;
  hopDuration: number;
  hopElapsed: number;
  hopFrom: GridPoint;
  hopSpeed: number;
  hopTo: GridPoint;
  hopsRemaining: number;
  id: string;
  lastHitEnemyId?: string;
  onKill?: EvolutionStep["onKill"];
  pauseSeconds: number;
  popVfx?: EvolutionVfxSlot;
  position: GridPoint;
  remainingSeconds: number;
  searchRadius: number;
  statusKind?: MeleeStatusEffectId;
  targetEnemyId?: string;
  trail: Array<{ h: number; x: number; y: number }>;
  vfx: EvolutionVfxSlot;
  /** Vertical arc height above ground for rendering (`world units`). */
  visualHeight: number;
}

/** One bounce impact produced by a chain phantom arriving at its target. */
export interface ChainPhantomBounceHit {
  affinity: AffinityPath;
  color: string;
  damageScale: number;
  facing: -1 | 1;
  hitCue: EvolutionCue;
  onKill?: EvolutionStep["onKill"];
  position: GridPoint;
  statusKind: MeleeStatusEffectId;
  statusSeconds: number;
  statusStackRatio: number;
  targetEnemyId: string;
}

/** One visual pop emitted when a chain phantom retires or fizzles out. */
export interface ChainPhantomRetirePop {
  affinity: AffinityPath;
  color: string;
  durationSeconds: number;
  position: GridPoint;
  radius: number;
  reason: "end" | "fizzle" | "pop";
  vfx: EvolutionVfxSlot;
}

/**
 * Selects the nearest living enemy within `searchRadius` of `origin` that is not
 * `excludeId` so chain phantoms never bounce onto the same target back-to-back.
 * When `claimedCounts` is provided, spreads initial targeting across distinct foes.
 * @param enemies - Live enemy roster
 * @param origin - Phantom world position
 * @param searchRadius - Maximum acquisition radius in world units
 * @param excludeId - Enemy ID struck on the previous bounce
 * @param claimedCounts - Optional map of target claims for multi-phantom spread
 * @returns Nearest eligible enemy, or `undefined` if none are in range
 */
export function pickChainPhantomTarget(
  enemies: readonly EnemyInstance[],
  origin: GridPoint,
  searchRadius: number,
  excludeId?: string,
  claimedCounts?: Map<string, number>,
): EnemyInstance | undefined {
  let best: EnemyInstance | undefined;
  let bestClaim = Number.POSITIVE_INFINITY;
  let bestDist = searchRadius;
  for (const enemy of enemies) {
    if (enemy.health <= 0 || enemy.id === excludeId) continue;
    const dist = Math.hypot(
      enemy.position.x - origin.x,
      enemy.position.y - origin.y,
    );
    if (dist > searchRadius) continue;
    const claim = claimedCounts?.get(enemy.id) ?? 0;
    if (claim < bestClaim || (claim === bestClaim && dist < bestDist)) {
      best = enemy;
      bestClaim = claim;
      bestDist = dist;
    }
  }
  return best;
}

/**
 * Advances all active chain-hopping phantoms by `dt` seconds without mutating
 * gameplay state directly, returning surviving phantoms, bounce hits to resolve,
 * and retire/fizzle pops to render.
 * @param phantoms - Active phantoms before this tick
 * @param dt - Frame delta seconds
 * @param playerPos - Current player position (used for fallback drift)
 * @param enemies - Current enemies in the arena
 * @returns Surviving phantoms, bounce hits, and retire visual pops
 */
export function stepChainPhantoms(
  phantoms: readonly ActiveChainPhantom[],
  dt: number,
  playerPos: GridPoint,
  enemies: readonly EnemyInstance[],
): {
  hits: ChainPhantomBounceHit[];
  phantoms: ActiveChainPhantom[];
  pops: ChainPhantomRetirePop[];
} {
  if (phantoms.length === 0) {
    return { hits: [], phantoms: [], pops: [] };
  }

  const nextPhantoms: ActiveChainPhantom[] = [];
  const hits: ChainPhantomBounceHit[] = [];
  const pops: ChainPhantomRetirePop[] = [];

  for (const phantom of phantoms) {
    const affinity: AffinityPath = phantom.affinity ?? "ember";
    const popVfx: EvolutionVfxSlot = phantom.popVfx ?? "evo-cinder";
    const remainingSeconds = phantom.remainingSeconds - dt;

    if (remainingSeconds <= 0 || phantom.hopsRemaining <= 0) {
      pops.push({
        affinity,
        color: phantom.color,
        durationSeconds: 0.28,
        position: { ...phantom.position },
        radius: 0.72,
        reason: "pop",
        vfx: popVfx,
      });
      continue;
    }

    // Searching for another target before fizzling out
    if (phantom.pauseSeconds > 0) {
      const nextTarget = pickChainPhantomTarget(
        enemies,
        phantom.position,
        phantom.searchRadius,
        phantom.lastHitEnemyId,
      );
      if (nextTarget) {
        const dist = Math.hypot(
          nextTarget.position.x - phantom.position.x,
          nextTarget.position.y - phantom.position.y,
        );
        nextPhantoms.push({
          ...phantom,
          facing: nextTarget.position.x >= phantom.position.x ? 1 : -1,
          hopArcHeight: Math.min(2.1, 0.95 + dist * 0.22),
          hopDuration: Math.max(0.24, dist / Math.max(4, phantom.hopSpeed)),
          hopElapsed: 0,
          hopFrom: { ...phantom.position },
          hopTo: { ...nextTarget.position },
          pauseSeconds: 0,
          remainingSeconds,
          targetEnemyId: nextTarget.id,
          visualHeight: 0.25,
        });
        continue;
      }
      const nextPause = phantom.pauseSeconds - dt;
      if (nextPause <= 0) {
        pops.push({
          affinity,
          color: phantom.color,
          durationSeconds: 0.26,
          position: { ...phantom.position },
          radius: 0.55,
          reason: "fizzle",
          vfx: popVfx,
        });
        continue;
      }
      const bob = Math.sin(nextPause * 12) * 0.14;
      nextPhantoms.push({
        ...phantom,
        pauseSeconds: nextPause,
        remainingSeconds,
        visualHeight: Math.max(0.18, 0.48 + bob),
      });
      continue;
    }

    // Track live target position when locked on
    const liveTarget = phantom.targetEnemyId
      ? enemies.find(
          (enemy) => enemy.id === phantom.targetEnemyId && enemy.health > 0,
        )
      : undefined;
    let hopTo = liveTarget ? { ...liveTarget.position } : phantom.hopTo;
    let targetEnemyId = liveTarget?.id;

    if (phantom.targetEnemyId && !liveTarget) {
      const replacement = pickChainPhantomTarget(
        enemies,
        phantom.position,
        phantom.searchRadius,
        phantom.lastHitEnemyId,
      );
      if (replacement) {
        hopTo = { ...replacement.position };
        targetEnemyId = replacement.id;
      } else {
        hopTo = {
          x: playerPos.x + Math.cos(remainingSeconds * 3.8) * 1.35,
          y: playerPos.y + Math.sin(remainingSeconds * 3.8) * 1.05,
        };
        targetEnemyId = undefined;
      }
    }

    const nextElapsed = phantom.hopElapsed + dt;
    const t = Math.min(1, nextElapsed / Math.max(0.08, phantom.hopDuration));
    const nx = phantom.hopFrom.x + (hopTo.x - phantom.hopFrom.x) * t;
    const ny = phantom.hopFrom.y + (hopTo.y - phantom.hopFrom.y) * t;
    const visualHeight = Math.sin(t * Math.PI) * phantom.hopArcHeight;
    const facing: -1 | 1 = hopTo.x >= phantom.position.x - 0.01 ? 1 : -1;
    const trail = [...phantom.trail, { h: visualHeight, x: nx, y: ny }].slice(
      -10,
    );

    if (t < 1) {
      nextPhantoms.push({
        ...phantom,
        facing,
        hopElapsed: nextElapsed,
        hopTo,
        position: { x: nx, y: ny },
        remainingSeconds,
        targetEnemyId,
        trail,
        visualHeight,
      });
      continue;
    }

    const arrivedPos = { ...hopTo };
    if (liveTarget) {
      hits.push({
        affinity,
        color: phantom.color,
        damageScale: phantom.damageScale,
        facing,
        hitCue: phantom.hitCue ?? "evo-wildfire-phantom-hit",
        onKill: phantom.onKill,
        position: arrivedPos,
        statusKind: phantom.statusKind ?? "burn",
        statusSeconds: phantom.burnSeconds,
        statusStackRatio: phantom.burnStackRatio,
        targetEnemyId: liveTarget.id,
      });
      const nextHops = phantom.hopsRemaining - 1;
      if (nextHops <= 0) {
        pops.push({
          affinity,
          color: phantom.color,
          durationSeconds: 0.3,
          position: arrivedPos,
          radius: 0.85,
          reason: "end",
          vfx: popVfx,
        });
        continue;
      }
      const nextTarget = pickChainPhantomTarget(
        enemies,
        arrivedPos,
        phantom.searchRadius,
        liveTarget.id,
      );
      if (!nextTarget) {
        nextPhantoms.push({
          ...phantom,
          facing,
          hopsRemaining: nextHops,
          lastHitEnemyId: liveTarget.id,
          pauseSeconds: CHAIN_PHANTOM_FIZZLE_SEARCH_SECONDS,
          position: arrivedPos,
          remainingSeconds,
          targetEnemyId: undefined,
          trail,
          visualHeight: 0.45,
        });
        continue;
      }
      const dist = Math.hypot(
        nextTarget.position.x - arrivedPos.x,
        nextTarget.position.y - arrivedPos.y,
      );
      nextPhantoms.push({
        ...phantom,
        facing: nextTarget.position.x >= arrivedPos.x ? 1 : -1,
        hopArcHeight: Math.min(2.15, 0.95 + dist * 0.22),
        hopDuration: Math.max(0.24, dist / Math.max(4, phantom.hopSpeed)),
        hopElapsed: 0,
        hopFrom: arrivedPos,
        hopsRemaining: nextHops,
        hopTo: { ...nextTarget.position },
        lastHitEnemyId: liveTarget.id,
        pauseSeconds: 0,
        position: arrivedPos,
        remainingSeconds,
        targetEnemyId: nextTarget.id,
        trail,
        visualHeight: 0,
      });
      continue;
    }

    const seek = pickChainPhantomTarget(
      enemies,
      arrivedPos,
      phantom.searchRadius,
      phantom.lastHitEnemyId,
    );
    if (seek) {
      const dist = Math.hypot(
        seek.position.x - arrivedPos.x,
        seek.position.y - arrivedPos.y,
      );
      nextPhantoms.push({
        ...phantom,
        facing: seek.position.x >= arrivedPos.x ? 1 : -1,
        hopArcHeight: Math.min(1.75, 0.65 + dist * 0.2),
        hopDuration: Math.max(0.18, dist / Math.max(4, phantom.hopSpeed)),
        hopElapsed: 0,
        hopFrom: arrivedPos,
        hopTo: { ...seek.position },
        pauseSeconds: 0,
        position: arrivedPos,
        remainingSeconds,
        targetEnemyId: seek.id,
        trail,
        visualHeight: 0,
      });
    } else {
      nextPhantoms.push({
        ...phantom,
        facing,
        pauseSeconds: CHAIN_PHANTOM_FIZZLE_SEARCH_SECONDS,
        position: arrivedPos,
        remainingSeconds,
        targetEnemyId: undefined,
        trail,
        visualHeight: 0.45,
      });
    }
  }

  return { hits, phantoms: nextPhantoms, pops };
}
