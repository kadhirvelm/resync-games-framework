import type { GroundHazard } from "../abilities";
import {
  buildEnemyTelegraphShape,
  createInitialBehaviorRuntime,
  type EnemyConstructBlueprint,
  type EnemyTelegraphShape,
  executeEnemyPowerSlot,
  pointToSegmentDistance,
  stepEnemyConstructBehavior,
} from "../enemyLab";
import type { ActiveAttackEffect, EnemyProjectile } from "../gameplayLoop";
import { createDefaultSandboxDraft } from "../sandboxBuilder";
import type { GridPoint } from "../wandererSimulation";
import { isBossColossalShape } from "./catalog";
import type {
  BossActiveMechanic,
  BossAttackSlot,
  BossConstructBlueprint,
  BossEncounterRuntime,
  BossPhaseConfig,
  BossPhaseTransitionId,
} from "./types";

/** Shared geometry constants so boss telegraphs and live hitboxes stay in 100% parity. */
export const BOSS_ATTACK_GEOMETRY = {
  cataclysmArenaRadius: 7.5,
  cataclysmSafeOffset: 3.1,
  cataclysmSafeRadius: 1.75,
  checkerboardCols: 4,
  checkerboardRows: 4,
  checkerboardTileSize: 2.3,
  crossLaserLength: 7.6,
  crossLaserSweepArcRad: Math.PI / 2,
  curtainCount: 12,
  dashHitRadius: 1.2,
  dashPassDistance: 6.2,
  dashPassDurationSeconds: 0.34,
  dashReaimWindupSeconds: 0.44,
  dashWidth: 2.4,
  donutInnerSafeRadius: 2.0,
  donutOuterRadius: 7.4,
  fissureLength: 9.6,
  fissureSideOffset: 1.65,
  fissureWidth: 1.55,
  gravityPullRadius: 4.8,
  gravitySlamRadius: 2.55,
  laserLength: 8.2,
  laserSweepArcRad: 1.35,
  laserWidth: 0.75,
  leapDurationSeconds: 0.62,
  leapMaxRange: 10.5,
  leapSlamRadius: 2.75,
  meteorOffsets: [
    { x: 0, y: 0 },
    { x: 2.3, y: 1.2 },
    { x: -2.2, y: 1.3 },
    { x: 2.1, y: -1.4 },
    { x: -2.3, y: -1.2 },
    { x: 0.2, y: 2.6 },
  ] as const,
  meteorRadius: 1.5,
  mineOffsets: [
    { x: -2.8, y: -1.6 },
    { x: 0.4, y: -2.2 },
    { x: 2.6, y: -1.2 },
    { x: -2.6, y: 1.6 },
    { x: 0.2, y: 2.1 },
    { x: 2.8, y: 1.5 },
  ] as const,
  mineRadius: 1.35,
  orbWebHalfSize: 3.1,
  pieRadius: 5.4,
  pieWedgeHalfAngleRad: Math.PI / 4,
  pylonSpawnRadius: 3.0,
  roarShockwaveRadius: 3.4,
  shockwaveMaxRadius: 8.2,
  shockwaveRingHalfThickness: 0.52,
  sniperRange: 10.5,
  windPushDistance: 3.8,
  windPushRadius: 6.8,
} as const;

function normalizeVec(dx: number, dy: number): GridPoint {
  const len = Math.hypot(dx, dy);
  if (len < 0.0001) return { x: 1, y: 0 };
  return { x: dx / len, y: dy / len };
}

/**
 * Resolves the active `BossPhaseConfig` for a given phase index.
 * @param blueprint - Boss construct blueprint
 * @param phaseIndex - Current 0-based phase index
 * @returns Active `BossPhaseConfig`
 */
export function getActiveBossPhase(
  blueprint: BossConstructBlueprint,
  phaseIndex: number,
): BossPhaseConfig {
  const clamped = Math.max(
    0,
    Math.min(blueprint.phases.length - 1, phaseIndex),
  );
  return blueprint.phases[clamped] ?? blueprint.phases[0];
}

/**
 * Resolves the next `BossAttackSlot` to be executed in the current phase.
 * @param blueprint - Boss construct blueprint
 * @param runtime - Current boss encounter runtime
 * @returns Active `BossAttackSlot`, or `undefined` if empty
 */
export function getActiveBossAttackSlot(
  blueprint: BossConstructBlueprint,
  runtime: BossEncounterRuntime,
): BossAttackSlot | undefined {
  const phase = getActiveBossPhase(blueprint, runtime.activePhaseIndex);
  if (phase.attackSlots.length === 0) return undefined;
  return phase.attackSlots[runtime.nextSlotIndex % phase.attackSlots.length];
}

/**
 * Projects a `BossConstructBlueprint` at a given phase onto an `EnemyConstructBlueprint`
 * so Enemy Lab movement, defensive traits, and base rendering work seamlessly.
 * @param boss - Boss construct blueprint
 * @param phaseIndex - Active phase index
 * @returns Compatible `EnemyConstructBlueprint`
 */
export function projectBossPhaseToEnemyConstruct(
  boss: BossConstructBlueprint,
  phaseIndex: number,
): EnemyConstructBlueprint {
  const phase = getActiveBossPhase(boss, phaseIndex);
  const bodyShape = isBossColossalShape(boss.bodyShape)
    ? "golem"
    : boss.bodyShape;
  return {
    accentColor: boss.accentColor,
    baseKind: "meadow-boss",
    bodyShape,
    id: boss.id,
    interactionTraits: [...boss.interactionTraits],
    movementBehavior: phase.movementBehavior,
    name: boss.name,
    powerSlots: phase.attackSlots.map((s) => s.enemySlot),
    role: "bruiser",
    scale: boss.scale,
    stats: {
      aggroRadius: boss.stats.aggroRadius,
      attackCooldownSeconds:
        boss.stats.attackCooldownSeconds / Math.max(0.5, phase.paceMultiplier),
      attackDamage: boss.stats.attackDamage,
      attackRange: boss.stats.attackRange,
      leashRadius: boss.stats.leashRadius,
      maxHealth: boss.stats.maxHealth,
      moveSpeed: boss.stats.moveSpeed * phase.paceMultiplier,
      telegraphSeconds:
        boss.stats.telegraphSeconds /
        Math.max(0.7, Math.sqrt(phase.paceMultiplier)),
      xpReward: boss.stats.xpReward,
    },
    tagline: boss.tagline,
  };
}

/**
 * Creates the initial `BossEncounterRuntime` for a newly spawned boss.
 * @returns Fresh `BossEncounterRuntime`
 */
export function createInitialBossRuntime(): BossEncounterRuntime {
  return {
    activeMechanic: null,
    activePhaseIndex: 0,
    attacksSinceRecovery: 0,
    elapsedFightSeconds: 0,
    invulnerableTransitionSeconds: 0,
    nextSlotIndex: 0,
    patternStep: 0,
    perimeterHazardCooldownSeconds: 4.0,
    postureMeter: 0,
    pylonEnemyIds: [],
    rebirthTriggered: false,
    triggeredPhaseIndices: [0],
    vulnerableRemainingSeconds: 0,
  };
}

/**
 * Builds a breakable Crystal Ward Pylon construct tethered to a boss.
 * @param boss - Parent boss blueprint
 * @returns Stationary crystal `EnemyConstructBlueprint`
 */
export function createBossWardPylonBlueprint(
  boss: BossConstructBlueprint,
): EnemyConstructBlueprint {
  return {
    accentColor: "#eab308",
    baseKind: "sprite",
    bodyShape: "crystal",
    id: `${boss.id}-ward-pylon`,
    interactionTraits: [],
    movementBehavior: "turret",
    name: "Ward Pylon",
    powerSlots: [
      {
        draft: {
          ...createDefaultSandboxDraft(),
          abilityFamily: "ranged",
          rangedKeys: [],
        },
        label: "Spark",
      },
    ],
    role: "controller",
    scale: 0.92,
    stats: {
      aggroRadius: 12,
      attackCooldownSeconds: 3.4,
      attackDamage: Math.max(5, Math.round(boss.stats.attackDamage * 0.4)),
      attackRange: 6.5,
      leashRadius: 16,
      maxHealth: Math.max(28, Math.round(boss.stats.maxHealth * 0.12)),
      moveSpeed: 0,
      telegraphSeconds: 0.85,
      xpReward: 12,
    },
    tagline: "Breakable crystal pylon shielding the boss.",
  };
}

/**
 * Computes the exact telegraph geometry for the boss's upcoming attack (either a
 * Boss-Exclusive Signature Attack or its delegated Power Lab / Enemy Lab slot).
 * @param boss - Boss construct blueprint
 * @param bossRuntime - Current boss runtime
 * @param enemyConstruct - Projected enemy construct for current phase
 * @param behaviorState - Underlying enemy behavior state
 * @param bossPos - Current boss world position
 * @param targetPos - Locked telegraph target position
 * @returns Exact `EnemyTelegraphShape`
 */
