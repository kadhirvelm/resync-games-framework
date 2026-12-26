import type { GroundHazard } from "../abilities";
import type { ActiveAttackEffect, EnemyProjectile } from "../gameplayLoop";
import { RANGED_WEAPON_CATALOG } from "../rangedProjectiles";
import { createDefaultSandboxDraft } from "../sandboxBuilder";
import type { GridPoint } from "../wandererSimulation";
import {
  cloneEnemyConstruct,
  ENEMY_MOVEMENT_CATALOG,
  resolveMovementTuning,
} from "./catalog";
import { ENEMY_ATTACK_GEOMETRY } from "./telegraph";
import type {
  EnemyBehaviorRuntime,
  EnemyConstructBlueprint,
  EnemyPowerSlot,
} from "./types";

function normalizeVec(v: GridPoint): GridPoint {
  const len = Math.hypot(v.x, v.y);
  if (len < 0.0001) return { x: 1, y: 0 };
  return { x: v.x / len, y: v.y / len };
}

function angleDiffRad(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}

/**
 * Computes shortest distance from point `p` to line segment `a -> b`.
 * @param p - Query point
 * @param a - Segment start
 * @param b - Segment end
 * @returns Euclidean distance in world units
 */
export function pointToSegmentDistance(
  p: GridPoint,
  a: GridPoint,
  b: GridPoint,
): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 0.00001) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(
    0,
    Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq),
  );
  const projX = a.x + t * dx;
  const projY = a.y + t * dy;
  return Math.hypot(p.x - projX, p.y - projY);
}

/**
 * Creates initial runtime behavior state for a newly spawned enemy construct.
 * @param blueprint - Authored enemy construct blueprint
 * @param seed - Deterministic seed for initial orbit direction
 * @param splitGeneration - Split depth (`0` for original, `1` for split children)
 * @returns Fresh `EnemyBehaviorRuntime`
 */
export function createInitialBehaviorRuntime(
  blueprint: EnemyConstructBlueprint,
  seed: number,
  splitGeneration = 0,
): EnemyBehaviorRuntime {
  const hasPlates = blueprint.interactionTraits.includes("armor-plates");
  const baseCd =
    ENEMY_MOVEMENT_CATALOG[blueprint.movementBehavior].cooldownSeconds;
  return {
    abilityCooldownSeconds: baseCd > 0 ? Math.min(1.6, baseCd * 0.4) : 0,
    armorPlatesRemaining: hasPlates ? 3 : 0,
    avengerStacks: 0,
    barrierAmount: 0,
    enraged: false,
    hazardTrailCooldownSeconds: 0.6,
    isAggroed: false,
    isInvulnerableShell: false,
    isUntargetable: false,
    nextPowerSlotIndex: 0,
    patternStep: 0,
    phase:
      blueprint.movementBehavior === "ambush-mimic" ? "disguised" : "active",
    phaseDurationSeconds: 0,
    phaseRemainingSeconds: 0,
    phaseStartPos: null,
    phaseTargetPos: null,
    returningHome: false,
    selfDestructed: false,
    shieldAngleRad: 0,
    splitGeneration,
    stoneShellCycleSeconds: 0,
    strafeDirection: seed % 2 === 0 ? 1 : -1,
    supportPulseCooldownSeconds: 1.8,
    tetherPulseCooldownSeconds: 0.9,
    timeSinceDamagedSeconds: 0,
    timeSinceSawPlayerSeconds: 0,
  };
}

/**
 * Builds a small, fragile swarmer add spawned by `summon-adds`.
 * @param summoner - Parent summoner blueprint for accent color inheritance
 * @returns Fast melee swarmer blueprint
 */
export function createSwarmerMinionBlueprint(
  summoner: EnemyConstructBlueprint,
): EnemyConstructBlueprint {
  const add = cloneEnemyConstruct(summoner);
  const isBroodCaller = summoner.id === "preset-brood-caller";
  add.id = `${summoner.id}-swarmer`;
  add.name = isBroodCaller ? "Acorn Sproutling" : "Swarmer Add";
  add.baseKind = "slime";
  add.bodyShape = "slime";
  add.scale = isBroodCaller ? 0.78 : 0.7;
  add.role = "swarmer";
  add.movementBehavior = "chase";
  add.interactionTraits = [];
  add.powerSlots = [
    {
      draft: {
        ...createDefaultSandboxDraft(),
        abilityFamily: "melee",
        meleeKeys: [],
      },
      label: isBroodCaller ? "Acorn Headbutt" : "Bite",
    },
  ];
  add.stats = {
    aggroRadius: 14,
    attackCooldownSeconds: 1.15,
    attackDamage: Math.max(4, Math.round(summoner.stats.attackDamage * 0.55)),
    attackRange: 1.5,
    leashRadius: 18,
    maxHealth: isBroodCaller ? 22 : 16,
    moveSpeed: 3.45,
    telegraphSeconds: 0.42,
    xpReward: 0,
  };
  return add;
}

/**
 * Builds a smaller, faster child blueprint for `splitter` enemies on defeat.
 * @param parent - Parent construct blueprint
 * @returns Cloned child blueprint scaled down to 45% HP and 75% size
 */
export function createSplitChildBlueprint(
  parent: EnemyConstructBlueprint,
): EnemyConstructBlueprint {
  const child = cloneEnemyConstruct(parent);
  child.id = `${parent.id}-split`;
  child.name = `Mini ${parent.name}`;
  child.scale = Math.max(0.68, Number((parent.scale * 0.75).toFixed(2)));
  child.interactionTraits = child.interactionTraits.filter(
    (trait) => trait !== "splitter",
  );
  child.stats = {
    ...child.stats,
    attackDamage: Math.max(4, Math.round(parent.stats.attackDamage * 0.65)),
    maxHealth: Math.max(12, Math.round(parent.stats.maxHealth * 0.45)),
    moveSpeed: Number((parent.stats.moveSpeed * 1.18).toFixed(2)),
    xpReward: Math.max(5, Math.round(parent.stats.xpReward * 0.35)),
  };
  return child;
}

/** Result of evaluating defensive/retaliatory traits on an incoming hit. */
export interface IncomingDamageTraitResult {
  absorbed: boolean;
  feedbackColor: string;
  feedbackText: string | null;
  finalDamage: number;
  knockbackMult: number;
  nextRuntime: EnemyBehaviorRuntime;
  reflectDamage: number;
  reflectedProjectile: boolean;
}

/**
 * Evaluates untargetable phases, stone shell invulnerability, mirror projectile reflection,
 * directional shield, armor plates, temporary barrier, and thorns carapace against an incoming hit.
 * @param blueprint - Enemy construct blueprint
 * @param runtime - Current behavior runtime
 * @param incomingDamage - Raw incoming damage before enemy defensive traits
 * @param attackOrigin - World position of the attacker/hit source
 * @param enemyPos - Current enemy world position
 * @param isStunned - Whether the enemy is currently stunned
 * @param isProjectile - Whether this hit came from a ranged projectile (for Mirror Carapace)
 * @returns Modified damage, feedback label, thorns/projectile reflection, and updated runtime
 */
