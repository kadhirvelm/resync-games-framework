import { RANGED_WEAPON_CATALOG } from "../rangedProjectiles";
import type { GridPoint } from "../wandererSimulation";
import { resolveMovementTuning } from "./catalog";
import type {
  EnemyBehaviorRuntime,
  EnemyConstructBlueprint,
  EnemyPowerSlot,
} from "./types";

/** Shared geometry constants so enemy telegraphs and live hitboxes stay in exact parity. */
export const ENEMY_ATTACK_GEOMETRY = {
  beamRange: 7.4,
  burrowEruptRadius: 2.35,
  defenseRadius: 1.4,
  kamikazeBlastRadius: 2.65,
  leapSlamRadius: 2.3,
  meleeForwardOffset: 1.05,
  meleeRadius: 2.15,
  meleeRingRadius: 2.45,
  mortarOffsets: [
    { x: 0, y: 0 },
    { x: 1.5, y: 0.9 },
    { x: -1.4, y: -0.9 },
  ] as const,
  mortarRadius: 1.55,
  spiralCount: 8,
  spiralStepRad: 0.48,
  summonRadius: 2.0,
} as const;

/** A single telegraph ray/corridor drawn from `from` to `to` in world units. */
export interface EnemyTelegraphLine {
  from: GridPoint;
  to: GridPoint;
  /** Corridor width in world units (`0` means thin dashed aim line). */
  width: number;
}

/** A single circular ground telegraph zone in world units. */
export interface EnemyTelegraphCircle {
  center: GridPoint;
  radius: number;
}

/**
 * Pure geometric description of what an enemy is about to execute when its
 * telegraph timer finishes. Used by the canvas renderer and parity unit tests.
 */
export type EnemyTelegraphShape =
  | {
      center: GridPoint;
      color: string;
      kind: "circle";
      radius: number;
      style: "danger" | "shield" | "summon";
    }
  | {
      circles: EnemyTelegraphCircle[];
      color: string;
      kind: "multi-circle";
    }
  | {
      color: string;
      kind: "rays";
      lines: EnemyTelegraphLine[];
      style: "aim" | "beam" | "dash";
    };

function normalizeAim(dx: number, dy: number): GridPoint {
  const len = Math.hypot(dx, dy);
  if (len < 0.0001) return { x: 1, y: 0 };
  return { x: dx / len, y: dy / len };
}

function projectRay(
  origin: GridPoint,
  angle: number,
  length: number,
  width = 0,
): EnemyTelegraphLine {
  return {
    from: { ...origin },
    to: {
      x: origin.x + Math.cos(angle) * length,
      y: origin.y + Math.sin(angle) * length,
    },
    width,
  };
}

/**
 * Computes the exact `EnemyPowerSlot` that an enemy will fire next.
 * @param blueprint - Enemy construct blueprint
 * @param runtime - Current runtime behavior state (tracks alternating slot index)
 * @returns Active `EnemyPowerSlot`, or `undefined` if none equipped
 */
export function getActiveEnemyPowerSlot(
  blueprint: EnemyConstructBlueprint,
  runtime?: EnemyBehaviorRuntime,
): EnemyPowerSlot | undefined {
  if (blueprint.powerSlots.length === 0) return undefined;
  const idx = (runtime?.nextPowerSlotIndex ?? 0) % blueprint.powerSlots.length;
  return blueprint.powerSlots[idx];
}

/**
 * Computes the exact telegraph geometry for an enemy construct's upcoming
 * movement maneuver (`leap-slam`, `lunge-dash`) or active power slot
 * (Power Lab families + enemy-only signature attacks).
 * @param blueprint - Enemy construct blueprint
 * @param runtime - Current enemy behavior runtime state
 * @param enemyPos - Current enemy world position
 * @param targetPos - Locked telegraph target position
 * @returns `EnemyTelegraphShape` matching the live execution hitbox & origin
 */