export function buildBossTelegraphShape(
  boss: BossConstructBlueprint,
  bossRuntime: BossEncounterRuntime,
  enemyConstruct: EnemyConstructBlueprint,
  behaviorState: ReturnType<typeof createInitialBehaviorRuntime> | undefined,
  bossPos: GridPoint,
  targetPos: GridPoint,
): EnemyTelegraphShape {
  const slot = getActiveBossAttackSlot(boss, bossRuntime);
  const dir = normalizeVec(targetPos.x - bossPos.x, targetPos.y - bossPos.y);
  const baseAngle = Math.atan2(dir.y, dir.x);

  if (slot?.bossSignature === "sweeping-lasers") {
    const startA1 = baseAngle - BOSS_ATTACK_GEOMETRY.laserSweepArcRad * 0.5;
    const startA2 = startA1 + Math.PI * 0.65;
    return {
      color: boss.accentColor,
      kind: "rays",
      lines: [startA1, startA2].map((a) => ({
        from: { ...bossPos },
        to: {
          x: bossPos.x + Math.cos(a) * BOSS_ATTACK_GEOMETRY.laserLength,
          y: bossPos.y + Math.sin(a) * BOSS_ATTACK_GEOMETRY.laserLength,
        },
        width: BOSS_ATTACK_GEOMETRY.laserWidth,
      })),
      style: "beam",
    };
  }

  if (slot?.bossSignature === "shockwave-rings") {
    return {
      center: { ...bossPos },
      color: "#dc2626",
      kind: "circle",
      radius: 2.4,
      style: "danger",
    };
  }

  if (slot?.bossSignature === "safe-zone-cataclysm") {
    return {
      center: { ...bossPos },
      color: "#dc2626",
      kind: "circle",
      radius: BOSS_ATTACK_GEOMETRY.cataclysmArenaRadius,
      style: "danger",
    };
  }

  if (slot?.bossSignature === "triple-dash-chain") {
    return {
      color: "#dc2626",
      kind: "rays",
      lines: [
        {
          from: { ...bossPos },
          to: {
            x: bossPos.x + dir.x * BOSS_ATTACK_GEOMETRY.dashPassDistance,
            y: bossPos.y + dir.y * BOSS_ATTACK_GEOMETRY.dashPassDistance,
          },
          width: BOSS_ATTACK_GEOMETRY.dashWidth,
        },
      ],
      style: "dash",
    };
  }

  if (slot?.bossSignature === "meteor-cataclysm") {
    return {
      circles: BOSS_ATTACK_GEOMETRY.meteorOffsets.map((off) => ({
        center: { x: targetPos.x + off.x, y: targetPos.y + off.y },
        radius: BOSS_ATTACK_GEOMETRY.meteorRadius,
      })),
      color: "#dc2626",
      kind: "multi-circle",
    };
  }

  if (slot?.bossSignature === "leap-slam") {
    const dx = targetPos.x - bossPos.x;
    const dy = targetPos.y - bossPos.y;
    const dist = Math.hypot(dx, dy);
    const clampedDist = Math.min(dist, BOSS_ATTACK_GEOMETRY.leapMaxRange);
    const landingCenter =
      dist > 0.01
        ? {
            x: bossPos.x + (dx / dist) * clampedDist,
            y: bossPos.y + (dy / dist) * clampedDist,
          }
        : { ...bossPos };
    return {
      center: landingCenter,
      color: "#dc2626",
      kind: "circle",
      radius: BOSS_ATTACK_GEOMETRY.leapSlamRadius,
      style: "danger",
    };
  }

  if (slot?.bossSignature === "gravity-singularity") {
    return {
      center: { ...bossPos },
      color: "#7e22ce",
      kind: "circle",
      radius: BOSS_ATTACK_GEOMETRY.gravityPullRadius,
      style: "summon",
    };
  }

  if (slot?.bossSignature === "rotating-curtain") {
    const spin = bossRuntime.patternStep * 0.35;
    const lines = [];
    for (let i = 0; i < BOSS_ATTACK_GEOMETRY.curtainCount; i += 1) {
      // Leave two 2-spoke weave gaps (skip index 5 and 11)
      if (i % 6 === 5) continue;
      const a = spin + (i * Math.PI * 2) / BOSS_ATTACK_GEOMETRY.curtainCount;
      lines.push({
        from: { ...bossPos },
        to: {
          x: bossPos.x + Math.cos(a) * 5.2,
          y: bossPos.y + Math.sin(a) * 5.2,
        },
        width: 0,
      });
    }
    return {
      color: boss.accentColor,
      kind: "rays",
      lines,
      style: "aim",
    };
  }

  if (slot?.bossSignature === "summon-ward-pylons") {
    return {
      center: { ...bossPos },
      color: "#eab308",
      kind: "circle",
      radius: BOSS_ATTACK_GEOMETRY.pylonSpawnRadius,
      style: "shield",
    };
  }

  if (slot?.bossSignature === "arena-wall-sweep") {
    const startX = bossPos.x - 5.2;
    return {
      color: "#f59e0b",
      kind: "rays",
      lines: [
        {
          from: { x: startX, y: bossPos.y - 4.2 },
          to: { x: startX, y: bossPos.y + 4.2 },
          width: 0.7,
        },
      ],
      style: "beam",
    };
  }

  if (slot?.bossSignature === "echo-afterimage") {
    return {
      circles: [0.35, 0.7, 1.05].map((t) => ({
        center: {
          x: bossPos.x + (targetPos.x - bossPos.x) * t,
          y: bossPos.y + (targetPos.y - bossPos.y) * t,
        },
        radius: 1.55,
      })),
      color: "#7e22ce",
      kind: "multi-circle",
    };
  }

  if (slot?.bossSignature === "mirror-clones") {
    return {
      color: boss.accentColor,
      kind: "rays",
      lines: [-1, 0, 1].map((side) => ({
        from: { x: bossPos.x, y: bossPos.y + side * 2.4 },
        to: { ...targetPos },
        width: 0,
      })),
      style: "aim",
    };
  }

  if (slot?.bossSignature === "volley-orb") {
    return {
      color: "#eab308",
      kind: "rays",
      lines: [
        {
          from: { ...bossPos },
          to: { x: bossPos.x + dir.x * 6.5, y: bossPos.y + dir.y * 6.5 },
          width: 0.65,
        },
      ],
      style: "beam",
    };
  }

  if (slot?.bossSignature === "checkerboard-blast") {
    return {
      center: { ...bossPos },
      color: "#dc2626",
      kind: "circle",
      radius: BOSS_ATTACK_GEOMETRY.checkerboardTileSize * 2,
      style: "danger",
    };
  }

  if (slot?.bossSignature === "donut-ring") {
    return {
      center: { ...bossPos },
      color: "#dc2626",
      kind: "circle",
      radius: BOSS_ATTACK_GEOMETRY.donutOuterRadius,
      style: "danger",
    };
  }

  if (slot?.bossSignature === "pie-sweep") {
    return {
      color: "#dc2626",
      kind: "rays",
      lines: [
        baseAngle - BOSS_ATTACK_GEOMETRY.pieWedgeHalfAngleRad,
        baseAngle + BOSS_ATTACK_GEOMETRY.pieWedgeHalfAngleRad,
      ].map((a) => ({
        from: { ...bossPos },
        to: {
          x: bossPos.x + Math.cos(a) * BOSS_ATTACK_GEOMETRY.pieRadius,
          y: bossPos.y + Math.sin(a) * BOSS_ATTACK_GEOMETRY.pieRadius,
        },
        width: 0.25,
      })),
      style: "aim",
    };
  }

  if (slot?.bossSignature === "rotating-cross-laser") {
    return {
      color: boss.accentColor,
      kind: "rays",
      lines: [0, Math.PI / 2, Math.PI, (Math.PI * 3) / 2].map((a) => ({
        from: { ...bossPos },
        to: {
          x: bossPos.x + Math.cos(a) * BOSS_ATTACK_GEOMETRY.crossLaserLength,
          y: bossPos.y + Math.sin(a) * BOSS_ATTACK_GEOMETRY.crossLaserLength,
        },
        width: BOSS_ATTACK_GEOMETRY.laserWidth,
      })),
      style: "beam",
    };
  }

  if (slot?.bossSignature === "fissure-lines") {
    const perp = { x: -dir.y, y: dir.x };
    return {
      color: "#dc2626",
      kind: "rays",
      lines: [0, -1, 1].map((lane) => {
        const start = {
          x: bossPos.x + perp.x * lane * BOSS_ATTACK_GEOMETRY.fissureSideOffset,
          y: bossPos.y + perp.y * lane * BOSS_ATTACK_GEOMETRY.fissureSideOffset,
        };
        return {
          from: start,
          to: {
            x: start.x + dir.x * BOSS_ATTACK_GEOMETRY.fissureLength,
            y: start.y + dir.y * BOSS_ATTACK_GEOMETRY.fissureLength,
          },
          width: lane === 0 ? BOSS_ATTACK_GEOMETRY.fissureWidth : 0,
        };
      }),
      style: "beam",
    };
  }

  if (slot?.bossSignature === "minefield-bombs") {
    return {
      circles: BOSS_ATTACK_GEOMETRY.mineOffsets.map((off) => ({
        center: { x: bossPos.x + off.x, y: bossPos.y + off.y },
        radius: BOSS_ATTACK_GEOMETRY.mineRadius,
      })),
      color: "#dc2626",
      kind: "multi-circle",
    };
  }

  if (slot?.bossSignature === "sniper-lockon") {
    return {
      color: "#ef4444",
      kind: "rays",
      lines: [
        {
          from: { ...bossPos },
          to: {
            x: bossPos.x + dir.x * BOSS_ATTACK_GEOMETRY.sniperRange,
            y: bossPos.y + dir.y * BOSS_ATTACK_GEOMETRY.sniperRange,
          },
          width: 0,
        },
      ],
      style: "aim",
    };
  }

  if (slot?.bossSignature === "double-helix-spiral") {
    const lines = [];
    for (let i = 0; i < 6; i += 1) {
      const a = (i * Math.PI * 2) / 6;
      lines.push({
        from: { ...bossPos },
        to: {
          x: bossPos.x + Math.cos(a) * 4.8,
          y: bossPos.y + Math.sin(a) * 4.8,
        },
        width: 0,
      });
    }
    return { color: boss.accentColor, kind: "rays", lines, style: "aim" };
  }

  if (slot?.bossSignature === "tethered-orb-web") {
    const hs = BOSS_ATTACK_GEOMETRY.orbWebHalfSize;
    const corners = [
      { x: bossPos.x - hs, y: bossPos.y - hs * 0.72 },
      { x: bossPos.x + hs, y: bossPos.y - hs * 0.72 },
      { x: bossPos.x + hs, y: bossPos.y + hs * 0.72 },
      { x: bossPos.x - hs, y: bossPos.y + hs * 0.72 },
    ];
    return {
      color: "#38bdf8",
      kind: "rays",
      lines: corners.map((c, idx) => ({
        from: c,
        to: corners[(idx + 1) % 4] ?? c,
        width: 0.35,
      })),
      style: "beam",
    };
  }

  if (slot?.bossSignature === "wind-push-wave") {
    return {
      color: "#38bdf8",
      kind: "rays",
      lines: [-0.35, 0, 0.35].map((off) => ({
        from: { ...bossPos },
        to: {
          x:
            bossPos.x +
            Math.cos(baseAngle + off) * BOSS_ATTACK_GEOMETRY.windPushRadius,
          y:
            bossPos.y +
            Math.sin(baseAngle + off) * BOSS_ATTACK_GEOMETRY.windPushRadius,
        },
        width: 0,
      })),
      style: "aim",
    };
  }

  if (slot?.bossSignature === "sticky-web-barrage") {
    return {
      circles: [
        { center: { ...targetPos }, radius: 1.85 },
        {
          center: { x: targetPos.x + 1.9, y: targetPos.y + 1.05 },
          radius: 1.55,
        },
        {
          center: { x: targetPos.x - 1.7, y: targetPos.y - 1.1 },
          radius: 1.55,
        },
      ],
      color: "#64748b",
      kind: "multi-circle",
    };
  }

  return buildEnemyTelegraphShape(
    enemyConstruct,
    behaviorState
      ? { ...behaviorState, nextPowerSlotIndex: bossRuntime.nextSlotIndex }
      : undefined,
    bossPos,
    targetPos,
  );
}

/** Result of evaluating boss-specific defenses, pylon immunity, rebirth, and vulnerable amplify on hit. */
export interface BossIncomingHitEvaluation {
  absorbed: boolean;
  damageMultiplier: number;
  feedbackColor: string;
  feedbackText: string | null;
  knockbackMultiplier: number;
  nextPostureMeter?: number;
  postureBroken?: boolean;
}

/**
 * Evaluates boss-specific invulnerability (active Tethered Ward Pylons or transition roar),
 * `rotating-shield-orbs` gap blocking, `exposed-heart-cycle` (50% DR armored → 2.0× exposed heart),
 * `posture-bar` buildup & break stun (+50% punish), `unstoppable` knockback immunity,
 * and `+35%` vulnerable punish-window bonus damage.
 */