export function evaluateIncomingDamageTraits(
  blueprint: EnemyConstructBlueprint,
  runtime: EnemyBehaviorRuntime,
  incomingDamage: number,
  attackOrigin: GridPoint,
  enemyPos: GridPoint,
  isStunned: boolean,
  isProjectile = false,
): IncomingDamageTraitResult {
  if (runtime.isUntargetable) {
    let label = "EVADED";
    if (runtime.phase === "burrowing" || runtime.phase === "emerging") {
      label = "UNDERGROUND";
    } else if (runtime.phase === "leaping") {
      label = "AIRBORNE";
    } else if (runtime.phase === "teleporting") {
      label = "PHASED";
    }
    return {
      absorbed: true,
      feedbackColor: "#94a3b8",
      feedbackText: label,
      finalDamage: 0,
      knockbackMult: 0,
      nextRuntime: runtime,
      reflectDamage: 0,
      reflectedProjectile: false,
    };
  }

  if (runtime.isInvulnerableShell) {
    return {
      absorbed: true,
      feedbackColor: "#eab308",
      feedbackText: "STONE SHELL!",
      finalDamage: 0,
      knockbackMult: 0,
      nextRuntime: runtime,
      reflectDamage: 0,
      reflectedProjectile: false,
    };
  }

  if (
    isProjectile &&
    !isStunned &&
    runtime.phase !== "recovering" &&
    blueprint.interactionTraits.includes("projectile-reflect")
  ) {
    return {
      absorbed: true,
      feedbackColor: "#ec4899",
      feedbackText: "REFLECTED!",
      finalDamage: 0,
      knockbackMult: 0,
      nextRuntime: {
        ...runtime,
        phase: runtime.phase === "disguised" ? "active" : runtime.phase,
      },
      reflectDamage: 0,
      reflectedProjectile: true,
    };
  }

  let dmg = incomingDamage;
  let knockbackMult = 1;
  let feedbackText: string | null = null;
  let feedbackColor = "#38bdf8";
  let armorPlatesRemaining = runtime.armorPlatesRemaining;
  let barrierAmount = runtime.barrierAmount;
  let reflectDamage = 0;

  if (
    dmg > 0 &&
    !isStunned &&
    blueprint.interactionTraits.includes("directional-shield")
  ) {
    const incomingAngle = Math.atan2(
      attackOrigin.y - enemyPos.y,
      attackOrigin.x - enemyPos.x,
    );
    if (angleDiffRad(incomingAngle, runtime.shieldAngleRad) <= 1.15) {
      dmg = Math.max(1, Math.round(dmg * 0.3));
      knockbackMult = 0.2;
      feedbackText = "SHIELD BLOCK";
      feedbackColor = "#60a5fa";
    }
  }

  if (
    dmg > 0 &&
    armorPlatesRemaining > 0 &&
    blueprint.interactionTraits.includes("armor-plates")
  ) {
    armorPlatesRemaining -= 1;
    dmg = Math.max(1, Math.round(dmg * 0.35));
    feedbackText =
      armorPlatesRemaining === 0
        ? "ARMOR BROKEN!"
        : `PLATE (${armorPlatesRemaining} left)`;
    feedbackColor = armorPlatesRemaining === 0 ? "#f59e0b" : "#93c5fd";
  }

  if (barrierAmount > 0 && dmg > 0) {
    const absorbed = Math.min(barrierAmount, dmg);
    barrierAmount -= absorbed;
    dmg -= absorbed;
    if (!feedbackText) {
      feedbackText = "WARDED";
      feedbackColor = "#38bdf8";
    }
  }

  if (!isStunned && blueprint.interactionTraits.includes("thorns-shell")) {
    const dist = Math.hypot(
      attackOrigin.x - enemyPos.x,
      attackOrigin.y - enemyPos.y,
    );
    if (dist <= 2.45) {
      reflectDamage = Math.max(2, Math.round(incomingDamage * 0.25));
    }
  }

  const isDummy = blueprint.interactionTraits.includes("target-dummy");
  const prevTotal = runtime.dummyTotalDamage ?? 0;
  const dummyNextTotal = isDummy && dmg > 0 ? prevTotal + dmg : prevTotal;
  const dummyNextCombat =
    isDummy && dmg > 0
      ? (runtime.dummyCombatSeconds ?? 0) +
        (prevTotal > 0 ? Math.min(1.5, runtime.timeSinceDamagedSeconds) : 0)
      : (runtime.dummyCombatSeconds ?? 0);

  return {
    absorbed: dmg <= 0,
    feedbackColor,
    feedbackText,
    finalDamage: dmg,
    knockbackMult,
    nextRuntime: {
      ...runtime,
      armorPlatesRemaining,
      barrierAmount,
      ...(isDummy
        ? {
            dummyCombatSeconds: dummyNextCombat,
            dummyPendingReport: dmg > 0 ? null : runtime.dummyPendingReport,
            dummyTotalDamage: dummyNextTotal,
          }
        : {}),
      phase: runtime.phase === "disguised" ? "active" : runtime.phase,
      timeSinceDamagedSeconds: 0,
    },
    reflectDamage,
    reflectedProjectile: false,
  };
}

/** Compiled concrete attack output when an enemy fires a Power Lab slot or signature attack. */
export interface CompiledEnemyPowerExecution {
  aoeBursts: Array<{
    center: GridPoint;
    color: string;
    damage: number;
    radius: number;
  }>;
  barrierGain: number;
  beamStrikes: Array<{
    color: string;
    damage: number;
    endPoint: GridPoint;
    origin: GridPoint;
    width: number;
  }>;
  effects: ActiveAttackEffect[];
  groundHazards: GroundHazard[];
  projectiles: EnemyProjectile[];
  summonedAdds: number;
}

/**
 * Executes an enemy's equipped Power Lab slot or enemy-only signature attack,
 * translating ranged, melee, beam, burst-zone, defense, aura-cast, and enemy-only
 * bullet-hell / mortar / summon patterns into live combat outputs.
 * @param slot - Enemy power slot containing a Power Lab draft or signature attack
 * @param enemyPos - Enemy world position
 * @param targetPos - Locked target position from telegraph
 * @param attackDamage - Enemy base attack damage
 * @param accentColor - Enemy construct accent color fallback
 * @param nextIdRef - Monotonic ID counter
 * @param patternStep - Rotating step counter for spiral/cross patterns
 * @returns Projectiles, AoE bursts, beam strikes, ground hazards, barrier gain, summons, and VFX
 */