export function buildEnemyTelegraphShape(
  blueprint: EnemyConstructBlueprint,
  runtime: EnemyBehaviorRuntime | undefined,
  enemyPos: GridPoint,
  targetPos: GridPoint,
): EnemyTelegraphShape {
  const dir = normalizeAim(targetPos.x - enemyPos.x, targetPos.y - enemyPos.y);
  const baseAngle = Math.atan2(dir.y, dir.x);
  const tuning = resolveMovementTuning(blueprint);

  // 1a. Emerging burrower erupts directly at phaseTargetPos with burrowEruptRadius
  if (runtime?.phase === "emerging") {
    return {
      center: { ...(runtime.phaseTargetPos ?? targetPos) },
      color: "#dc2626",
      kind: "circle",
      radius: ENEMY_ATTACK_GEOMETRY.burrowEruptRadius,
      style: "danger",
    };
  }

  // 1b. Airborne Leap Slam lands directly on phaseTargetPos with leapSlamRadius
  if (runtime?.phase === "leaping") {
    return {
      center: { ...(runtime.phaseTargetPos ?? targetPos) },
      color: "#dc2626",
      kind: "circle",
      radius: ENEMY_ATTACK_GEOMETRY.leapSlamRadius,
      style: "danger",
    };
  }

  // 2. Committed Lunge Dash when off cooldown charges along dashDir for dashDistance
  if (
    blueprint.movementBehavior === "lunge-dash" &&
    (runtime?.abilityCooldownSeconds ?? 0) <= 0
  ) {
    return {
      color: "#dc2626",
      kind: "rays",
      lines: [projectRay(enemyPos, baseAngle, tuning.dashDistance, 1.15)],
      style: "dash",
    };
  }

  const slot = getActiveEnemyPowerSlot(blueprint, runtime);
  if (!slot) {
    return {
      center: { ...targetPos },
      color: "#dc2626",
      kind: "circle",
      radius: 1.8,
      style: "danger",
    };
  }

  // 3. Enemy-only signature attacks
  if (slot.signatureAttack === "spiral-barrage") {
    const spinOffset =
      (runtime?.patternStep ?? 0) * ENEMY_ATTACK_GEOMETRY.spiralStepRad;
    const lines: EnemyTelegraphLine[] = [];
    for (let i = 0; i < ENEMY_ATTACK_GEOMETRY.spiralCount; i += 1) {
      const angle =
        spinOffset + (i * Math.PI * 2) / ENEMY_ATTACK_GEOMETRY.spiralCount;
      lines.push(projectRay(enemyPos, angle, 4.2, 0));
    }
    return {
      color: blueprint.accentColor,
      kind: "rays",
      lines,
      style: "aim",
    };
  }

  if (slot.signatureAttack === "cross-volley") {
    const baseOffset = (runtime?.patternStep ?? 0) % 2 === 0 ? 0 : Math.PI / 4;
    const lines: EnemyTelegraphLine[] = [];
    for (let i = 0; i < 4; i += 1) {
      lines.push(projectRay(enemyPos, baseOffset + (i * Math.PI) / 2, 5.0, 0));
    }
    return {
      color: blueprint.accentColor,
      kind: "rays",
      lines,
      style: "aim",
    };
  }

  if (slot.signatureAttack === "mortar-lob") {
    return {
      circles: ENEMY_ATTACK_GEOMETRY.mortarOffsets.map((off) => ({
        center: { x: targetPos.x + off.x, y: targetPos.y + off.y },
        radius: ENEMY_ATTACK_GEOMETRY.mortarRadius,
      })),
      color: "#dc2626",
      kind: "multi-circle",
    };
  }

  if (slot.signatureAttack === "summon-adds") {
    return {
      center: { ...enemyPos },
      color: "#7e22ce",
      kind: "circle",
      radius: ENEMY_ATTACK_GEOMETRY.summonRadius,
      style: "summon",
    };
  }

  if (slot.signatureAttack === "web-shot") {
    return {
      color: "#64748b",
      kind: "rays",
      lines: [-0.28, 0, 0.28].map((off) =>
        projectRay(enemyPos, baseAngle + off, 5.4, 0),
      ),
      style: "aim",
    };
  }

  // 4. Power Lab attack families
  const draft = slot.draft;

  if (draft.abilityFamily === "ranged") {
    const weapon = RANGED_WEAPON_CATALOG[draft.rangedWeapon];
    const maxRange = Math.max(
      5.5,
      Math.min(11, 7.5 * (weapon?.rangeMultiplier ?? 1)),
    );
    const previewLen = Math.min(maxRange, 6.2);
    const angles: number[] = [];
    if (draft.rangedKeys.includes("ringBurst")) {
      for (let i = 0; i < 6; i += 1) {
        angles.push(baseAngle + (i * Math.PI * 2) / 6);
      }
    } else if (draft.rangedKeys.includes("coneTriple")) {
      angles.push(baseAngle - 0.3, baseAngle, baseAngle + 0.3);
    } else if (draft.rangedKeys.includes("staggeredBurst")) {
      angles.push(baseAngle - 0.14, baseAngle, baseAngle + 0.14);
    } else {
      angles.push(baseAngle);
    }
    return {
      color: "#dc2626",
      kind: "rays",
      lines: angles.map((angle) =>
        projectRay(
          enemyPos,
          angle,
          draft.rangedKeys.includes("ringBurst") ? 4.4 : previewLen,
          0,
        ),
      ),
      style: "aim",
    };
  }

  if (draft.abilityFamily === "beam") {
    const width = Math.max(0.45, Math.min(1.1, draft.beamWidth));
    const angles = draft.beamKeys.includes("multiCone")
      ? [baseAngle - 0.28, baseAngle + 0.28]
      : [baseAngle];
    return {
      color: blueprint.accentColor,
      kind: "rays",
      lines: angles.map((angle) =>
        projectRay(enemyPos, angle, ENEMY_ATTACK_GEOMETRY.beamRange, width),
      ),
      style: "beam",
    };
  }

  if (
    draft.abilityFamily === "burst-zone" ||
    draft.abilityFamily === "construct"
  ) {
    const radius = Math.max(1.6, Math.min(3.4, draft.burstRadius));
    return {
      center: { ...targetPos },
      color: "#dc2626",
      kind: "circle",
      radius,
      style: "danger",
    };
  }

  if (draft.abilityFamily === "defense") {
    return {
      center: { ...enemyPos },
      color: "#0ea5e9",
      kind: "circle",
      radius: ENEMY_ATTACK_GEOMETRY.defenseRadius,
      style: "shield",
    };
  }

  if (draft.abilityFamily === "aura-cast") {
    const auraRadius = Math.max(2.2, Math.min(3.5, 2.5 * draft.auraSizeMult));
    return {
      center: { ...enemyPos },
      color: "#dc2626",
      kind: "circle",
      radius: auraRadius,
      style: "danger",
    };
  }

  // Melee (`ringWhirlwind` centers on enemy; cleave/cross offset forward along aim direction)
  const isRing = draft.meleeKeys.includes("ringWhirlwind");
  const radius = isRing
    ? ENEMY_ATTACK_GEOMETRY.meleeRingRadius
    : ENEMY_ATTACK_GEOMETRY.meleeRadius;
  const center = isRing
    ? { ...enemyPos }
    : {
        x: enemyPos.x + dir.x * ENEMY_ATTACK_GEOMETRY.meleeForwardOffset,
        y: enemyPos.y + dir.y * ENEMY_ATTACK_GEOMETRY.meleeForwardOffset,
      };
  return {
    center,
    color: "#dc2626",
    kind: "circle",
    radius,
    style: "danger",
  };
}