export function evaluateBossIncomingHit(
  boss: BossConstructBlueprint,
  runtime: BossEncounterRuntime,
  attackAngleRad?: number,
): BossIncomingHitEvaluation {
  if (runtime.pylonEnemyIds.length > 0) {
    return {
      absorbed: true,
      damageMultiplier: 0,
      feedbackColor: "#eab308",
      feedbackText: "IMMUNE · BREAK PYLONS!",
      knockbackMultiplier: 0,
    };
  }
  if (runtime.invulnerableTransitionSeconds > 0) {
    return {
      absorbed: true,
      damageMultiplier: 0,
      feedbackColor: "#f8fafc",
      feedbackText: null,
      knockbackMultiplier: 0,
    };
  }

  // Furi-style Rotating Guard Shields (3 orbiting shields; gaps let hits through!)
  if (
    boss.bossTraits.includes("rotating-shield-orbs") &&
    runtime.vulnerableRemainingSeconds <= 0 &&
    attackAngleRad !== undefined
  ) {
    const baseSpin = runtime.elapsedFightSeconds * 1.45;
    for (let i = 0; i < 3; i += 1) {
      const shieldA = baseSpin + (i * Math.PI * 2) / 3;
      let diff = attackAngleRad - shieldA;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      if (Math.abs(diff) <= 0.36) {
        return {
          absorbed: true,
          damageMultiplier: 0,
          feedbackColor: "#38bdf8",
          feedbackText: "ORBIT SHIELD!",
          knockbackMultiplier: 0,
        };
      }
    }
  }

  const isUnstoppable = boss.bossTraits.includes("unstoppable");
  const hasHeartCycle = boss.bossTraits.includes("exposed-heart-cycle");
  const hasPosture = boss.bossTraits.includes("posture-bar");

  let nextPostureMeter = runtime.postureMeter;
  let postureBroken = false;
  if (hasPosture && runtime.vulnerableRemainingSeconds <= 0) {
    nextPostureMeter = Math.min(100, runtime.postureMeter + 20);
    if (nextPostureMeter >= 100) {
      nextPostureMeter = 0;
      postureBroken = true;
    }
  }

  if (postureBroken) {
    return {
      absorbed: false,
      damageMultiplier: 1.5,
      feedbackColor: "#facc15",
      feedbackText: "POSTURE BREAK! +50%",
      knockbackMultiplier: 0.4,
      nextPostureMeter: 0,
      postureBroken: true,
    };
  }

  if (runtime.vulnerableRemainingSeconds > 0) {
    if (hasHeartCycle) {
      return {
        absorbed: false,
        damageMultiplier: 2.0,
        feedbackColor: "#f43f5e",
        feedbackText: "EXPOSED HEART 2.0×!",
        knockbackMultiplier: isUnstoppable ? 0.1 : 1,
        nextPostureMeter,
      };
    }
    return {
      absorbed: false,
      damageMultiplier: 1.35,
      feedbackColor: "#facc15",
      feedbackText: "PUNISH +35%!",
      knockbackMultiplier: isUnstoppable ? 0.1 : 1,
      nextPostureMeter,
    };
  }

  if (hasHeartCycle) {
    return {
      absorbed: false,
      damageMultiplier: 0.5,
      feedbackColor: "#94a3b8",
      feedbackText: "ARMORED (50%)",
      knockbackMultiplier: isUnstoppable ? 0.08 : 0.25,
      nextPostureMeter,
    };
  }

  return {
    absorbed: false,
    damageMultiplier: 1,
    feedbackColor: "#ef4444",
    feedbackText: null,
    knockbackMultiplier: isUnstoppable ? 0.08 : 0.35,
    nextPostureMeter,
  };
}

/** Boss audio/impact events emitted for SFX and screen shake hooks. */
export type BossCombatAudioEvent =
  | "boss-dash"
  | "boss-donut-ring"
  | "boss-fissure"
  | "boss-leap"
  | "boss-roar"
  | "boss-slam";

/** Concrete outputs produced by stepping a boss encounter for `dt` seconds. */
export interface StepBossEncounterResult {
  aoeBursts: Array<{
    center: GridPoint;
    color: string;
    damage: number;
    radius: number;
  }>;
  attackCooldownSeconds: number;
  beamStrikes: Array<{
    color: string;
    damage: number;
    endPoint: GridPoint;
    origin: GridPoint;
    width: number;
  }>;
  behaviorState: ReturnType<typeof createInitialBehaviorRuntime>;
  bossRuntime: BossEncounterRuntime;
  effects: ActiveAttackEffect[];
  enemyConstruct: EnemyConstructBlueprint;
  events: BossCombatAudioEvent[];
  facing: -1 | 1;
  groundHazards: GroundHazard[];
  health: number;
  phaseTransitionBanner: string | null;
  playerPullDisplacement: GridPoint;
  position: GridPoint;
  projectiles: EnemyProjectile[];
  spawnPylonCount: number;
  stunRemainingSeconds: number;
  summonedAdds: number;
  telegraphRemainingSeconds: number;
  telegraphTarget: GridPoint | null;
}

/**
 * Executes a single `BossAttackSlot` immediately (either one of the 8 boss-exclusive
 * signatures or a delegated Power Lab / Enemy Lab slot), returning all combat outputs
 * and updated `activeMechanic`.
 */