export function executeEnemyPowerSlot(
  slot: EnemyPowerSlot,
  enemyPos: GridPoint,
  targetPos: GridPoint,
  attackDamage: number,
  accentColor: string,
  nextIdRef: { value: number },
  patternStep = 0,
): CompiledEnemyPowerExecution {
  const draft = slot.draft;
  const dir = normalizeVec({
    x: targetPos.x - enemyPos.x,
    y: targetPos.y - enemyPos.y,
  });
  const baseAngle = Math.atan2(dir.y, dir.x);
  const out: CompiledEnemyPowerExecution = {
    aoeBursts: [],
    barrierGain: 0,
    beamStrikes: [],
    effects: [],
    groundHazards: [],
    projectiles: [],
    summonedAdds: 0,
  };

  // --- Enemy-only signature attacks ---
  if (slot.signatureAttack === "spiral-barrage") {
    const count = ENEMY_ATTACK_GEOMETRY.spiralCount;
    const speed = 5.4;
    const spinOffset = patternStep * ENEMY_ATTACK_GEOMETRY.spiralStepRad;
    for (let i = 0; i < count; i += 1) {
      const angle = spinOffset + (i * Math.PI * 2) / count;
      out.projectiles.push({
        color: accentColor,
        damage: attackDamage,
        distanceTraveled: 0,
        id: `espiral-${nextIdRef.value}`,
        maxRange: 9.5,
        position: { ...enemyPos },
        radius: 0.25,
        remainingSeconds: 2.2,
        velocity: {
          x: Math.cos(angle) * speed,
          y: Math.sin(angle) * speed,
        },
      });
      nextIdRef.value += 1;
    }
    return out;
  }

  if (slot.signatureAttack === "cross-volley") {
    const speed = 6.2;
    const baseOffset = patternStep % 2 === 0 ? 0 : Math.PI / 4;
    for (let i = 0; i < 4; i += 1) {
      const angle = baseOffset + (i * Math.PI) / 2;
      out.projectiles.push({
        color: accentColor,
        damage: attackDamage,
        distanceTraveled: 0,
        id: `ecross-${nextIdRef.value}`,
        maxRange: 9.5,
        position: { ...enemyPos },
        radius: 0.27,
        remainingSeconds: 2.0,
        velocity: {
          x: Math.cos(angle) * speed,
          y: Math.sin(angle) * speed,
        },
      });
      nextIdRef.value += 1;
    }
    return out;
  }

  if (slot.signatureAttack === "mortar-lob") {
    for (const off of ENEMY_ATTACK_GEOMETRY.mortarOffsets) {
      const center = { x: targetPos.x + off.x, y: targetPos.y + off.y };
      out.aoeBursts.push({
        center,
        color: accentColor,
        damage: attackDamage,
        radius: ENEMY_ATTACK_GEOMETRY.mortarRadius,
      });
      out.effects.push({
        affinity: null,
        angle: 0,
        color: accentColor,
        durationSeconds: 0.4,
        id: `emortar-${nextIdRef.value}`,
        kind: "nova",
        origin: center,
        radius: ENEMY_ATTACK_GEOMETRY.mortarRadius,
        remainingSeconds: 0.4,
      });
      nextIdRef.value += 1;
      out.groundHazards.push({
        color: accentColor,
        damagePerTick: Math.max(3, Math.round(attackDamage * 0.4)),
        durationSeconds: 3.0,
        id: `emhaz-${nextIdRef.value}`,
        kind: "flame",
        ownerTeam: "enemy",
        position: center,
        radius: 1.25,
        remainingSeconds: 3.0,
        tickAccumulator: 0,
        tickIntervalSeconds: 0.7,
      });
      nextIdRef.value += 1;
    }
    return out;
  }

  if (slot.signatureAttack === "summon-adds") {
    out.summonedAdds = 2;
    out.effects.push({
      affinity: null,
      angle: 0,
      color: accentColor,
      durationSeconds: 0.45,
      id: `esummon-${nextIdRef.value}`,
      kind: "nova",
      origin: { ...enemyPos },
      radius: ENEMY_ATTACK_GEOMETRY.summonRadius,
      remainingSeconds: 0.45,
    });
    nextIdRef.value += 1;
    return out;
  }

  if (slot.signatureAttack === "web-shot") {
    const speed = 5.4;
    for (const offset of [-0.28, 0, 0.28]) {
      const angle = baseAngle + offset;
      out.projectiles.push({
        color: "#e2e8f0",
        damage: Math.max(4, Math.round(attackDamage * 0.65)),
        distanceTraveled: 0,
        id: `ewebshot-${nextIdRef.value++}`,
        maxRange: 8.5,
        position: { ...enemyPos },
        radius: 0.29,
        remainingSeconds: 2.2,
        slowDurationSeconds: 2.0,
        slowRatio: 0.5,
        spawnWebOnHit: true,
        velocity: { x: Math.cos(angle) * speed, y: Math.sin(angle) * speed },
      });
    }
    return out;
  }

  if (draft.abilityFamily === "ranged") {
    const weapon = RANGED_WEAPON_CATALOG[draft.rangedWeapon];
    const color = weapon?.color ?? accentColor;
    const speed = Math.max(
      4.6,
      Math.min(10.5, 6.2 * (weapon?.speedMultiplier ?? 1)),
    );
    const maxRange = Math.max(
      5.5,
      Math.min(11, 7.5 * (weapon?.rangeMultiplier ?? 1)),
    );
    const hasHoming = draft.rangedKeys.includes("homing");
    const hasBoomerang = draft.rangedKeys.includes("boomerang");
    const hasPierce = draft.rangedKeys.includes("pierceTwo");
    const angles: number[] = [];

    if (draft.rangedKeys.includes("ringBurst")) {
      const count = 6;
      for (let i = 0; i < count; i += 1) {
        angles.push(baseAngle + (i * Math.PI * 2) / count);
      }
    } else if (draft.rangedKeys.includes("coneTriple")) {
      angles.push(baseAngle - 0.3, baseAngle, baseAngle + 0.3);
    } else if (draft.rangedKeys.includes("staggeredBurst")) {
      angles.push(baseAngle - 0.14, baseAngle, baseAngle + 0.14);
    } else {
      angles.push(baseAngle);
    }

    angles.forEach((angle, idx) => {
      const startPos = { ...enemyPos };
      const projSpeed = draft.rangedKeys.includes("staggeredBurst")
        ? speed * (0.85 + idx * 0.14)
        : speed;
      out.projectiles.push({
        boomerangOrigin: hasBoomerang ? { ...startPos } : undefined,
        boomerangReturning: false,
        color,
        damage: attackDamage,
        distanceTraveled: 0,
        homingTurnRate: hasHoming ? 2.1 : undefined,
        id: `eproj-${nextIdRef.value}`,
        maxRange,
        piercing: hasPierce,
        position: startPos,
        radius: 0.26,
        remainingSeconds: hasBoomerang ? 2.6 : 2.0,
        velocity: {
          x: Math.cos(angle) * projSpeed,
          y: Math.sin(angle) * projSpeed,
        },
      });
      nextIdRef.value += 1;
    });
    return out;
  }

  if (draft.abilityFamily === "beam") {
    const beamRange = ENEMY_ATTACK_GEOMETRY.beamRange;
    const width = Math.max(0.45, Math.min(1.1, draft.beamWidth));
    const beamAngles = draft.beamKeys.includes("multiCone")
      ? [baseAngle - 0.28, baseAngle + 0.28]
      : [baseAngle];
    for (const angle of beamAngles) {
      const endPoint = {
        x: enemyPos.x + Math.cos(angle) * beamRange,
        y: enemyPos.y + Math.sin(angle) * beamRange,
      };
      out.beamStrikes.push({
        color: accentColor,
        damage: attackDamage,
        endPoint,
        origin: { ...enemyPos },
        width,
      });
      out.effects.push({
        affinity: null,
        angle,
        color: accentColor,
        durationSeconds: 0.34,
        id: `ebeam-${nextIdRef.value}`,
        kind: "slash",
        origin: { ...enemyPos },
        radius: beamRange * 0.5,
        remainingSeconds: 0.34,
      });
      nextIdRef.value += 1;
    }
    return out;
  }

  if (
    draft.abilityFamily === "burst-zone" ||
    draft.abilityFamily === "construct"
  ) {
    const radius = Math.max(1.6, Math.min(3.4, draft.burstRadius));
    const isGroundZone =
      draft.burstZoneMode === "ground-zone" ||
      draft.abilityFamily === "construct";
    const zoneColor = draft.groundZoneKind === "web" ? "#94a3b8" : accentColor;
    out.aoeBursts.push({
      center: { ...targetPos },
      color: zoneColor,
      damage: attackDamage,
      radius,
    });
    out.effects.push({
      affinity: null,
      angle: 0,
      color: zoneColor,
      durationSeconds: 0.38,
      id: `eburst-${nextIdRef.value}`,
      kind: "nova",
      origin: { ...targetPos },
      radius,
      remainingSeconds: 0.38,
    });
    nextIdRef.value += 1;
    if (isGroundZone) {
      out.groundHazards.push({
        color: zoneColor,
        damagePerTick: Math.max(3, Math.round(attackDamage * 0.45)),
        durationSeconds: 3.6,
        id: `ehaz-${nextIdRef.value}`,
        kind: draft.groundZoneKind === "web" ? "web" : "flame",
        ownerTeam: "enemy",
        position: { ...targetPos },
        radius: radius * 0.85,
        remainingSeconds: 3.6,
        slowRatio: draft.groundZoneKind === "web" ? 0.5 : undefined,
        tickAccumulator: 0,
        tickIntervalSeconds: 0.65,
      });
      nextIdRef.value += 1;
    }
    return out;
  }

  if (draft.abilityFamily === "defense") {
    out.barrierGain = Math.max(12, Math.round(attackDamage * 1.8));
    out.effects.push({
      affinity: null,
      angle: 0,
      color: "#38bdf8",
      durationSeconds: 0.4,
      id: `edef-${nextIdRef.value}`,
      kind: "nova",
      origin: { ...enemyPos },
      radius: ENEMY_ATTACK_GEOMETRY.defenseRadius,
      remainingSeconds: 0.4,
    });
    nextIdRef.value += 1;
    return out;
  }

  if (draft.abilityFamily === "aura-cast") {
    const auraRadius = Math.max(2.2, Math.min(3.5, 2.5 * draft.auraSizeMult));
    out.aoeBursts.push({
      center: { ...enemyPos },
      color: accentColor,
      damage: attackDamage,
      radius: auraRadius,
    });
    out.effects.push({
      affinity: null,
      angle: 0,
      color: accentColor,
      durationSeconds: 0.42,
      id: `eaura-${nextIdRef.value}`,
      kind: "nova",
      origin: { ...enemyPos },
      radius: auraRadius,
      remainingSeconds: 0.42,
    });
    nextIdRef.value += 1;
    return out;
  }

  // Default: Melee pattern (`wideCleave`, `crossSlash`, `ringWhirlwind`, `daggerFlurry`)
  const isRing = draft.meleeKeys.includes("ringWhirlwind");
  const meleeRadius = isRing
    ? ENEMY_ATTACK_GEOMETRY.meleeRingRadius
    : ENEMY_ATTACK_GEOMETRY.meleeRadius;
  const strikeCenter = isRing
    ? { ...enemyPos }
    : {
        x: enemyPos.x + dir.x * ENEMY_ATTACK_GEOMETRY.meleeForwardOffset,
        y: enemyPos.y + dir.y * ENEMY_ATTACK_GEOMETRY.meleeForwardOffset,
      };
  out.aoeBursts.push({
    center: strikeCenter,
    color: accentColor,
    damage: attackDamage,
    radius: meleeRadius,
  });
  const slashAngles = draft.meleeKeys.includes("crossSlash")
    ? [baseAngle - 0.55, baseAngle + 0.55]
    : [baseAngle];
  for (const angle of slashAngles) {
    out.effects.push({
      affinity: null,
      angle,
      color: accentColor,
      durationSeconds: 0.28,
      id: `emelee-${nextIdRef.value}`,
      kind: isRing ? "nova" : "slash",
      origin: { ...enemyPos },
      radius: meleeRadius,
      remainingSeconds: 0.28,
    });
    nextIdRef.value += 1;
  }
  return out;
}

/** Input parameters for stepping one enemy construct's AI & unique behavior. */
export interface StepEnemyConstructParams {
  attackCooldownSeconds: number;
  blueprint: EnemyConstructBlueprint;
  dt: number;
  enemyPos: GridPoint;
  facing: -1 | 1;
  /** Optional coordinated pack callout that wakes this enemy within its leash. */
  forceAggro?: boolean;
  health: number;
  homePoint: GridPoint;
  maxHealth: number;
  nextIdRef: { value: number };
  patrolPhase: number;
  playerPos: GridPoint;
  resolveCollision: (pt: GridPoint) => GridPoint;
  runtime: EnemyBehaviorRuntime;
  speedMult: number;
  telegraphRemainingSeconds: number;
  telegraphTarget: GridPoint | null;
}

/** Ally support pulse emitted by `ally-shield-pulse` or `ally-healer` constructs. */
export interface EnemyAllySupportPulse {
  amount: number;
  kind: "heal" | "shield";
  origin: GridPoint;
  radius: number;
}

/** Output of stepping one enemy construct for `dt` seconds. */
export interface StepEnemyConstructResult {
  allySupportPulses: EnemyAllySupportPulse[];
  aoeBursts: CompiledEnemyPowerExecution["aoeBursts"];
  attackCooldownSeconds: number;
  beamStrikes: CompiledEnemyPowerExecution["beamStrikes"];
  effects: ActiveAttackEffect[];
  facing: -1 | 1;
  groundHazards: GroundHazard[];
  health: number;
  position: GridPoint;
  projectiles: EnemyProjectile[];
  runtime: EnemyBehaviorRuntime;
  summonedAdds: number;
  telegraphRemainingSeconds: number;
  telegraphTarget: GridPoint | null;
}

/**
 * Advances one custom enemy construct through its unique movement behavior
 * (burrow, lunge-dash, leap-slam, teleport-ambush, flank, kite, chase), passive traits
 * (regenerator, enrage-low-hp, tether-aura), and Power Lab attack execution.
 * @param params - Current enemy state and world context
 * @returns Updated position, health, behavior runtime, telegraph, and emitted attacks
 */