export function executeBossAttackSlot(
  boss: BossConstructBlueprint,
  slot: BossAttackSlot,
  bossPos: GridPoint,
  targetPos: GridPoint,
  nextIdRef: { value: number },
  patternStep: number,
): {
  activeMechanic: BossActiveMechanic | null;
  aoeBursts: StepBossEncounterResult["aoeBursts"];
  beamStrikes: StepBossEncounterResult["beamStrikes"];
  effects: ActiveAttackEffect[];
  events: BossCombatAudioEvent[];
  groundHazards: GroundHazard[];
  projectiles: EnemyProjectile[];
  spawnPylonCount: number;
  summonedAdds: number;
} {
  const dmg = boss.stats.attackDamage;
  const dir = normalizeVec(targetPos.x - bossPos.x, targetPos.y - bossPos.y);
  const baseAngle = Math.atan2(dir.y, dir.x);
  const out = {
    activeMechanic: null as BossActiveMechanic | null,
    aoeBursts: [] as StepBossEncounterResult["aoeBursts"],
    beamStrikes: [] as StepBossEncounterResult["beamStrikes"],
    effects: [] as ActiveAttackEffect[],
    events: [] as BossCombatAudioEvent[],
    groundHazards: [] as GroundHazard[],
    projectiles: [] as EnemyProjectile[],
    spawnPylonCount: 0,
    summonedAdds: 0,
  };

  if (slot.bossSignature === "sweeping-lasers") {
    out.activeMechanic = {
      baseAngleRad: baseAngle - BOSS_ATTACK_GEOMETRY.laserSweepArcRad * 0.5,
      damage: Math.max(8, Math.round(dmg * 0.75)),
      durationSeconds: 1.5,
      kind: "sweeping-lasers",
      length: BOSS_ATTACK_GEOMETRY.laserLength,
      remainingSeconds: 1.5,
      sweepArcRad: BOSS_ATTACK_GEOMETRY.laserSweepArcRad,
      tickCooldownSeconds: 0,
    };
    return out;
  }

  if (slot.bossSignature === "shockwave-rings") {
    out.activeMechanic = {
      center: { ...bossPos },
      damage: dmg,
      durationSeconds: 1.05,
      hitWaveIndices: [],
      kind: "shockwave-rings",
      maxRadius: BOSS_ATTACK_GEOMETRY.shockwaveMaxRadius,
      remainingSeconds: 1.05,
    };
    return out;
  }

  if (slot.bossSignature === "safe-zone-cataclysm") {
    const safeAngle = baseAngle + (patternStep % 2 === 0 ? 0.65 : -0.65);
    out.activeMechanic = {
      arenaRadius: BOSS_ATTACK_GEOMETRY.cataclysmArenaRadius,
      center: { ...bossPos },
      damage: Math.round(dmg * 1.45),
      detonated: false,
      durationSeconds: 1.65,
      kind: "safe-zone-cataclysm",
      remainingSeconds: 1.65,
      safeCenter: {
        x:
          bossPos.x +
          Math.cos(safeAngle) * BOSS_ATTACK_GEOMETRY.cataclysmSafeOffset,
        y:
          bossPos.y +
          Math.sin(safeAngle) * BOSS_ATTACK_GEOMETRY.cataclysmSafeOffset,
      },
      safeRadius: BOSS_ATTACK_GEOMETRY.cataclysmSafeRadius,
    };
    return out;
  }

  if (slot.bossSignature === "triple-dash-chain") {
    out.events.push("boss-dash");
    out.activeMechanic = {
      currentPass: 1,
      damage: dmg,
      dashDir: dir,
      kind: "triple-dash-chain",
      passPhase: "dashing",
      passRemainingSeconds: BOSS_ATTACK_GEOMETRY.dashPassDurationSeconds,
      totalPasses: 3,
      trailGroupId: `bdash-${nextIdRef.value++}-p1`,
    };
    return out;
  }

  if (slot.bossSignature === "meteor-cataclysm") {
    for (const off of BOSS_ATTACK_GEOMETRY.meteorOffsets) {
      const center = { x: targetPos.x + off.x, y: targetPos.y + off.y };
      out.aoeBursts.push({
        center,
        color: boss.accentColor,
        damage: dmg,
        radius: BOSS_ATTACK_GEOMETRY.meteorRadius,
      });
      out.effects.push({
        affinity: null,
        angle: 0,
        color: boss.accentColor,
        durationSeconds: 0.44,
        id: `bmeteor-${nextIdRef.value++}`,
        kind: "nova",
        origin: center,
        radius: BOSS_ATTACK_GEOMETRY.meteorRadius,
        remainingSeconds: 0.44,
      });
      out.groundHazards.push({
        color: boss.accentColor,
        damagePerTick: Math.max(4, Math.round(dmg * 0.35)),
        durationSeconds: 3.2,
        id: `bmhaz-${nextIdRef.value++}`,
        kind: "flame",
        ownerTeam: "enemy",
        position: center,
        radius: 1.15,
        remainingSeconds: 3.2,
        tickAccumulator: 0,
        tickIntervalSeconds: 0.7,
      });
    }
    return out;
  }

  if (slot.bossSignature === "gravity-singularity") {
    out.activeMechanic = {
      center: { ...bossPos },
      damage: Math.round(dmg * 1.25),
      kind: "gravity-singularity",
      phase: "pull",
      pullRadius: BOSS_ATTACK_GEOMETRY.gravityPullRadius,
      remainingSeconds: 0.85,
      slamRadius: BOSS_ATTACK_GEOMETRY.gravitySlamRadius,
    };
    return out;
  }

  if (slot.bossSignature === "rotating-curtain") {
    const spin = patternStep * 0.35;
    const speed = 5.6;
    for (let i = 0; i < BOSS_ATTACK_GEOMETRY.curtainCount; i += 1) {
      if (i % 6 === 5) continue;
      const angle =
        spin + (i * Math.PI * 2) / BOSS_ATTACK_GEOMETRY.curtainCount;
      out.projectiles.push({
        color: boss.accentColor,
        damage: dmg,
        distanceTraveled: 0,
        id: `bcurtain-${nextIdRef.value++}`,
        maxRange: 11,
        position: { ...bossPos },
        radius: 0.27,
        remainingSeconds: 2.5,
        velocity: {
          x: Math.cos(angle) * speed,
          y: Math.sin(angle) * speed,
        },
      });
    }
    return out;
  }

  if (slot.bossSignature === "summon-ward-pylons") {
    out.spawnPylonCount = 2;
    out.effects.push({
      affinity: null,
      angle: 0,
      color: "#eab308",
      durationSeconds: 0.48,
      id: `bpylonfx-${nextIdRef.value++}`,
      kind: "nova",
      origin: { ...bossPos },
      radius: BOSS_ATTACK_GEOMETRY.pylonSpawnRadius,
      remainingSeconds: 0.48,
    });
    return out;
  }

  if (slot.bossSignature === "arena-wall-sweep") {
    const gapOffset = patternStep % 2 === 0 ? -1.4 : 1.5;
    out.activeMechanic = {
      axis: "vertical",
      damage: dmg,
      durationSeconds: 1.75,
      gapCenter: bossPos.y + gapOffset,
      gapHalfWidth: 1.35,
      hitPlayer: false,
      kind: "arena-wall-sweep",
      origin: { x: bossPos.x - 5.2, y: bossPos.y },
      remainingSeconds: 1.75,
      spanHalfLength: 4.5,
      sweepDistance: 10.4,
    };
    return out;
  }

  if (slot.bossSignature === "echo-afterimage") {
    const echoes = [0.35, 0.7, 1.05].map((t, i) => ({
      center: {
        x: bossPos.x + (targetPos.x - bossPos.x) * t,
        y: bossPos.y + (targetPos.y - bossPos.y) * t,
      },
      triggerAtElapsed: 0.45 + i * 0.35,
    }));
    out.activeMechanic = {
      damage: dmg,
      detonatedIndices: [],
      durationSeconds: 1.45,
      echoes,
      kind: "echo-afterimage",
      radius: 1.55,
      remainingSeconds: 1.45,
    };
    return out;
  }

  if (slot.bossSignature === "mirror-clones") {
    out.activeMechanic = {
      clones: [
        { x: bossPos.x, y: bossPos.y - 2.4 },
        { x: bossPos.x, y: bossPos.y + 2.4 },
      ],
      damage: Math.max(8, Math.round(dmg * 0.85)),
      durationSeconds: 1.35,
      firedVolley: false,
      kind: "mirror-clones",
      remainingSeconds: 1.35,
    };
    return out;
  }

  if (slot.bossSignature === "volley-orb") {
    const speed = 4.5;
    out.projectiles.push({
      color: "#eab308",
      damage: Math.round(dmg * 1.25),
      distanceTraveled: 0,
      homingTurnRate: 1.35,
      id: `bvolley-${nextIdRef.value++}`,
      maxRange: 13,
      position: { ...bossPos },
      radius: 0.46,
      remainingSeconds: 3.2,
      velocity: { x: dir.x * speed, y: dir.y * speed },
    });
    return out;
  }

  if (slot.bossSignature === "checkerboard-blast") {
    out.activeMechanic = {
      center: { ...bossPos },
      cols: BOSS_ATTACK_GEOMETRY.checkerboardCols,
      damage: dmg,
      detonatedRounds: [],
      durationSeconds: 1.9,
      kind: "checkerboard-blast",
      remainingSeconds: 1.9,
      rows: BOSS_ATTACK_GEOMETRY.checkerboardRows,
      tileSize: BOSS_ATTACK_GEOMETRY.checkerboardTileSize,
    };
    return out;
  }

  if (slot.bossSignature === "leap-slam") {
    out.events.push("boss-leap");
    const dx = targetPos.x - bossPos.x;
    const dy = targetPos.y - bossPos.y;
    const dist = Math.hypot(dx, dy);
    const clampedDist = Math.min(dist, BOSS_ATTACK_GEOMETRY.leapMaxRange);
    const landingPos =
      dist > 0.01
        ? {
            x: bossPos.x + (dx / dist) * clampedDist,
            y: bossPos.y + (dy / dist) * clampedDist,
          }
        : { ...bossPos };
    out.activeMechanic = {
      damage: Math.round(dmg * 1.25),
      detonated: false,
      durationSeconds: BOSS_ATTACK_GEOMETRY.leapDurationSeconds,
      kind: "leap-slam",
      landingRadius: BOSS_ATTACK_GEOMETRY.leapSlamRadius,
      remainingSeconds: BOSS_ATTACK_GEOMETRY.leapDurationSeconds,
      startPos: { ...bossPos },
      targetPos: landingPos,
    };
    return out;
  }

  if (slot.bossSignature === "donut-ring") {
    out.activeMechanic = {
      center: { ...bossPos },
      damage: Math.round(dmg * 1.25),
      detonated: false,
      durationSeconds: 0.62,
      innerSafeRadius: BOSS_ATTACK_GEOMETRY.donutInnerSafeRadius,
      kind: "donut-ring",
      outerRadius: BOSS_ATTACK_GEOMETRY.donutOuterRadius,
      remainingSeconds: 0.62,
    };
    return out;
  }

  if (slot.bossSignature === "pie-sweep") {
    out.activeMechanic = {
      baseAngleRad: baseAngle,
      center: { ...bossPos },
      coneHalfAngleRad: BOSS_ATTACK_GEOMETRY.pieWedgeHalfAngleRad,
      damage: dmg,
      detonatedWedges: [],
      durationSeconds: 2.1,
      kind: "pie-sweep",
      radius: BOSS_ATTACK_GEOMETRY.pieRadius,
      remainingSeconds: 2.1,
      wedgeCount: 3,
    };
    return out;
  }

  if (slot.bossSignature === "rotating-cross-laser") {
    out.activeMechanic = {
      baseAngleRad: patternStep % 2 === 0 ? 0 : Math.PI / 4,
      damage: Math.max(8, Math.round(dmg * 0.75)),
      durationSeconds: 2.0,
      kind: "rotating-cross-laser",
      length: BOSS_ATTACK_GEOMETRY.crossLaserLength,
      remainingSeconds: 2.0,
      rotateDirection: patternStep % 2 === 0 ? 1 : -1,
      sweepArcRad: BOSS_ATTACK_GEOMETRY.crossLaserSweepArcRad,
      tickCooldownSeconds: 0,
    };
    return out;
  }

  if (slot.bossSignature === "fissure-lines") {
    out.activeMechanic = {
      angleRad: baseAngle,
      damage: dmg,
      detonatedBatches: [],
      durationSeconds: 1.0,
      kind: "fissure-lines",
      length: BOSS_ATTACK_GEOMETRY.fissureLength,
      origin: { ...bossPos },
      remainingSeconds: 1.0,
      width: BOSS_ATTACK_GEOMETRY.fissureWidth,
    };
    return out;
  }

  if (slot.bossSignature === "minefield-bombs") {
    out.activeMechanic = {
      bombs: BOSS_ATTACK_GEOMETRY.mineOffsets.map((off, idx) => ({
        center: { x: bossPos.x + off.x, y: bossPos.y + off.y },
        triggerAtElapsed: 0.7 + idx * 0.25,
      })),
      damage: dmg,
      detonatedIndices: [],
      durationSeconds: 2.1,
      kind: "minefield-bombs",
      radius: BOSS_ATTACK_GEOMETRY.mineRadius,
      remainingSeconds: 2.1,
    };
    return out;
  }

  if (slot.bossSignature === "sniper-lockon") {
    out.activeMechanic = {
      damage: Math.round(dmg * 1.4),
      durationSeconds: 1.15,
      fired: false,
      kind: "sniper-lockon",
      lockedAngleRad: null,
      range: BOSS_ATTACK_GEOMETRY.sniperRange,
      remainingSeconds: 1.15,
    };
    return out;
  }

  if (slot.bossSignature === "double-helix-spiral") {
    out.activeMechanic = {
      damage: Math.max(7, Math.round(dmg * 0.8)),
      durationSeconds: 1.8,
      fireCooldownSeconds: 0,
      kind: "double-helix-spiral",
      remainingSeconds: 1.8,
      step: 0,
    };
    return out;
  }

  if (slot.bossSignature === "tethered-orb-web") {
    const hs = BOSS_ATTACK_GEOMETRY.orbWebHalfSize;
    out.activeMechanic = {
      damage: Math.max(7, Math.round(dmg * 0.7)),
      durationSeconds: 2.4,
      kind: "tethered-orb-web",
      orbs: [
        { x: bossPos.x - hs, y: bossPos.y - hs * 0.72 },
        { x: bossPos.x + hs, y: bossPos.y - hs * 0.72 },
        { x: bossPos.x + hs, y: bossPos.y + hs * 0.72 },
        { x: bossPos.x - hs, y: bossPos.y + hs * 0.72 },
      ],
      remainingSeconds: 2.4,
      tickCooldownSeconds: 0.35,
    };
    return out;
  }

  if (slot.bossSignature === "wind-push-wave") {
    out.activeMechanic = {
      center: { ...bossPos },
      damage: Math.max(6, Math.round(dmg * 0.55)),
      detonated: false,
      direction: dir,
      durationSeconds: 0.85,
      kind: "wind-push-wave",
      pushDistance: BOSS_ATTACK_GEOMETRY.windPushDistance,
      radius: BOSS_ATTACK_GEOMETRY.windPushRadius,
      remainingSeconds: 0.85,
    };
    return out;
  }

  if (slot.bossSignature === "sticky-web-barrage") {
    const speed = 8.4;
    for (const off of [-0.66, -0.44, -0.22, 0, 0.22, 0.44, 0.66]) {
      const angle = baseAngle + off;
      out.projectiles.push({
        color: "#e2e8f0",
        damage: Math.max(5, Math.round(dmg * 0.55)),
        distanceTraveled: 0,
        id: `bweb-${nextIdRef.value++}`,
        maxRange: 10.8,
        position: { ...bossPos },
        radius: 0.31,
        remainingSeconds: 2.3,
        slowDurationSeconds: 2.4,
        slowRatio: 0.55,
        spawnWebOnHit: true,
        velocity: { x: Math.cos(angle) * speed, y: Math.sin(angle) * speed },
      });
    }
    const zones = [
      { pos: { ...targetPos }, radius: 1.85 },
      { pos: { x: targetPos.x + 1.9, y: targetPos.y + 1.05 }, radius: 1.55 },
      { pos: { x: targetPos.x - 1.7, y: targetPos.y - 1.1 }, radius: 1.55 },
    ];
    for (const zone of zones) {
      out.groundHazards.push({
        color: "#cbd5e1",
        damagePerTick: Math.max(2, Math.round(dmg * 0.2)),
        durationSeconds: 5.0,
        id: `bwebzone-${nextIdRef.value++}`,
        kind: "web",
        ownerTeam: "enemy",
        position: zone.pos,
        radius: zone.radius,
        remainingSeconds: 5.0,
        slowRatio: 0.55,
        tickAccumulator: 0,
        tickIntervalSeconds: 0.75,
      });
      out.effects.push({
        affinity: null,
        angle: 0,
        color: "#cbd5e1",
        durationSeconds: 0.4,
        id: `bwebfx-${nextIdRef.value++}`,
        kind: "nova",
        origin: zone.pos,
        radius: zone.radius,
        remainingSeconds: 0.4,
      });
    }
    return out;
  }

  const exec = executeEnemyPowerSlot(
    slot.enemySlot,
    bossPos,
    targetPos,
    dmg,
    boss.accentColor,
    nextIdRef,
    patternStep,
  );
  if (!slot.bossSignature) {
    out.events.push("boss-slam");
  }
  out.aoeBursts.push(...exec.aoeBursts);
  out.beamStrikes.push(...exec.beamStrikes);
  out.effects.push(...exec.effects);
  out.groundHazards.push(...exec.groundHazards);
  out.projectiles.push(...exec.projectiles);
  out.summonedAdds += exec.summonedAdds;
  return out;
}

/**
 * Triggers a boss phase transition effect (`roar-shockwave`, `ward-pylons`, `add-wave`, `cataclysm-storm`).
 */
function triggerPhaseTransitionBeat(
  transition: BossPhaseTransitionId,
  boss: BossConstructBlueprint,
  bossPos: GridPoint,
  playerPos: GridPoint,
  nextIdRef: { value: number },
  out: {
    aoeBursts: StepBossEncounterResult["aoeBursts"];
    effects: ActiveAttackEffect[];
    events: BossCombatAudioEvent[];
    groundHazards: GroundHazard[];
    invulnerableSeconds: number;
    spawnPylonCount: number;
    summonedAdds: number;
  },
): void {
  if (transition === "ward-pylons") {
    out.spawnPylonCount += 2;
    out.invulnerableSeconds = Math.max(out.invulnerableSeconds, 0.8);
    out.effects.push({
      affinity: null,
      angle: 0,
      color: "#eab308",
      durationSeconds: 0.55,
      id: `btrans-pylon-${nextIdRef.value++}`,
      kind: "nova",
      origin: { ...bossPos },
      radius: BOSS_ATTACK_GEOMETRY.roarShockwaveRadius,
      remainingSeconds: 0.55,
    });
    return;
  }

  if (transition === "add-wave") {
    out.summonedAdds += 3;
    out.invulnerableSeconds = Math.max(out.invulnerableSeconds, 0.9);
  }

  if (transition === "cataclysm-storm") {
    const storm = executeBossAttackSlot(
      boss,
      {
        bossSignature: "meteor-cataclysm",
        enemySlot: {
          draft: createDefaultSandboxDraft(),
          label: "Cataclysm Storm",
        },
        label: "Cataclysm Storm",
      },
      bossPos,
      playerPos,
      nextIdRef,
      0,
    );
    out.aoeBursts.push(...storm.aoeBursts);
    out.effects.push(...storm.effects);
    out.groundHazards.push(...storm.groundHazards);
  }

  // Default & accompaniment: Phase Roar Shockwave
  out.events.push("boss-roar");
  out.invulnerableSeconds = Math.max(out.invulnerableSeconds, 1.0);
  if (!boss.warnBeforeRoar)
    out.aoeBursts.push({
      center: { ...bossPos },
      color: boss.accentColor,
      damage: Math.max(6, Math.round(boss.stats.attackDamage * 0.6)),
      radius: BOSS_ATTACK_GEOMETRY.roarShockwaveRadius,
    });
  out.effects.push({
    affinity: null,
    angle: 0,
    color: boss.accentColor,
    durationSeconds: 0.5,
    id: `btrans-roar-${nextIdRef.value++}`,
    kind: "nova",
    origin: { ...bossPos },
    radius: BOSS_ATTACK_GEOMETRY.roarShockwaveRadius,
    remainingSeconds: 0.5,
  });
}