export function stepEnemyConstructBehavior(
  params: StepEnemyConstructParams,
): StepEnemyConstructResult {
  const {
    blueprint,
    dt,
    homePoint,
    maxHealth,
    nextIdRef,
    patrolPhase,
    playerPos,
    resolveCollision,
  } = params;
  let pos = params.enemyPos;
  let health = params.health;
  let facing = params.facing;
  let attackCooldown = Math.max(0, params.attackCooldownSeconds - dt);
  let telegraphRemaining = params.telegraphRemainingSeconds;
  let telegraphTarget = params.telegraphTarget;
  const runtime: EnemyBehaviorRuntime = {
    ...params.runtime,
    abilityCooldownSeconds: Math.max(
      0,
      params.runtime.abilityCooldownSeconds - dt,
    ),
    hazardTrailCooldownSeconds: Math.max(
      0,
      params.runtime.hazardTrailCooldownSeconds - dt,
    ),
    stoneShellCycleSeconds: (params.runtime.stoneShellCycleSeconds + dt) % 5.0,
    supportPulseCooldownSeconds: Math.max(
      0,
      params.runtime.supportPulseCooldownSeconds - dt,
    ),
    tetherPulseCooldownSeconds: Math.max(
      0,
      params.runtime.tetherPulseCooldownSeconds - dt,
    ),
    timeSinceDamagedSeconds: params.runtime.timeSinceDamagedSeconds + dt,
  };

  const allySupportPulses: EnemyAllySupportPulse[] = [];
  const aoeBursts: CompiledEnemyPowerExecution["aoeBursts"] = [];
  const beamStrikes: CompiledEnemyPowerExecution["beamStrikes"] = [];
  const effects: ActiveAttackEffect[] = [];
  const groundHazards: GroundHazard[] = [];
  const projectiles: EnemyProjectile[] = [];
  let summonedAdds = 0;

  const packResult = (
    nextPos: GridPoint = pos,
    nextTelegraph: number = telegraphRemaining,
    nextTarget: GridPoint | null = telegraphTarget,
  ): StepEnemyConstructResult => {
    // Passive traits: Hazard Trail / Sticky Web Trail drop lingering puddles when moving
    const dropWeb = blueprint.interactionTraits.includes("sticky-webber");
    const dropFlame = blueprint.interactionTraits.includes("hazard-trail");
    if (
      (dropWeb || dropFlame) &&
      !runtime.isUntargetable &&
      runtime.hazardTrailCooldownSeconds <= 0 &&
      Math.hypot(nextPos.x - params.enemyPos.x, nextPos.y - params.enemyPos.y) >
        0.015
    ) {
      runtime.hazardTrailCooldownSeconds = 0.72;
      groundHazards.push({
        color: dropWeb ? "#cbd5e1" : blueprint.accentColor,
        damagePerTick: Math.max(
          2,
          Math.round(blueprint.stats.attackDamage * (dropWeb ? 0.2 : 0.3)),
        ),
        durationSeconds: dropWeb ? 3.8 : 2.8,
        id: `etrail-${nextIdRef.value}`,
        kind: dropWeb ? "web" : "flame",
        ownerTeam: "enemy",
        position: { ...params.enemyPos },
        radius: dropWeb ? 1.25 : 0.9,
        remainingSeconds: dropWeb ? 3.8 : 2.8,
        slowRatio: dropWeb ? 0.5 : undefined,
        tickAccumulator: 0,
        tickIntervalSeconds: 0.65,
      });
      nextIdRef.value += 1;
    }
    return {
      allySupportPulses,
      aoeBursts,
      attackCooldownSeconds: attackCooldown,
      beamStrikes,
      effects,
      facing,
      groundHazards,
      health,
      position: nextPos,
      projectiles,
      runtime,
      summonedAdds,
      telegraphRemainingSeconds: nextTelegraph,
      telegraphTarget: nextTarget,
    };
  };

  // Passive trait: Stone Shell Cycle (3.4s open, 1.6s invulnerable golden shell)
  runtime.isInvulnerableShell =
    blueprint.interactionTraits.includes("stone-shell-cycle") &&
    runtime.stoneShellCycleSeconds >= 3.4;

  // Passive trait: Training Dummy (immortal, non-hostile; holds damage during combat,
  // then reports cumulative damage & resets to full HP after 3s idle).
  if (blueprint.interactionTraits.includes("target-dummy")) {
    const total = runtime.dummyTotalDamage ?? 0;
    if (runtime.timeSinceDamagedSeconds >= 3.0) {
      if (total > 0) {
        const elapsed = Math.max(0.5, runtime.dummyCombatSeconds ?? 0);
        runtime.dummyPendingReport = {
          dps: Math.round(total / elapsed),
          totalDamage: Math.round(total),
        };
        runtime.dummyTotalDamage = 0;
        runtime.dummyCombatSeconds = 0;
      }
      if (health < maxHealth) {
        health = maxHealth;
      }
    }
    runtime.phase = "active";
    runtime.isUntargetable = false;
    attackCooldown = 99;
    return packResult(pos, 0, null);
  }

  // Passive trait: Living Regen
  if (
    blueprint.interactionTraits.includes("regenerator") &&
    runtime.timeSinceDamagedSeconds >= 2.5 &&
    health < maxHealth
  ) {
    health = Math.min(maxHealth, health + maxHealth * 0.08 * dt);
  }

  // Passive traits: Bloodied Frenzy & Avenger stacks
  const enraged =
    (blueprint.interactionTraits.includes("enrage-low-hp") &&
      health <= maxHealth * 0.4) ||
    runtime.avengerStacks > 0;
  runtime.enraged = enraged;

  const tuning = resolveMovementTuning(blueprint);
  const avengerSpeedMult = 1 + runtime.avengerStacks * 0.15;
  const avengerCdMult = Math.max(0.55, 1 - runtime.avengerStacks * 0.12);
  const moveSpeed =
    blueprint.stats.moveSpeed *
    tuning.chaseSpeedMult *
    params.speedMult *
    (enraged ? 1.25 : 1) *
    avengerSpeedMult;
  const cooldownMult = (enraged ? 0.8 : 1) * avengerCdMult;

  const toPlayerX = playerPos.x - pos.x;
  const toPlayerY = playerPos.y - pos.y;
  const distToPlayer = Math.hypot(toPlayerX, toPlayerY);
  const distFromHome = Math.hypot(pos.x - homePoint.x, pos.y - homePoint.y);

  // Passive traits: Voidstone Ally Shield Pulse & Field Medic Ally Healer
  if (
    !runtime.isUntargetable &&
    runtime.phase !== "disguised" &&
    runtime.supportPulseCooldownSeconds <= 0 &&
    (blueprint.interactionTraits.includes("ally-shield-pulse") ||
      blueprint.interactionTraits.includes("ally-healer"))
  ) {
    runtime.supportPulseCooldownSeconds = 3.1;
    if (blueprint.interactionTraits.includes("ally-shield-pulse")) {
      allySupportPulses.push({
        amount: Math.max(10, Math.round(blueprint.stats.maxHealth * 0.25)),
        kind: "shield",
        origin: { ...pos },
        radius: 5.5,
      });
      effects.push({
        affinity: null,
        angle: 0,
        color: "#facc15",
        durationSeconds: 0.42,
        id: `eshieldpulse-${nextIdRef.value}`,
        kind: "nova",
        origin: { ...pos },
        radius: 5.5,
        remainingSeconds: 0.42,
      });
      nextIdRef.value += 1;
    }
    if (blueprint.interactionTraits.includes("ally-healer")) {
      allySupportPulses.push({
        amount: Math.max(8, Math.round(blueprint.stats.maxHealth * 0.22)),
        kind: "heal",
        origin: { ...pos },
        radius: 5.5,
      });
      effects.push({
        affinity: null,
        angle: 0,
        color: "#22c55e",
        durationSeconds: 0.42,
        id: `ehealpulse-${nextIdRef.value}`,
        kind: "nova",
        origin: { ...pos },
        radius: 5.5,
        remainingSeconds: 0.42,
      });
      nextIdRef.value += 1;
    }
  }

  // Passive trait: Warding Tether periodic pulse
  if (
    blueprint.interactionTraits.includes("tether-aura") &&
    !runtime.isUntargetable &&
    distToPlayer <= 3.1 &&
    runtime.tetherPulseCooldownSeconds <= 0
  ) {
    runtime.tetherPulseCooldownSeconds = 1.6;
    aoeBursts.push({
      center: { ...pos },
      color: "#38bdf8",
      damage: Math.max(3, Math.round(blueprint.stats.attackDamage * 0.35)),
      radius: 2.8,
    });
    effects.push({
      affinity: null,
      angle: 0,
      color: "#38bdf8",
      durationSeconds: 0.35,
      id: `etether-${nextIdRef.value}`,
      kind: "nova",
      origin: { ...pos },
      radius: 2.8,
      remainingSeconds: 0.35,
    });
    nextIdRef.value += 1;
  }

  const fireCurrentPowerSlot = (target: GridPoint) => {
    const slot =
      blueprint.powerSlots[
        runtime.nextPowerSlotIndex % Math.max(1, blueprint.powerSlots.length)
      ];
    if (!slot) {
      aoeBursts.push({
        center: { ...target },
        color: blueprint.accentColor,
        damage: blueprint.stats.attackDamage,
        radius: 1.8,
      });
      return;
    }
    const exec = executeEnemyPowerSlot(
      slot,
      pos,
      target,
      blueprint.stats.attackDamage,
      blueprint.accentColor,
      nextIdRef,
      runtime.patternStep,
    );
    aoeBursts.push(...exec.aoeBursts);
    beamStrikes.push(...exec.beamStrikes);
    effects.push(...exec.effects);
    groundHazards.push(...exec.groundHazards);
    projectiles.push(...exec.projectiles);
    summonedAdds += exec.summonedAdds;
    if (exec.barrierGain > 0) {
      runtime.barrierAmount = Math.min(
        maxHealth * 0.6,
        runtime.barrierAmount + exec.barrierGain,
      );
    }
    runtime.patternStep += 1;
    runtime.nextPowerSlotIndex =
      (runtime.nextPowerSlotIndex + 1) %
      Math.max(1, blueprint.powerSlots.length);
  };

  // --- 0. Enemy-only phases: Disguised Mimic & Arming Suicide Detonation ---
  if (runtime.phase === "disguised") {
    if (distToPlayer <= 3.9) {
      runtime.phase = "active";
      fireCurrentPowerSlot(playerPos);
      attackCooldown = blueprint.stats.attackCooldownSeconds * cooldownMult;
    }
    return packResult();
  }

  if (runtime.phase === "arming-detonate") {
    runtime.phaseRemainingSeconds -= dt;
    telegraphRemaining = Math.max(0, runtime.phaseRemainingSeconds);
    telegraphTarget = { ...pos };
    if (runtime.phaseRemainingSeconds <= 0) {
      const blastRadius = 2.65;
      aoeBursts.push({
        center: { ...pos },
        color: blueprint.accentColor,
        damage: Math.round(blueprint.stats.attackDamage * 1.45),
        radius: blastRadius,
      });
      effects.push({
        affinity: null,
        angle: 0,
        color: "#ef4444",
        durationSeconds: 0.45,
        id: `ekamikaze-${nextIdRef.value}`,
        kind: "nova",
        origin: { ...pos },
        radius: blastRadius,
        remainingSeconds: 0.45,
      });
      nextIdRef.value += 1;
      runtime.selfDestructed = true;
      health = 0;
      telegraphRemaining = 0;
      telegraphTarget = null;
    }
    return packResult();
  }

  // --- 1. Handle active special movement phases ---
  if (runtime.phase === "recovering") {
    runtime.phaseRemainingSeconds -= dt;
    runtime.isUntargetable = false;
    if (runtime.phaseRemainingSeconds <= 0) {
      runtime.phase = "active";
      runtime.phaseRemainingSeconds = 0;
    }
    return packResult();
  }

  if (runtime.phase === "burrowing") {
    runtime.phaseRemainingSeconds -= dt;
    runtime.isUntargetable = true;
    const dir = normalizeVec({
      x: playerPos.x - pos.x,
      y: playerPos.y - pos.y,
    });
    pos = resolveCollision({
      x: pos.x + dir.x * moveSpeed * 1.65 * dt,
      y: pos.y + dir.y * moveSpeed * 1.65 * dt,
    });
    if (runtime.phaseRemainingSeconds <= 0 || distToPlayer <= 1.2) {
      runtime.phase = "emerging";
      runtime.phaseDurationSeconds = 0.58;
      runtime.phaseRemainingSeconds = 0.58;
      runtime.phaseTargetPos = { ...pos };
      telegraphRemaining = 0.58;
      telegraphTarget = { ...pos };
    }
    return packResult();
  }

  if (runtime.phase === "emerging") {
    runtime.phaseRemainingSeconds -= dt;
    telegraphRemaining = Math.max(0, runtime.phaseRemainingSeconds);
    runtime.isUntargetable = true;
    if (runtime.phaseRemainingSeconds <= 0) {
      runtime.isUntargetable = false;
      runtime.phase = "recovering";
      runtime.phaseDurationSeconds = tuning.recoverySeconds;
      runtime.phaseRemainingSeconds = tuning.recoverySeconds;
      runtime.abilityCooldownSeconds =
        tuning.abilityCooldownSeconds * cooldownMult;
      telegraphRemaining = 0;
      telegraphTarget = null;
      // Eruption impact + trigger equipped Power Lab slot locked onto the emergence indicator!
      const eruptOrigin = { ...(runtime.phaseTargetPos ?? pos) };
      aoeBursts.push({
        center: eruptOrigin,
        color: blueprint.accentColor,
        damage: blueprint.stats.attackDamage,
        radius: 2.35,
      });
      effects.push({
        affinity: null,
        angle: 0,
        color: blueprint.accentColor,
        durationSeconds: 0.4,
        id: `eerupt-${nextIdRef.value}`,
        kind: "nova",
        origin: eruptOrigin,
        radius: 2.35,
        remainingSeconds: 0.4,
      });
      nextIdRef.value += 1;
      fireCurrentPowerSlot(eruptOrigin);
      attackCooldown = blueprint.stats.attackCooldownSeconds * cooldownMult;
    }
    return packResult();
  }

  if (runtime.phase === "dashing") {
    runtime.phaseRemainingSeconds -= dt;
    runtime.isUntargetable = false;
    const start = runtime.phaseStartPos ?? pos;
    const target = runtime.phaseTargetPos ?? playerPos;
    const dir = normalizeVec({ x: target.x - start.x, y: target.y - start.y });
    pos = resolveCollision({
      x: pos.x + dir.x * moveSpeed * 3.4 * dt,
      y: pos.y + dir.y * moveSpeed * 3.4 * dt,
    });
    if (Math.hypot(playerPos.x - pos.x, playerPos.y - pos.y) <= 1.25) {
      aoeBursts.push({
        center: { ...pos },
        color: blueprint.accentColor,
        damage: blueprint.stats.attackDamage,
        radius: 1.35,
      });
    }
    if (runtime.phaseRemainingSeconds <= 0) {
      runtime.phase = "recovering";
      runtime.phaseDurationSeconds = tuning.recoverySeconds;
      runtime.phaseRemainingSeconds = tuning.recoverySeconds;
      runtime.abilityCooldownSeconds =
        tuning.abilityCooldownSeconds * cooldownMult;
      fireCurrentPowerSlot(playerPos);
      attackCooldown = blueprint.stats.attackCooldownSeconds * cooldownMult;
    }
    return packResult();
  }

  if (runtime.phase === "leaping") {
    runtime.phaseRemainingSeconds -= dt;
    runtime.isUntargetable = true;
    const start = runtime.phaseStartPos ?? pos;
    const target = runtime.phaseTargetPos ?? playerPos;
    const progress =
      1 -
      Math.max(0, runtime.phaseRemainingSeconds) /
        Math.max(0.05, runtime.phaseDurationSeconds);
    pos = resolveCollision({
      x: start.x + (target.x - start.x) * progress,
      y: start.y + (target.y - start.y) * progress,
    });
    telegraphRemaining = Math.max(0, runtime.phaseRemainingSeconds);
    if (runtime.phaseRemainingSeconds <= 0) {
      runtime.isUntargetable = false;
      runtime.phase = "recovering";
      runtime.phaseDurationSeconds = tuning.recoverySeconds;
      runtime.phaseRemainingSeconds = tuning.recoverySeconds;
      runtime.abilityCooldownSeconds =
        tuning.abilityCooldownSeconds * cooldownMult;
      telegraphRemaining = 0;
      telegraphTarget = null;
      aoeBursts.push({
        center: { ...pos },
        color: blueprint.accentColor,
        damage: blueprint.stats.attackDamage,
        radius: 2.3,
      });
      effects.push({
        affinity: null,
        angle: 0,
        color: blueprint.accentColor,
        durationSeconds: 0.36,
        id: `eleap-${nextIdRef.value}`,
        kind: "nova",
        origin: { ...pos },
        radius: 2.3,
        remainingSeconds: 0.36,
      });
      nextIdRef.value += 1;
      fireCurrentPowerSlot(playerPos);
      attackCooldown = blueprint.stats.attackCooldownSeconds * cooldownMult;
    }
    return packResult();
  }

  if (runtime.phase === "teleporting") {
    runtime.phaseRemainingSeconds -= dt;
    runtime.isUntargetable = true;
    telegraphRemaining = Math.max(0, runtime.phaseRemainingSeconds);
    if (runtime.phaseRemainingSeconds <= 0) {
      runtime.isUntargetable = false;
      pos = resolveCollision(runtime.phaseTargetPos ?? pos);
      runtime.phase = "active";
      runtime.abilityCooldownSeconds =
        tuning.abilityCooldownSeconds * cooldownMult;
      effects.push({
        affinity: null,
        angle: 0,
        color: blueprint.accentColor,
        durationSeconds: 0.3,
        id: `eblink-${nextIdRef.value}`,
        kind: "hit-spark",
        origin: { ...pos },
        radius: 1.5,
        remainingSeconds: 0.3,
      });
      nextIdRef.value += 1;
      telegraphRemaining = Math.max(
        0.32,
        blueprint.stats.telegraphSeconds * 0.65,
      );
      telegraphTarget = { ...playerPos };
    }
    return packResult();
  }

  // --- 2. Handle active attack telegraph ---
  if (telegraphRemaining > 0) {
    telegraphRemaining -= dt;
    if (
      tuning.moveWhileTelegraphing &&
      blueprint.movementBehavior !== "turret"
    ) {
      const stopGap =
        tuning.preferredRange ??
        Math.max(0.85, blueprint.stats.attackRange * 0.72);
      if (distToPlayer > stopGap) {
        const dir = normalizeVec({ x: toPlayerX, y: toPlayerY });
        pos = resolveCollision({
          x: pos.x + dir.x * moveSpeed * 0.75 * dt,
          y: pos.y + dir.y * moveSpeed * 0.75 * dt,
        });
      }
    }
    if (telegraphRemaining <= 0) {
      const target = telegraphTarget ?? playerPos;
      if (
        blueprint.movementBehavior === "lunge-dash" &&
        runtime.abilityCooldownSeconds <= 0
      ) {
        const dashDir = normalizeVec({
          x: target.x - pos.x,
          y: target.y - pos.y,
        });
        runtime.phase = "dashing";
        runtime.phaseDurationSeconds = 0.36;
        runtime.phaseRemainingSeconds = 0.36;
        runtime.phaseStartPos = { ...pos };
        runtime.phaseTargetPos = {
          x: pos.x + dashDir.x * tuning.dashDistance,
          y: pos.y + dashDir.y * tuning.dashDistance,
        };
      } else {
        fireCurrentPowerSlot(target);
        attackCooldown = blueprint.stats.attackCooldownSeconds * cooldownMult;
        if (blueprint.movementBehavior === "flank") {
          runtime.strafeDirection = runtime.strafeDirection === 1 ? -1 : 1;
        }
      }
      telegraphRemaining = 0;
      telegraphTarget = null;
    }
    return packResult();
  }

  // --- 3. Aggro, pursuit memory & disengage hysteresis ---
  const effectiveDisengageRadius =
    tuning.disengageRadius ?? blueprint.stats.aggroRadius * 1.35;
  const sawPlayerNow =
    distToPlayer <= blueprint.stats.aggroRadius || Boolean(params.forceAggro);
  const overLeash = distFromHome > blueprint.stats.leashRadius;
  let isAggroed = Boolean(runtime.isAggroed);
  let timeSinceSaw = runtime.timeSinceSawPlayerSeconds ?? 0;
  let returningHome = Boolean(runtime.returningHome);

  if (overLeash) {
    isAggroed = false;
    timeSinceSaw = 0;
    returningHome =
      tuning.returnHomeOnDisengage && blueprint.movementBehavior !== "turret";
  } else if (sawPlayerNow) {
    isAggroed = true;
    timeSinceSaw = 0;
    returningHome = false;
  } else if (isAggroed) {
    timeSinceSaw += dt;
    const lostByRange = distToPlayer > effectiveDisengageRadius;
    const lostByTimer =
      tuning.pursuitMemorySeconds <= 0 ||
      timeSinceSaw >= tuning.pursuitMemorySeconds;
    if (lostByRange || lostByTimer) {
      isAggroed = false;
      timeSinceSaw = 0;
      returningHome =
        tuning.returnHomeOnDisengage && blueprint.movementBehavior !== "turret";
    }
  }

  runtime.isAggroed = isAggroed;
  runtime.timeSinceSawPlayerSeconds = timeSinceSaw;
  runtime.returningHome = returningHome;

  if (isAggroed) {
    if (Math.abs(toPlayerX) > 0.05) {
      facing = toPlayerX > 0 ? 1 : -1;
    }
    runtime.shieldAngleRad = Math.atan2(toPlayerY, toPlayerX);

    // Trigger special movement abilities when off cooldown
    if (
      blueprint.movementBehavior === "burrow" &&
      runtime.abilityCooldownSeconds <= 0 &&
      distToPlayer >= 1.8
    ) {
      runtime.phase = "burrowing";
      runtime.phaseDurationSeconds = 0.95;
      runtime.phaseRemainingSeconds = 0.95;
      runtime.phaseStartPos = { ...pos };
      runtime.phaseTargetPos = { ...playerPos };
      runtime.isUntargetable = true;
      return packResult(pos, 0, null);
    }

    if (
      blueprint.movementBehavior === "leap-slam" &&
      runtime.abilityCooldownSeconds <= 0 &&
      distToPlayer >= 2.2 &&
      distToPlayer <= 7.2
    ) {
      runtime.phase = "leaping";
      runtime.phaseDurationSeconds = 0.68;
      runtime.phaseRemainingSeconds = 0.68;
      runtime.phaseStartPos = { ...pos };
      runtime.phaseTargetPos = { ...playerPos };
      runtime.isUntargetable = true;
      return packResult(pos, 0.68, { ...playerPos });
    }

    if (
      blueprint.movementBehavior === "teleport-ambush" &&
      runtime.abilityCooldownSeconds <= 0 &&
      distToPlayer >= 2.2
    ) {
      const flankAngle =
        Math.atan2(pos.y - playerPos.y, pos.x - playerPos.x) +
        Math.PI +
        runtime.strafeDirection * 0.5;
      const blinkDest = resolveCollision({
        x: playerPos.x + Math.cos(flankAngle) * 1.9,
        y: playerPos.y + Math.sin(flankAngle) * 1.9,
      });
      runtime.phase = "teleporting";
      runtime.phaseDurationSeconds = 0.45;
      runtime.phaseRemainingSeconds = 0.45;
      runtime.phaseStartPos = { ...pos };
      runtime.phaseTargetPos = blinkDest;
      runtime.isUntargetable = true;
      return packResult(pos, 0.45, blinkDest);
    }

    if (
      blueprint.movementBehavior === "lunge-dash" &&
      runtime.abilityCooldownSeconds <= 0 &&
      distToPlayer <= 5.5 &&
      distToPlayer >= 1.6
    ) {
      telegraphRemaining = blueprint.stats.telegraphSeconds;
      telegraphTarget = { ...playerPos };
      return packResult();
    }

    // Enemy-only movement: Suicide Rusher arms detonation up close
    if (blueprint.movementBehavior === "kamikaze") {
      if (distToPlayer <= Math.max(1.85, blueprint.stats.attackRange)) {
        runtime.phase = "arming-detonate";
        runtime.phaseDurationSeconds = Math.max(
          0.5,
          blueprint.stats.telegraphSeconds,
        );
        runtime.phaseRemainingSeconds = runtime.phaseDurationSeconds;
        return packResult(pos, runtime.phaseDurationSeconds, { ...pos });
      }
      const dir = normalizeVec({ x: toPlayerX, y: toPlayerY });
      pos = resolveCollision({
        x: pos.x + dir.x * moveSpeed * 1.3 * dt,
        y: pos.y + dir.y * moveSpeed * 1.3 * dt,
      });
      return packResult();
    }

    // Enemy-only movement: Stationary Turret stays anchored and fires in range
    if (blueprint.movementBehavior === "turret") {
      if (distToPlayer <= blueprint.stats.attackRange && attackCooldown <= 0) {
        telegraphRemaining = blueprint.stats.telegraphSeconds;
        telegraphTarget = { ...playerPos };
      }
      return packResult();
    }

    // Enemy-only movement: Backline Retreater flees when approached, casts at range
    if (blueprint.movementBehavior === "coward-support") {
      if (distToPlayer < blueprint.stats.attackRange * 0.85) {
        const away = normalizeVec({ x: -toPlayerX, y: -toPlayerY });
        pos = resolveCollision({
          x: pos.x + away.x * moveSpeed * 1.05 * dt,
          y: pos.y + away.y * moveSpeed * 1.05 * dt,
        });
      }
      if (distToPlayer <= blueprint.stats.attackRange && attackCooldown <= 0) {
        telegraphRemaining = blueprint.stats.telegraphSeconds;
        telegraphTarget = { ...playerPos };
      }
      return packResult();
    }

    // Standard range check -> start telegraph
    const pursueStopDist =
      tuning.preferredRange ??
      Math.max(0.85, blueprint.stats.attackRange * 0.72);
    if (distToPlayer <= blueprint.stats.attackRange && attackCooldown <= 0) {
      telegraphRemaining = blueprint.stats.telegraphSeconds;
      telegraphTarget = { ...playerPos };
    } else if (blueprint.movementBehavior === "kite") {
      const dir = normalizeVec({ x: toPlayerX, y: toPlayerY });
      const retreatDist =
        tuning.preferredRange ?? blueprint.stats.attackRange * 0.58;
      if (distToPlayer < retreatDist) {
        pos = resolveCollision({
          x: pos.x - dir.x * moveSpeed * 0.95 * dt,
          y: pos.y - dir.y * moveSpeed * 0.95 * dt,
        });
      } else if (distToPlayer > blueprint.stats.attackRange * 0.9) {
        pos = resolveCollision({
          x: pos.x + dir.x * moveSpeed * dt,
          y: pos.y + dir.y * moveSpeed * dt,
        });
      }
    } else if (blueprint.movementBehavior === "flank") {
      const radial = normalizeVec({ x: toPlayerX, y: toPlayerY });
      const tangent = {
        x: -radial.y * runtime.strafeDirection,
        y: radial.x * runtime.strafeDirection,
      };
      const desiredDist =
        tuning.preferredRange ??
        Math.max(2.1, blueprint.stats.attackRange * 0.78);
      const radialWeight =
        distToPlayer > desiredDist + 0.5
          ? 0.55
          : distToPlayer < desiredDist - 0.5
            ? -0.45
            : 0;
      const moveDir = normalizeVec({
        x: tangent.x * 0.85 + radial.x * radialWeight,
        y: tangent.y * 0.85 + radial.y * radialWeight,
      });
      pos = resolveCollision({
        x: pos.x + moveDir.x * moveSpeed * dt,
        y: pos.y + moveDir.y * moveSpeed * dt,
      });
    } else if (distToPlayer > pursueStopDist) {
      const dir = normalizeVec({ x: toPlayerX, y: toPlayerY });
      pos = resolveCollision({
        x: pos.x + dir.x * moveSpeed * dt,
        y: pos.y + dir.y * moveSpeed * dt,
      });
    }
  } else if (returningHome && distFromHome > 0.35) {
    // Walk back toward spawn point after giving up pursuit
    const toHomeX = homePoint.x - pos.x;
    const toHomeY = homePoint.y - pos.y;
    const dir = normalizeVec({ x: toHomeX, y: toHomeY });
    if (Math.abs(dir.x) > 0.15) facing = dir.x > 0 ? 1 : -1;
    pos = resolveCollision({
      x: pos.x + dir.x * moveSpeed * 1.15 * dt,
      y: pos.y + dir.y * moveSpeed * 1.15 * dt,
    });
  } else if (
    blueprint.movementBehavior !== "turret" &&
    tuning.patrolSpeedMult > 0
  ) {
    runtime.returningHome = false;
    // Home territory patrol
    const patrolRadius = 1.15;
    const goalX = homePoint.x + Math.cos(patrolPhase) * patrolRadius;
    const goalY =
      homePoint.y + Math.sin(patrolPhase * 1.4) * patrolRadius * 0.72;
    const toGoalX = goalX - pos.x;
    const toGoalY = goalY - pos.y;
    if (Math.hypot(toGoalX, toGoalY) > 0.12) {
      const dir = normalizeVec({ x: toGoalX, y: toGoalY });
      if (Math.abs(dir.x) > 0.15) facing = dir.x > 0 ? 1 : -1;
      pos = resolveCollision({
        x: pos.x + dir.x * moveSpeed * tuning.patrolSpeedMult * dt,
        y: pos.y + dir.y * moveSpeed * tuning.patrolSpeedMult * dt,
      });
    }
  }

  return packResult();
}