/**
 * Advances a full Boss Lab encounter for `dt` seconds:
 * - Syncs living Tethered Ward Pylons (shattering the last pylon stuns & exposes the boss!)
 * - Checks HP thresholds for Phase 2 / Phase 3 transitions & Hades-style `rebirth-bar`
 * - Steps active multi-frame boss mechanics (Sweeping Lasers, Shockwave Rings, Safe-Spot Cataclysm, Triple Dash, Gravity Pull → Slam)
 * - Enforces Wizard-of-Legend attack cadence (`attacksBeforeRecovery` → `vulnerableRemainingSeconds` punish window)
 * - Delegates locomotion & standard powers to `stepEnemyConstructBehavior`.
 */
export function stepBossEncounter(params: {
  attackCooldownSeconds: number;
  behaviorState: ReturnType<typeof createInitialBehaviorRuntime>;
  boss: BossConstructBlueprint;
  bossPos: GridPoint;
  bossRuntime: BossEncounterRuntime;
  dt: number;
  facing: -1 | 1;
  health: number;
  homePoint: GridPoint;
  livingEnemyIds: ReadonlySet<string>;
  maxHealth: number;
  nextIdRef: { value: number };
  patrolPhase: number;
  playerPos: GridPoint;
  resolveCollision: (pt: GridPoint) => GridPoint;
  speedMult: number;
  stunRemainingSeconds: number;
  telegraphRemainingSeconds: number;
  telegraphTarget: GridPoint | null;
}): StepBossEncounterResult {
  const {
    boss,
    dt,
    homePoint,
    maxHealth,
    nextIdRef,
    playerPos,
    resolveCollision,
  } = params;
  let pos = params.bossPos;
  let health = params.health;
  let facing = params.facing;
  let stunRemaining = params.stunRemainingSeconds;
  let attackCooldown = Math.max(0, params.attackCooldownSeconds - dt);
  let telegraphRemaining = params.telegraphRemainingSeconds;
  let telegraphTarget = params.telegraphTarget;
  const runtime: BossEncounterRuntime = {
    ...params.bossRuntime,
    activeMechanic: params.bossRuntime.activeMechanic
      ? structuredClone(params.bossRuntime.activeMechanic)
      : null,
    elapsedFightSeconds: params.bossRuntime.elapsedFightSeconds + dt,
    invulnerableTransitionSeconds: Math.max(
      0,
      params.bossRuntime.invulnerableTransitionSeconds - dt,
    ),
    perimeterHazardCooldownSeconds: Math.max(
      0,
      params.bossRuntime.perimeterHazardCooldownSeconds - dt,
    ),
    postureMeter: Math.max(
      0,
      params.bossRuntime.postureMeter -
        dt * (3 + 5 * (params.health / Math.max(1, params.maxHealth))),
    ),
    pylonEnemyIds: [...params.bossRuntime.pylonEnemyIds],
    rangedPressure: params.bossRuntime.rangedPressure ?? 0,
    reactiveCloserCooldownSeconds: Math.max(
      0,
      (params.bossRuntime.reactiveCloserCooldownSeconds ?? 0) - dt,
    ),
    triggeredPhaseIndices: [...params.bossRuntime.triggeredPhaseIndices],
    vulnerableRemainingSeconds: Math.max(
      0,
      params.bossRuntime.vulnerableRemainingSeconds - dt,
    ),
  };

  // Track ranged-attack pressure so every boss reacts aggressively to ranged kiting
  // by closing the distance faster with its leap or dash closer.
  const preStepDist = Math.hypot(playerPos.x - pos.x, playerPos.y - pos.y);
  const prevHp = params.bossRuntime.lastKnownHealth ?? params.health;
  let rangedPressure = runtime.rangedPressure ?? 0;
  if (params.health < prevHp && preStepDist > 4.2) {
    rangedPressure = Math.min(6, rangedPressure + 1.25);
  }
  if (preStepDist > 5.5) {
    rangedPressure = Math.min(6, rangedPressure + dt * 0.45);
  } else if (preStepDist <= 4.0) {
    rangedPressure = Math.max(0, rangedPressure - dt * 1.1);
  }
  runtime.rangedPressure = rangedPressure;
  runtime.lastKnownHealth = params.health;
  if (rangedPressure >= 1.2 && preStepDist > 4.6 && attackCooldown > 0) {
    // Tick cooldown 1.6x faster under sustained ranged fire so the boss closes in sooner.
    attackCooldown = Math.max(0, attackCooldown - dt * 0.6);
  }

  const aoeBursts: StepBossEncounterResult["aoeBursts"] = [];
  const beamStrikes: StepBossEncounterResult["beamStrikes"] = [];
  const effects: ActiveAttackEffect[] = [];
  const events: BossCombatAudioEvent[] = [];
  const groundHazards: GroundHazard[] = [];
  const projectiles: EnemyProjectile[] = [];
  let playerPullDisplacement: GridPoint = { x: 0, y: 0 };
  let spawnPylonCount = 0;
  let summonedAdds = 0;
  let phaseTransitionBanner: string | null = null;

  // 1. Check Tethered Ward Pylons — if the player just broke the last pylon, expose the boss!
  if (runtime.pylonEnemyIds.length > 0) {
    const remainingPylons = runtime.pylonEnemyIds.filter((id) =>
      params.livingEnemyIds.has(id),
    );
    if (remainingPylons.length === 0) {
      runtime.chargingRoar = false;
      runtime.invulnerableTransitionSeconds = 0;
      runtime.vulnerableRemainingSeconds = Math.max(
        runtime.vulnerableRemainingSeconds,
        2.2,
      );
      stunRemaining = Math.max(stunRemaining, 1.4);
      telegraphRemaining = 0;
      telegraphTarget = null;
      runtime.activeMechanic = null;
      phaseTransitionBanner = "WARD SHATTERED · BOSS EXPOSED!";
    }
    runtime.pylonEnemyIds = remainingPylons;
  }

  // 2. Check Hades-style Rebirth Bar if health hit <= 1
  const rebirthPhaseIdx = boss.phases.findIndex(
    (p, idx) => idx > 0 && p.transition === "rebirth-bar",
  );
  if (
    rebirthPhaseIdx > 0 &&
    !runtime.rebirthTriggered &&
    health <= Math.max(1, maxHealth * 0.04)
  ) {
    runtime.rebirthTriggered = true;
    runtime.activePhaseIndex = rebirthPhaseIdx;
    if (!runtime.triggeredPhaseIndices.includes(rebirthPhaseIdx)) {
      runtime.triggeredPhaseIndices.push(rebirthPhaseIdx);
    }
    runtime.nextSlotIndex = 0;
    runtime.attacksSinceRecovery = 0;
    runtime.activeMechanic = null;
    runtime.chargingRoar = false;
    telegraphRemaining = 0;
    telegraphTarget = null;
    health = Math.round(maxHealth * 0.6);
    const transOut = {
      aoeBursts,
      effects,
      events,
      groundHazards,
      invulnerableSeconds: 1.3,
      spawnPylonCount: 0,
      summonedAdds: 0,
    };
    triggerPhaseTransitionBeat(
      "roar-shockwave",
      boss,
      pos,
      playerPos,
      nextIdRef,
      transOut,
    );
    runtime.invulnerableTransitionSeconds = transOut.invulnerableSeconds;
    phaseTransitionBanner = `${boss.phases[rebirthPhaseIdx]?.title ?? "PHASE 2"} · REBORN!`;
  }

  // 3. Check standard HP threshold phase transitions
  // Compare in HP units: (176 / 320) * 100 rounds above 55.
  for (
    let idx = boss.phases.length - 1;
    idx > runtime.activePhaseIndex;
    idx -= 1
  ) {
    const phaseCfg = boss.phases[idx];
    if (!phaseCfg || phaseCfg.transition === "rebirth-bar") continue;
    if (
      health * 100 <= phaseCfg.triggerHpPercent * maxHealth &&
      !runtime.triggeredPhaseIndices.includes(idx)
    ) {
      runtime.triggeredPhaseIndices.push(idx);
      runtime.activePhaseIndex = idx;
      runtime.nextSlotIndex = 0;
      runtime.attacksSinceRecovery = 0;
      runtime.activeMechanic = null;
      telegraphRemaining = 0;
      telegraphTarget = null;
      const transOut = {
        aoeBursts,
        effects,
        events,
        groundHazards,
        invulnerableSeconds: 0,
        spawnPylonCount: 0,
        summonedAdds: 0,
      };
      triggerPhaseTransitionBeat(
        phaseCfg.transition,
        boss,
        pos,
        playerPos,
        nextIdRef,
        transOut,
      );
      runtime.invulnerableTransitionSeconds = Math.max(
        runtime.invulnerableTransitionSeconds,
        transOut.invulnerableSeconds,
      );
      spawnPylonCount += transOut.spawnPylonCount;
      summonedAdds += transOut.summonedAdds;
      phaseTransitionBanner = phaseCfg.title;
      break;
    }
  }

  // A threshold crossed by a melee hit must not immediately damage its attacker.
  if (
    boss.warnBeforeRoar &&
    phaseTransitionBanner &&
    runtime.invulnerableTransitionSeconds > 0 &&
    !spawnPylonCount
  ) {
    runtime.chargingRoar = true;
    runtime.vulnerableRemainingSeconds = 0;
    attackCooldown = 0.65;
  }
  if (runtime.chargingRoar && runtime.invulnerableTransitionSeconds < 1e-6) {
    runtime.chargingRoar = false;
    events.push("boss-slam");
    aoeBursts.push({
      center: { ...pos },
      color: boss.accentColor,
      damage: Math.max(6, Math.round(boss.stats.attackDamage * 0.8)),
      radius: BOSS_ATTACK_GEOMETRY.roarShockwaveRadius,
    });
    attackCooldown = 0.65;
  }

  // 4. Passive Boss Trait: Shrinking Perimeter hazards
  if (
    boss.bossTraits.includes("arena-ring-hazards") &&
    runtime.perimeterHazardCooldownSeconds <= 0
  ) {
    runtime.perimeterHazardCooldownSeconds = 4.2;
    const angle = runtime.elapsedFightSeconds * 1.3;
    const hazPt = resolveCollision({
      x: homePoint.x + Math.cos(angle) * 5.2,
      y: homePoint.y + Math.sin(angle) * 3.5,
    });
    groundHazards.push({
      color: boss.accentColor,
      damagePerTick: Math.max(4, Math.round(boss.stats.attackDamage * 0.3)),
      durationSeconds: 4.5,
      id: `bperim-${nextIdRef.value++}`,
      kind: "flame",
      ownerTeam: "enemy",
      position: hazPt,
      radius: 1.25,
      remainingSeconds: 4.5,
      tickAccumulator: 0,
      tickIntervalSeconds: 0.7,
    });
  }

  const enrageSpeedMult =
    boss.bossTraits.includes("enrage-timer") &&
    runtime.elapsedFightSeconds >= 45
      ? 1.25
      : 1;
  const enemyConstruct = projectBossPhaseToEnemyConstruct(
    boss,
    runtime.activePhaseIndex,
  );
  let behaviorState = params.behaviorState;

  const advanceCadenceAfterAttack = () => {
    runtime.attacksSinceRecovery += 1;
    if (
      boss.stats.recoveryWindowSeconds > 0 &&
      boss.stats.attacksBeforeRecovery > 0 &&
      runtime.attacksSinceRecovery >= boss.stats.attacksBeforeRecovery
    ) {
      runtime.attacksSinceRecovery = 0;
      runtime.vulnerableRemainingSeconds = boss.stats.recoveryWindowSeconds;
      attackCooldown = Math.max(
        attackCooldown,
        boss.stats.recoveryWindowSeconds + 0.35,
      );
    } else {
      attackCooldown =
        enemyConstruct.stats.attackCooldownSeconds / enrageSpeedMult;
    }
  };

  // 5. If stunned or in Exhausted Vulnerable Punish Window, hold still so the player can punish!
  if (
    runtime.chargingRoar ||
    stunRemaining > 0 ||
    runtime.vulnerableRemainingSeconds > 0
  ) {
    runtime.activeMechanic = null;
    telegraphRemaining = 0;
    telegraphTarget = null;
    return {
      aoeBursts,
      attackCooldownSeconds: attackCooldown,
      beamStrikes,
      behaviorState,
      bossRuntime: runtime,
      effects,
      enemyConstruct,
      events,
      facing,
      groundHazards,
      health,
      phaseTransitionBanner,
      playerPullDisplacement,
      position: pos,
      projectiles,
      spawnPylonCount,
      stunRemainingSeconds: stunRemaining,
      summonedAdds,
      telegraphRemainingSeconds: 0,
      telegraphTarget: null,
    };
  }

  // 6. Step active multi-frame Boss Signature Mechanic
  if (runtime.activeMechanic) {
    const mech = runtime.activeMechanic;
    if (mech.kind === "sweeping-lasers") {
      mech.remainingSeconds -= dt;
      mech.tickCooldownSeconds -= dt;
      const progress =
        1 - Math.max(0, mech.remainingSeconds) / mech.durationSeconds;
      const a1 = mech.baseAngleRad + progress * mech.sweepArcRad;
      const a2 = a1 + Math.PI * 0.65;
      if (mech.tickCooldownSeconds <= 0) {
        mech.tickCooldownSeconds = 0.22;
        for (const a of [a1, a2]) {
          beamStrikes.push({
            color: boss.accentColor,
            damage: mech.damage,
            endPoint: {
              x: pos.x + Math.cos(a) * mech.length,
              y: pos.y + Math.sin(a) * mech.length,
            },
            origin: { ...pos },
            width: BOSS_ATTACK_GEOMETRY.laserWidth,
          });
        }
      }
      if (mech.remainingSeconds <= 0) {
        runtime.activeMechanic = null;
        advanceCadenceAfterAttack();
      }
    } else if (mech.kind === "shockwave-rings") {
      mech.remainingSeconds -= dt;
      const elapsed = mech.durationSeconds - Math.max(0, mech.remainingSeconds);
      const dist = Math.hypot(
        playerPos.x - mech.center.x,
        playerPos.y - mech.center.y,
      );
      for (const [waveIdx, delay] of [
        [0, 0],
        [1, 0.28],
        [2, 0.56],
      ] as const) {
        const waveAge = elapsed - delay;
        if (waveAge <= 0 || mech.hitWaveIndices.includes(waveIdx)) continue;
        const waveR = Math.min(
          mech.maxRadius,
          (waveAge / Math.max(0.25, mech.durationSeconds - 0.56)) *
            mech.maxRadius,
        );
        if (
          Math.abs(dist - waveR) <=
          BOSS_ATTACK_GEOMETRY.shockwaveRingHalfThickness
        ) {
          mech.hitWaveIndices.push(waveIdx);
          aoeBursts.push({
            center: { ...playerPos },
            color: boss.accentColor,
            damage: mech.damage,
            radius: 0.6,
          });
        }
      }
      if (mech.remainingSeconds <= 0) {
        runtime.activeMechanic = null;
        advanceCadenceAfterAttack();
      }
    } else if (mech.kind === "safe-zone-cataclysm") {
      mech.remainingSeconds -= dt;
      if (mech.remainingSeconds <= 0 && !mech.detonated) {
        mech.detonated = true;
        const distFromBoss = Math.hypot(
          playerPos.x - mech.center.x,
          playerPos.y - mech.center.y,
        );
        const distFromSafe = Math.hypot(
          playerPos.x - mech.safeCenter.x,
          playerPos.y - mech.safeCenter.y,
        );
        if (
          distFromBoss <= mech.arenaRadius &&
          distFromSafe > mech.safeRadius + 0.25
        ) {
          aoeBursts.push({
            center: { ...playerPos },
            color: "#dc2626",
            damage: mech.damage,
            radius: 0.8,
          });
        }
        effects.push({
          affinity: null,
          angle: 0,
          color: "#dc2626",
          durationSeconds: 0.45,
          id: `bcataclysm-${nextIdRef.value++}`,
          kind: "nova",
          origin: { ...mech.center },
          radius: mech.arenaRadius,
          remainingSeconds: 0.45,
        });
        runtime.activeMechanic = null;
        advanceCadenceAfterAttack();
      }
    } else if (mech.kind === "triple-dash-chain") {
      mech.passRemainingSeconds -= dt;
      if (mech.passPhase === "dashing") {
        // Derive speed directly from the telegraphed pass distance so the boss
        // never slides past its own telegraph lane in faster phases.
        const dashSpeed =
          BOSS_ATTACK_GEOMETRY.dashPassDistance /
          BOSS_ATTACK_GEOMETRY.dashPassDurationSeconds;
        const intended = {
          x: pos.x + mech.dashDir.x * dashSpeed * dt,
          y: pos.y + mech.dashDir.y * dashSpeed * dt,
        };
        const resolved = resolveCollision(intended);
        const crashed =
          Math.hypot(resolved.x - intended.x, resolved.y - intended.y) > 0.04;
        pos = resolved;
        if (
          Math.hypot(playerPos.x - pos.x, playerPos.y - pos.y) <=
          BOSS_ATTACK_GEOMETRY.dashHitRadius
        ) {
          aoeBursts.push({
            center: { ...pos },
            color: boss.accentColor,
            damage: mech.damage,
            radius: BOSS_ATTACK_GEOMETRY.dashHitRadius,
          });
        }
        const shouldEmitTrailNode =
          !mech.lastTrailPos ||
          Math.hypot(
            pos.x - mech.lastTrailPos.x,
            pos.y - mech.lastTrailPos.y,
          ) >= 0.58;
        if (shouldEmitTrailNode) {
          mech.lastTrailPos = { ...pos };
          groundHazards.push({
            color: boss.accentColor,
            damagePerTick: Math.max(3, Math.round(mech.damage * 0.3)),
            durationSeconds: 2.2,
            id: `bdashtrail-${nextIdRef.value++}`,
            kind: "flame",
            ownerTeam: "enemy",
            position: { ...pos },
            radius: 0.78,
            remainingSeconds: 2.2,
            tickAccumulator: 0,
            tickIntervalSeconds: 0.65,
            trailGroupId:
              mech.trailGroupId ?? `bdash-${boss.id}-p${mech.currentPass}`,
          });
        }
        if (crashed && boss.bossTraits.includes("baitable-dash-stun")) {
          // Crabtaur mechanic: baited into crashing into arena wall/obstacle!
          runtime.activeMechanic = null;
          runtime.vulnerableRemainingSeconds = 2.2;
          stunRemaining = Math.max(stunRemaining, 1.8);
          phaseTransitionBanner = "CRASHED · STUNNED!";
        } else if (mech.passRemainingSeconds <= 0) {
          if (mech.currentPass >= mech.totalPasses) {
            runtime.activeMechanic = null;
            advanceCadenceAfterAttack();
          } else {
            mech.currentPass += 1;
            mech.lastTrailPos = undefined;
            mech.trailGroupId = `bdash-${nextIdRef.value++}-p${mech.currentPass}`;
            mech.passPhase = "windup";
            mech.passRemainingSeconds =
              BOSS_ATTACK_GEOMETRY.dashReaimWindupSeconds;
            mech.dashDir = normalizeVec(
              playerPos.x - pos.x,
              playerPos.y - pos.y,
            );
          }
        }
      } else if (mech.passRemainingSeconds <= 0) {
        mech.passPhase = "dashing";
        mech.passRemainingSeconds =
          BOSS_ATTACK_GEOMETRY.dashPassDurationSeconds;
        events.push("boss-dash");
      }
    } else if (mech.kind === "gravity-singularity") {
      mech.remainingSeconds -= dt;
      if (mech.phase === "pull") {
        const d = Math.hypot(
          mech.center.x - playerPos.x,
          mech.center.y - playerPos.y,
        );
        if (d > 0.45 && d <= mech.pullRadius) {
          const pullDir = normalizeVec(
            mech.center.x - playerPos.x,
            mech.center.y - playerPos.y,
          );
          playerPullDisplacement = {
            x: pullDir.x * 2.6 * dt,
            y: pullDir.y * 2.6 * dt,
          };
        }
        if (mech.remainingSeconds <= 0) {
          mech.phase = "slam-windup";
          mech.remainingSeconds = 0.62;
        }
      } else if (mech.remainingSeconds <= 0) {
        aoeBursts.push({
          center: { ...mech.center },
          color: "#7e22ce",
          damage: mech.damage,
          radius: mech.slamRadius,
        });
        effects.push({
          affinity: null,
          angle: 0,
          color: "#7e22ce",
          durationSeconds: 0.42,
          id: `bgravslam-${nextIdRef.value++}`,
          kind: "nova",
          origin: { ...mech.center },
          radius: mech.slamRadius,
          remainingSeconds: 0.42,
        });
        runtime.activeMechanic = null;
        advanceCadenceAfterAttack();
      }
    } else if (mech.kind === "arena-wall-sweep") {
      mech.remainingSeconds -= dt;
      const progress =
        1 -
        Math.max(0, mech.remainingSeconds) /
          Math.max(0.05, mech.durationSeconds);
      const wallX = mech.origin.x + progress * mech.sweepDistance;
      const inWallBand = Math.abs(playerPos.x - wallX) <= 0.55;
      const inVerticalSpan =
        Math.abs(playerPos.y - mech.origin.y) <= mech.spanHalfLength;
      const inSafeGap =
        Math.abs(playerPos.y - mech.gapCenter) <= mech.gapHalfWidth;
      if (!mech.hitPlayer && inWallBand && inVerticalSpan && !inSafeGap) {
        mech.hitPlayer = true;
        aoeBursts.push({
          center: { ...playerPos },
          color: "#f59e0b",
          damage: mech.damage,
          radius: 0.7,
        });
      }
      if (mech.remainingSeconds <= 0) {
        runtime.activeMechanic = null;
        advanceCadenceAfterAttack();
      }
    } else if (mech.kind === "echo-afterimage") {
      mech.remainingSeconds -= dt;
      const elapsed = mech.durationSeconds - Math.max(0, mech.remainingSeconds);
      mech.echoes.forEach((echo, idx) => {
        if (
          elapsed >= echo.triggerAtElapsed &&
          !mech.detonatedIndices.includes(idx)
        ) {
          mech.detonatedIndices.push(idx);
          aoeBursts.push({
            center: { ...echo.center },
            color: "#7e22ce",
            damage: mech.damage,
            radius: mech.radius,
          });
          effects.push({
            affinity: null,
            angle: 0,
            color: "#7e22ce",
            durationSeconds: 0.36,
            id: `becho-${nextIdRef.value++}`,
            kind: "nova",
            origin: { ...echo.center },
            radius: mech.radius,
            remainingSeconds: 0.36,
          });
        }
      });
      if (mech.remainingSeconds <= 0) {
        runtime.activeMechanic = null;
        advanceCadenceAfterAttack();
      }
    } else if (mech.kind === "mirror-clones") {
      mech.remainingSeconds -= dt;
      if (
        !mech.firedVolley &&
        mech.remainingSeconds <= mech.durationSeconds * 0.52
      ) {
        mech.firedVolley = true;
        const origins = [pos, ...mech.clones];
        for (const origin of origins) {
          const d = normalizeVec(
            playerPos.x - origin.x,
            playerPos.y - origin.y,
          );
          projectiles.push({
            color: boss.accentColor,
            damage: mech.damage,
            distanceTraveled: 0,
            id: `bmirror-${nextIdRef.value++}`,
            maxRange: 11,
            position: { ...origin },
            radius: 0.27,
            remainingSeconds: 2.2,
            velocity: { x: d.x * 6.4, y: d.y * 6.4 },
          });
        }
      }
      if (mech.remainingSeconds <= 0) {
        runtime.activeMechanic = null;
        advanceCadenceAfterAttack();
      }
    } else if (mech.kind === "checkerboard-blast") {
      mech.remainingSeconds -= dt;
      const elapsed = mech.durationSeconds - Math.max(0, mech.remainingSeconds);
      const roundDefs: Array<{ parity: 0 | 1; triggerAt: number }> = [
        { parity: 0, triggerAt: 0.85 },
        { parity: 1, triggerAt: 1.65 },
      ];
      for (const [rIdx, rd] of roundDefs.entries()) {
        if (elapsed >= rd.triggerAt && !mech.detonatedRounds.includes(rIdx)) {
          mech.detonatedRounds.push(rIdx);
          const halfW = (mech.cols * mech.tileSize) / 2;
          const halfH = (mech.rows * mech.tileSize) / 2;
          const localX = playerPos.x - (mech.center.x - halfW);
          const localY = playerPos.y - (mech.center.y - halfH);
          const col = Math.floor(localX / mech.tileSize);
          const row = Math.floor(localY / mech.tileSize);
          if (
            col >= 0 &&
            col < mech.cols &&
            row >= 0 &&
            row < mech.rows &&
            (col + row) % 2 === rd.parity
          ) {
            aoeBursts.push({
              center: { ...playerPos },
              color: "#dc2626",
              damage: mech.damage,
              radius: 0.7,
            });
          }
        }
      }
      if (mech.remainingSeconds <= 0) {
        runtime.activeMechanic = null;
        advanceCadenceAfterAttack();
      }
    } else if (mech.kind === "donut-ring") {
      mech.remainingSeconds -= dt;
      if (mech.remainingSeconds <= 0 && !mech.detonated) {
        mech.detonated = true;
        events.push("boss-donut-ring");
        const d = Math.hypot(
          playerPos.x - mech.center.x,
          playerPos.y - mech.center.y,
        );
        if (d > mech.innerSafeRadius && d <= mech.outerRadius + 0.25) {
          aoeBursts.push({
            center: { ...playerPos },
            color: "#dc2626",
            damage: mech.damage,
            radius: 0.8,
          });
        }
        effects.push({
          affinity: null,
          angle: 0,
          color: "#dc2626",
          durationSeconds: 0.4,
          id: `bdonut-${nextIdRef.value++}`,
          kind: "nova",
          origin: { ...mech.center },
          radius: mech.outerRadius,
          remainingSeconds: 0.4,
        });
        runtime.activeMechanic = null;
        advanceCadenceAfterAttack();
      }
    } else if (mech.kind === "pie-sweep") {
      mech.remainingSeconds -= dt;
      const elapsed = mech.durationSeconds - Math.max(0, mech.remainingSeconds);
      const stepDur = mech.durationSeconds / mech.wedgeCount;
      for (let w = 0; w < mech.wedgeCount; w += 1) {
        if (
          elapsed >= (w + 0.82) * stepDur &&
          !mech.detonatedWedges.includes(w)
        ) {
          mech.detonatedWedges.push(w);
          const wedgeAngle = mech.baseAngleRad + w * (Math.PI / 2);
          const d = Math.hypot(
            playerPos.x - mech.center.x,
            playerPos.y - mech.center.y,
          );
          const pAngle = Math.atan2(
            playerPos.y - mech.center.y,
            playerPos.x - mech.center.x,
          );
          let diff = pAngle - wedgeAngle;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          if (d <= mech.radius && Math.abs(diff) <= mech.coneHalfAngleRad) {
            aoeBursts.push({
              center: { ...playerPos },
              color: "#dc2626",
              damage: mech.damage,
              radius: 0.75,
            });
          }
        }
      }
      if (mech.remainingSeconds <= 0) {
        runtime.activeMechanic = null;
        advanceCadenceAfterAttack();
      }
    } else if (mech.kind === "rotating-cross-laser") {
      mech.remainingSeconds -= dt;
      mech.tickCooldownSeconds -= dt;
      const progress =
        1 - Math.max(0, mech.remainingSeconds) / mech.durationSeconds;
      const rot =
        mech.baseAngleRad + progress * mech.sweepArcRad * mech.rotateDirection;
      if (mech.tickCooldownSeconds <= 0) {
        mech.tickCooldownSeconds = 0.24;
        for (let i = 0; i < 4; i += 1) {
          const a = rot + (i * Math.PI) / 2;
          beamStrikes.push({
            color: boss.accentColor,
            damage: mech.damage,
            endPoint: {
              x: pos.x + Math.cos(a) * mech.length,
              y: pos.y + Math.sin(a) * mech.length,
            },
            origin: { ...pos },
            width: BOSS_ATTACK_GEOMETRY.laserWidth,
          });
        }
      }
      if (mech.remainingSeconds <= 0) {
        runtime.activeMechanic = null;
        advanceCadenceAfterAttack();
      }
    } else if (mech.kind === "fissure-lines") {
      mech.remainingSeconds -= dt;
      const elapsed = mech.durationSeconds - Math.max(0, mech.remainingSeconds);
      const dir = { x: Math.cos(mech.angleRad), y: Math.sin(mech.angleRad) };
      const perp = { x: -dir.y, y: dir.x };
      const batches: Array<{ lanes: number[]; triggerAt: number }> = [
        { lanes: [0], triggerAt: 0.42 },
        { lanes: [-1, 1], triggerAt: 0.82 },
      ];
      for (const [bIdx, b] of batches.entries()) {
        if (elapsed >= b.triggerAt && !mech.detonatedBatches.includes(bIdx)) {
          mech.detonatedBatches.push(bIdx);
          events.push("boss-fissure");
          for (const lane of b.lanes) {
            const start = {
              x:
                mech.origin.x +
                perp.x * lane * BOSS_ATTACK_GEOMETRY.fissureSideOffset,
              y:
                mech.origin.y +
                perp.y * lane * BOSS_ATTACK_GEOMETRY.fissureSideOffset,
            };
            const end = {
              x: start.x + dir.x * mech.length,
              y: start.y + dir.y * mech.length,
            };
            beamStrikes.push({
              color: "#dc2626",
              damage: mech.damage,
              endPoint: end,
              origin: start,
              width: mech.width,
            });
          }
        }
      }
      if (mech.remainingSeconds <= 0) {
        runtime.activeMechanic = null;
        advanceCadenceAfterAttack();
      }
    } else if (mech.kind === "minefield-bombs") {
      mech.remainingSeconds -= dt;
      const elapsed = mech.durationSeconds - Math.max(0, mech.remainingSeconds);
      mech.bombs.forEach((bomb, idx) => {
        if (
          elapsed >= bomb.triggerAtElapsed &&
          !mech.detonatedIndices.includes(idx)
        ) {
          mech.detonatedIndices.push(idx);
          aoeBursts.push({
            center: { ...bomb.center },
            color: "#f97316",
            damage: mech.damage,
            radius: mech.radius,
          });
          effects.push({
            affinity: null,
            angle: 0,
            color: "#f97316",
            durationSeconds: 0.36,
            id: `bmine-${nextIdRef.value++}`,
            kind: "nova",
            origin: { ...bomb.center },
            radius: mech.radius,
            remainingSeconds: 0.36,
          });
        }
      });
      if (mech.remainingSeconds <= 0) {
        runtime.activeMechanic = null;
        advanceCadenceAfterAttack();
      }
    } else if (mech.kind === "sniper-lockon") {
      mech.remainingSeconds -= dt;
      if (mech.remainingSeconds > 0.35 && mech.lockedAngleRad === null) {
        // Track live hero position until the final 0.35s lock beat
        facing = playerPos.x >= pos.x ? 1 : -1;
      } else if (mech.lockedAngleRad === null) {
        mech.lockedAngleRad = Math.atan2(
          playerPos.y - pos.y,
          playerPos.x - pos.x,
        );
      }
      if (mech.remainingSeconds <= 0 && !mech.fired) {
        mech.fired = true;
        const shotA =
          mech.lockedAngleRad ??
          Math.atan2(playerPos.y - pos.y, playerPos.x - pos.x);
        beamStrikes.push({
          color: "#ef4444",
          damage: mech.damage,
          endPoint: {
            x: pos.x + Math.cos(shotA) * mech.range,
            y: pos.y + Math.sin(shotA) * mech.range,
          },
          origin: { ...pos },
          width: 0.55,
        });
        effects.push({
          affinity: null,
          angle: shotA,
          color: "#ef4444",
          durationSeconds: 0.32,
          id: `bsniper-${nextIdRef.value++}`,
          kind: "slash",
          origin: { ...pos },
          radius: mech.range * 0.5,
          remainingSeconds: 0.32,
        });
        runtime.activeMechanic = null;
        advanceCadenceAfterAttack();
      }
    } else if (mech.kind === "double-helix-spiral") {
      mech.remainingSeconds -= dt;
      mech.fireCooldownSeconds -= dt;
      if (mech.fireCooldownSeconds <= 0) {
        mech.fireCooldownSeconds = 0.24;
        const s = mech.step;
        mech.step += 1;
        for (const [armDir, armColor] of [
          [1, boss.accentColor],
          [-1, "#38bdf8"],
        ] as const) {
          for (let i = 0; i < 3; i += 1) {
            const angle = armDir * s * 0.44 + (i * Math.PI * 2) / 3;
            projectiles.push({
              color: armColor,
              damage: mech.damage,
              distanceTraveled: 0,
              id: `bhelix-${nextIdRef.value++}`,
              maxRange: 10.5,
              position: { ...pos },
              radius: 0.24,
              remainingSeconds: 2.3,
              velocity: { x: Math.cos(angle) * 5.2, y: Math.sin(angle) * 5.2 },
            });
          }
        }
      }
      if (mech.remainingSeconds <= 0) {
        runtime.activeMechanic = null;
        advanceCadenceAfterAttack();
      }
    } else if (mech.kind === "tethered-orb-web") {
      mech.remainingSeconds -= dt;
      mech.tickCooldownSeconds -= dt;
      if (mech.tickCooldownSeconds <= 0) {
        mech.tickCooldownSeconds = 0.28;
        for (let i = 0; i < mech.orbs.length; i += 1) {
          const a = mech.orbs[i];
          const b = mech.orbs[(i + 1) % mech.orbs.length];
          if (!a || !b) continue;
          if (pointToSegmentDistance(playerPos, a, b) <= 0.48) {
            aoeBursts.push({
              center: { ...playerPos },
              color: "#38bdf8",
              damage: mech.damage,
              radius: 0.55,
            });
            break;
          }
        }
      }
      if (mech.remainingSeconds <= 0) {
        runtime.activeMechanic = null;
        advanceCadenceAfterAttack();
      }
    } else if (mech.kind === "leap-slam") {
      mech.remainingSeconds -= dt;
      const progress = Math.max(
        0,
        Math.min(
          1,
          1 -
            Math.max(0, mech.remainingSeconds) /
              Math.max(0.05, mech.durationSeconds),
        ),
      );
      const nextPt = {
        x: mech.startPos.x + (mech.targetPos.x - mech.startPos.x) * progress,
        y: mech.startPos.y + (mech.targetPos.y - mech.startPos.y) * progress,
      };
      pos = resolveCollision(nextPt);
      if (Math.abs(mech.targetPos.x - mech.startPos.x) > 0.05) {
        facing = mech.targetPos.x >= mech.startPos.x ? 1 : -1;
      }
      if (mech.remainingSeconds <= 0 && !mech.detonated) {
        mech.detonated = true;
        events.push("boss-slam");
        aoeBursts.push({
          center: { ...pos },
          color: boss.accentColor,
          damage: mech.damage,
          radius: mech.landingRadius,
        });
        effects.push({
          affinity: null,
          angle: 0,
          color: boss.accentColor,
          durationSeconds: 0.42,
          id: `bleap-${nextIdRef.value++}`,
          kind: "nova",
          origin: { ...pos },
          radius: mech.landingRadius,
          remainingSeconds: 0.42,
        });
        runtime.activeMechanic = null;
        advanceCadenceAfterAttack();
      }
    } else if (mech.kind === "wind-push-wave") {
      mech.remainingSeconds -= dt;
      if (mech.remainingSeconds <= 0 && !mech.detonated) {
        mech.detonated = true;
        const d = Math.hypot(
          playerPos.x - mech.center.x,
          playerPos.y - mech.center.y,
        );
        if (d <= mech.radius) {
          playerPullDisplacement = {
            x: mech.direction.x * mech.pushDistance,
            y: mech.direction.y * mech.pushDistance,
          };
          aoeBursts.push({
            center: { ...playerPos },
            color: "#38bdf8",
            damage: mech.damage,
            radius: 0.8,
          });
        }
        effects.push({
          affinity: null,
          angle: Math.atan2(mech.direction.y, mech.direction.x),
          color: "#38bdf8",
          durationSeconds: 0.42,
          id: `bwind-${nextIdRef.value++}`,
          kind: "nova",
          origin: { ...mech.center },
          radius: mech.radius * 0.6,
          remainingSeconds: 0.42,
        });
        runtime.activeMechanic = null;
        advanceCadenceAfterAttack();
      }
    }

    return {
      aoeBursts,
      attackCooldownSeconds: attackCooldown,
      beamStrikes,
      behaviorState,
      bossRuntime: runtime,
      effects,
      enemyConstruct,
      events,
      facing,
      groundHazards,
      health,
      phaseTransitionBanner,
      playerPullDisplacement,
      position: pos,
      projectiles,
      spawnPylonCount,
      stunRemainingSeconds: stunRemaining,
      summonedAdds,
      telegraphRemainingSeconds: 0,
      telegraphTarget: null,
    };
  }

  // 7. Handle active telegraph countdown & execute the current phase's BossAttackSlot!
  if (telegraphRemaining > 0) {
    telegraphRemaining -= dt;
    const pendingSlot = getActiveBossAttackSlot(boss, runtime);
    // Track the player's live position until the final commit window so lazily
    // circling doesn't auto-dodge, while fast dash chains lock slightly earlier
    // so Pass 1 is cleanly sidesteppable.
    const aimLockSeconds =
      pendingSlot?.bossSignature === "triple-dash-chain" ? 0.3 : 0.18;
    if (telegraphRemaining > aimLockSeconds) {
      telegraphTarget = { ...playerPos };
      if (Math.abs(playerPos.x - pos.x) > 0.05) {
        facing = playerPos.x - pos.x > 0 ? 1 : -1;
      }
      // Step forward aggressively during close-range melee slams so the boss closes distance.
      if (pendingSlot && !pendingSlot.bossSignature) {
        const toDist = Math.hypot(playerPos.x - pos.x, playerPos.y - pos.y);
        if (toDist > 1.8) {
          const stepDir = normalizeVec(
            playerPos.x - pos.x,
            playerPos.y - pos.y,
          );
          const lungeStep =
            enemyConstruct.stats.moveSpeed * enrageSpeedMult * 0.9 * dt;
          pos = resolveCollision({
            x: pos.x + stepDir.x * lungeStep,
            y: pos.y + stepDir.y * lungeStep,
          });
        }
      }
    }
    if (telegraphRemaining <= 0) {
      const target = telegraphTarget ?? playerPos;
      const slot = pendingSlot;
      if (slot) {
        const exec = executeBossAttackSlot(
          boss,
          slot,
          pos,
          target,
          nextIdRef,
          runtime.patternStep,
        );
        runtime.activeMechanic = exec.activeMechanic;
        aoeBursts.push(...exec.aoeBursts);
        beamStrikes.push(...exec.beamStrikes);
        effects.push(...exec.effects);
        events.push(...exec.events);
        groundHazards.push(...exec.groundHazards);
        projectiles.push(...exec.projectiles);
        spawnPylonCount += exec.spawnPylonCount;
        summonedAdds += exec.summonedAdds;
        runtime.patternStep += 1;
        const phaseSlotsLen = Math.max(
          1,
          getActiveBossPhase(boss, runtime.activePhaseIndex).attackSlots.length,
        );
        runtime.nextSlotIndex = (runtime.nextSlotIndex + 1) % phaseSlotsLen;
        if (!exec.activeMechanic) {
          advanceCadenceAfterAttack();
        }
      }
      telegraphRemaining = 0;
      telegraphTarget = null;
    }
    return {
      aoeBursts,
      attackCooldownSeconds: attackCooldown,
      beamStrikes,
      behaviorState,
      bossRuntime: runtime,
      effects,
      enemyConstruct,
      events,
      facing,
      groundHazards,
      health,
      phaseTransitionBanner,
      playerPullDisplacement,
      position: pos,
      projectiles,
      spawnPylonCount,
      stunRemainingSeconds: stunRemaining,
      summonedAdds,
      telegraphRemainingSeconds: telegraphRemaining,
      telegraphTarget,
    };
  }

  // 8. Step locomotion & range check via Enemy Lab's construct stepper (with high attackCooldown so we control slot firing)
  const distToPlayer = Math.hypot(playerPos.x - pos.x, playerPos.y - pos.y);
  if (
    distToPlayer <= enemyConstruct.stats.aggroRadius &&
    distToPlayer <= enemyConstruct.stats.attackRange &&
    attackCooldown <= 0
  ) {
    // Under ranged pressure or kiting distance, reactively prioritize a gap-closer
    // (leap-slam or triple-dash-chain) if the current phase has one.
    const activePhaseSlots = getActiveBossPhase(
      boss,
      runtime.activePhaseIndex,
    ).attackSlots;
    const closerIdx = activePhaseSlots.findIndex(
      (slot) =>
        slot.bossSignature === "leap-slam" ||
        slot.bossSignature === "triple-dash-chain",
    );
    const shouldForceCloser =
      closerIdx !== -1 &&
      (runtime.reactiveCloserCooldownSeconds ?? 0) <= 0 &&
      ((runtime.rangedPressure ?? 0) >= 1.2 ||
        (distToPlayer > 6.0 && (runtime.rangedPressure ?? 0) >= 0.65));
    if (shouldForceCloser) {
      runtime.nextSlotIndex = closerIdx;
      runtime.rangedPressure = 0;
      runtime.reactiveCloserCooldownSeconds = 1.15;
    }

    if (Math.abs(playerPos.x - pos.x) > 0.05) {
      facing = playerPos.x - pos.x > 0 ? 1 : -1;
    }
    behaviorState = {
      ...behaviorState,
      shieldAngleRad: Math.atan2(playerPos.y - pos.y, playerPos.x - pos.x),
    };
    return {
      aoeBursts,
      attackCooldownSeconds: attackCooldown,
      beamStrikes,
      behaviorState,
      bossRuntime: runtime,
      effects,
      enemyConstruct,
      events,
      facing,
      groundHazards,
      health,
      phaseTransitionBanner,
      playerPullDisplacement,
      position: pos,
      projectiles,
      spawnPylonCount,
      stunRemainingSeconds: stunRemaining,
      summonedAdds,
      telegraphRemainingSeconds: enemyConstruct.stats.telegraphSeconds,
      telegraphTarget: { ...playerPos },
    };
  }

  const prevPhase = behaviorState.phase;
  const moveStep = stepEnemyConstructBehavior({
    attackCooldownSeconds: 99,
    blueprint: enemyConstruct,
    dt,
    enemyPos: pos,
    facing,
    health,
    homePoint,
    maxHealth,
    nextIdRef,
    patrolPhase: params.patrolPhase,
    playerPos,
    resolveCollision,
    runtime: behaviorState,
    speedMult: params.speedMult * enrageSpeedMult,
    telegraphRemainingSeconds: 0,
    telegraphTarget: null,
  });

  // Baitable Crash Stun on Lunge Dash wall collision
  if (
    prevPhase === "dashing" &&
    boss.bossTraits.includes("baitable-dash-stun") &&
    Math.hypot(moveStep.position.x - pos.x, moveStep.position.y - pos.y) <
      enemyConstruct.stats.moveSpeed * dt * 0.4
  ) {
    runtime.vulnerableRemainingSeconds = 2.2;
    stunRemaining = Math.max(stunRemaining, 1.8);
    phaseTransitionBanner = "CRASHED · STUNNED!";
  }

  pos = moveStep.position;
  health = moveStep.health;
  facing = moveStep.facing;
  behaviorState = moveStep.runtime;
  aoeBursts.push(...moveStep.aoeBursts);
  beamStrikes.push(...moveStep.beamStrikes);
  effects.push(...moveStep.effects);
  groundHazards.push(...moveStep.groundHazards);
  projectiles.push(...moveStep.projectiles);

  return {
    aoeBursts,
    attackCooldownSeconds: attackCooldown,
    beamStrikes,
    behaviorState,
    bossRuntime: runtime,
    effects,
    enemyConstruct,
    events,
    facing,
    groundHazards,
    health,
    phaseTransitionBanner,
    playerPullDisplacement,
    position: pos,
    projectiles,
    spawnPylonCount,
    stunRemainingSeconds: stunRemaining,
    summonedAdds,
    telegraphRemainingSeconds: telegraphRemaining,
    telegraphTarget,
  };
}

/**
 * Helper to check if a point lies inside any beam strike of an active sweeping-lasers mechanic.
 */
export function isPointInSweepingLasers(
  point: GridPoint,
  bossPos: GridPoint,
  mech: Extract<BossActiveMechanic, { kind: "sweeping-lasers" }>,
): boolean {
  const progress =
    1 -
    Math.max(0, mech.remainingSeconds) / Math.max(0.05, mech.durationSeconds);
  const a1 = mech.baseAngleRad + progress * mech.sweepArcRad;
  const a2 = a1 + Math.PI * 0.65;
  for (const a of [a1, a2]) {
    const endPt = {
      x: bossPos.x + Math.cos(a) * mech.length,
      y: bossPos.y + Math.sin(a) * mech.length,
    };
    if (
      pointToSegmentDistance(point, bossPos, endPt) <=
      BOSS_ATTACK_GEOMETRY.laserWidth * 0.55 + 0.35
    ) {
      return true;
    }
  }
  return false;
}
