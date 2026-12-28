import type { VisualSetDefinition } from "@resync-game-framework/api";
import { ENEMY_ARCHETYPES } from "../../data/regionContent";
import type { ActiveAbilityDefinition } from "../abilities";
import {
  formatComboSequenceLabel,
  type PendingComboStepRuntime,
  resolveComboSteps,
} from "../comboWeapons";
import { consumeAbilityCharge } from "../cooldownLoops";
import {
  type ActiveAttackEffect,
  BASIC_ATTACK_RANGE,
  COMBO_WINDOW_SECONDS,
  castEquippedAbility,
  commandCompanions,
  computeDerivedStats,
  type EnemyInstance,
  fuseActiveCompanions,
  type GameplayEvent,
  type GameplayState,
  getEffectiveMeleeSpec,
  getEffectiveRangedSpec,
  getEquippedAbilityInSlot,
  getUnlockedEvolutionTierForLevel,
  infuseCompanions,
  LEVEL_UP_HEAL_AMOUNT,
  possessTargetEnemy,
  rallyCompanions,
  recallActiveProjectiles,
  recordDefeatedBossOutcome,
  requestBasicAttack,
  requestInkNova,
  resetComboOnDodge,
  STAT_POINTS_PER_LEVEL,
  sacrificeWeakestCompanion,
  setEquippedAbilityAtSlot,
  stepGameplayLoop,
  triggerRangedAttack,
} from "../gameplayLoop";
import {
  stepAirborneState,
  stepScheduledMeleeStrikes,
} from "../meleeBehaviors";
import {
  applyChargeToMeleeSpec,
  BASE_MELEE_SKILL_SPEC,
  clampSignedKnockbackDistance,
  composeMeleeSpec,
  computeMeleeStrikeOffsets,
  computeWeaponLungeEndpoint,
  evaluateWeaponSignatureHit,
  isTargetInWeaponHitVolume,
  MELEE_MODIFIER_PRESETS,
  MELEE_WEAPON_CATALOG,
  type MeleeModifier,
  type MeleeWeaponKind,
} from "../meleeSkills";
import {
  canPhaseThroughObstacles,
  computeTransformDashPosition,
  consumeStoredMomentum,
  stepRewindBufferByElapsedTime,
} from "../movementMechanics";
import { PASSIVE_CATALOG } from "../passives";
import { createExtendedProjectileState } from "../projectileBehaviors";
import {
  applyChargeToSpec,
  BASE_RANGED_ATTACK_SPEC,
  composeRangedSpec,
  type PendingProjectileSpawn,
  type PlayerProjectile,
  type ProjectileHit,
  type ProjectileModifier,
  RANGED_MODIFIER_PRESETS,
  RANGED_WEAPON_CATALOG,
  type RangedWeaponKind,
  spawnRangedProjectiles,
} from "../rangedProjectiles";
import type { MeleePresetKey, RangedPresetKey } from "../sandboxBuilder";
import {
  applyExtendedStatus,
  type ExtendedStatusId,
  stepExtendedStatusesDetailed,
} from "../statusReactions";
import {
  applyRangedRecoil,
  clampToBounds,
  DEFAULT_GRID_BOUNDS,
  DEFAULT_WANDERER_CONFIG,
  type GridPoint,
  requestDodge,
  stepWanderer,
  type WandererState,
} from "../wandererSimulation";
import {
  computeDefenseScaledBarrier,
  computeScaledCooldownSeconds,
} from "../weaponGems/scaling";
import {
  compilePowerRecipe,
  parseComboWeaponConfigFromRecipe,
  validateRecipeCompatibility,
} from "./compiler";
import {
  createDomainEventBuffer,
  createInitialPowerLabRuntime,
  createTickActivationBudgets,
  type DomainEventBuffer,
  emitCastRejection,
  emitDomainEvent,
  getOrCreateEnemyRuntime,
  pushVisualCue,
  resolveAuthoritativeEnemyHit,
  resolveStepXpProgression,
  type WorkingCombatArena,
} from "./dispatcher";
import {
  consumeRangedStepEvents,
  executeAreaDelivery,
  executeAuraDelivery,
  executeBeamDelivery,
  executeCompanionDelivery,
  executeDefenseDelivery,
  executeExtendedMeleeViaLane,
  executeMovementNodes,
  hasExtendedMeleeBehaviors,
  mergeResourceSlice,
  normalizeImpactStatusSpecs,
  runResourceCastTransaction,
  spawnRecipeSpatialEntities,
  stepActiveBeamsForTick,
  stepAndDispatchConditionalTriggers,
  stepCompanionRelationsForTick,
  stepExtendedMeleeForTick,
  stepMovementRuntimeForTick,
  stepResourcesForTick,
  stepSpatialIntegration,
} from "./integration/waveBRuntime";
import { stepMovementFormSafely } from "./movement/executor";
import { hasLineOfSight } from "./projectiles/sweptCollision";
import { createDefaultPowerRegistry, type PowerNodeRegistry } from "./registry";
import {
  createSeededRng,
  type DeterministicCombatStepResult,
  type ExecuteRecipeCastContext,
  normalizePoint,
  type PowerLabRuntimeState,
  type PowerRecipe,
  type PowerResourceDelta,
  type SeededRng,
  type StepPowerLabTickContext,
  type WanderersCombatCommand,
  type WanderersDomainEvent,
  type WorldCollisionAdapter,
} from "./types";

/**
 * Extracts active character evolution on-hit traits (`burn`, `frostBonusDamage`,
 * `leechHealPerHit`) so forged weapons and abilities run through `PowerRecipe`
 * honor the player's evolved elemental class identically to basic attacks.
 */
function buildArenaCharacterAffinity(
  gameplay: Partial<Pick<GameplayState, "affinityPath" | "stats">>,
): WorkingCombatArena["characterAffinity"] {
  if (!gameplay.affinityPath || !gameplay.stats) return undefined;
  return {
    affinityPath: gameplay.affinityPath,
    attackColor: gameplay.stats.attackColor,
    burnDamagePerSecond: gameplay.stats.burnDamagePerSecond,
    frostBonusDamage: gameplay.stats.frostBonusDamage,
    leechHealPerHit: gameplay.stats.leechHealPerHit,
  };
}

/**
 * Extracts weapon-bound lifesteal ratio from a compiled `PowerRecipe`
 * (e.g. when a `Siphon Gem` / `passive:blood-clemency` is socketed).
 */
function extractRecipeLifestealRatio(recipe: PowerRecipe): number {
  let ratio = 0;
  for (const node of recipe.nodes) {
    if (node.featureId !== "passive:blood-clemency") continue;
    const eff = PASSIVE_CATALOG["blood-clemency"].effect;
    if (eff.kind === "lifesteal") {
      ratio += eff.ratio;
    }
  }
  return Math.min(0.5, ratio);
}

/**
 * Executes a single resolved Combo Weapon step (either melee or ranged, plus
 * optional paired melee movement lunge and ghost lash/dash visual) inside an
 * active `WorkingCombatArena`. Shared identically by immediate cast step 0 and
 * queued staggered steps inside `stepPowerLabTick`.
 */
function executeSingleComboWeaponStep(
  arena: WorkingCombatArena,
  step: Omit<PendingComboStepRuntime, "delayRemainingSeconds">,
  playerPos: GridPoint,
  projectileRuntime: PowerLabRuntimeState["projectileRuntime"],
  scheduledMeleeStrikes: PowerLabRuntimeState["scheduledMeleeStrikes"],
  world: WorldCollisionAdapter,
  rng: SeededRng,
  simultaneousTargets?: readonly EnemyInstance[],
  showMovementTrail = true,
  playerDefense = 0,
): {
  barrierDelta: number;
  movedTo: GridPoint;
  nextProjectileRuntime: PowerLabRuntimeState["projectileRuntime"];
  nextScheduledMeleeStrikes: PowerLabRuntimeState["scheduledMeleeStrikes"];
  spawnedPending: PendingProjectileSpawn[];
  spawnedProjectiles: PlayerProjectile[];
} {
  let effectivePos = { ...playerPos };
  const aimDir = normalizePoint(step.aimDir);
  const aimAngle = Math.atan2(aimDir.y, aimDir.x);
  const impactStatuses = step.orderedStatuses as readonly ExtendedStatusId[];
  let barrierDelta = 0;
  const nextScheduled = [...scheduledMeleeStrikes];
  const nextProjRuntime = { ...projectileRuntime };
  const spawnedProjectiles: PlayerProjectile[] = [];
  const spawnedPending: PendingProjectileSpawn[] = [];

  // Optional paired movement lunge (e.g. Whip lunge/katana dash with Throwing Cards)
  if (step.movementWeapon) {
    const moveDef = MELEE_WEAPON_CATALOG[step.movementWeapon];
    if (moveDef.lungeDistance > 0) {
      const lunge = computeWeaponLungeEndpoint(
        effectivePos,
        aimDir,
        moveDef.lungeDistance,
        arena.enemies.map((e) => ({
          position: e.position,
          radius: ENEMY_ARCHETYPES[e.kind].radius * (e.isAlpha ? 1.28 : 1),
        })),
        world.resolveCollision,
      );
      if (lunge.distanceStepped > 0.001) {
        effectivePos = lunge.position;
      }
    }
    // When a melee movement style wraps a ranged step, show its ghost lash/dash trail
    if (step.domain === "ranged" && showMovementTrail) {
      arena.activeEffects.push({
        affinity: null,
        angle: aimAngle,
        color: moveDef.color,
        durationSeconds: 0.2,
        id: `combo-move-${arena.nextEffectIdRef.value}`,
        kind: "slash",
        origin: { ...effectivePos },
        radius: BASIC_ATTACK_RANGE * moveDef.rangeMultiplier * 0.85,
        remainingSeconds: 0.2,
        sweepDirection: step.stepIndex % 2 === 0 ? 1 : -1,
        weaponKind: step.movementWeapon,
      });
      arena.nextEffectIdRef.value += 1;
    }
  }

  emitDomainEvent(arena.eventBuffer, {
    actorId: step.actorId,
    aim: { ...aimDir },
    castId: step.castId,
    depth: 0,
    kind: "ability-cast",
    origin: { ...effectivePos },
    originEntityKind: "player",
    tags: [
      "combo-weapon",
      `combo-step:${step.stepIndex + 1}/${step.stepTotal}`,
      `${step.domain}:${step.weaponKind}`,
      ...(step.movementWeapon ? [`combo-move:${step.movementWeapon}`] : []),
    ],
    team: "player",
  });

  if (step.domain === "melee") {
    const meleeKind = step.weaponKind as MeleeWeaponKind;
    const spec = composeMeleeSpec(BASE_MELEE_SKILL_SPEC, [
      { kind: "weapon", weaponKind: meleeKind },
    ]);
    const reach = BASIC_ATTACK_RANGE * spec.rangeMultiplier;
    const stepDamage = Math.max(
      1,
      Math.round(
        step.baseDamage * spec.damageMultiplier + spec.flatDamageBonus,
      ),
    );
    const offsets = computeMeleeStrikeOffsets(spec.multiStrike, aimAngle);
    const immediateOffsets = offsets.filter((o) => o.delaySeconds <= 0);
    const delayedOffsets = offsets.filter((o) => o.delaySeconds > 0);
    const weaponColor = MELEE_WEAPON_CATALOG[meleeKind].color;

    for (const offset of immediateOffsets) {
      arena.activeEffects.push({
        affinity: null,
        angle: offset.angle,
        color: weaponColor,
        durationSeconds: 0.24,
        id: `combo-slash-${arena.nextEffectIdRef.value}`,
        kind: "slash",
        origin: { ...effectivePos },
        radius: reach,
        remainingSeconds: 0.24,
        sweepDirection: offset.sweepDirection,
        weaponKind: meleeKind,
      });
      arena.nextEffectIdRef.value += 1;
    }
    arena.legacyEvents.push("attack");

    for (const [idx, delayed] of delayedOffsets.entries()) {
      nextScheduled.push({
        actorId: step.actorId,
        angle: delayed.angle,
        baseDamage: stepDamage,
        castId: step.castId,
        color: weaponColor,
        critChance: spec.critChance,
        critMultiplier: spec.critMultiplier,
        damageRatio: 1,
        delayRemainingSeconds: delayed.delaySeconds,
        depth: 1,
        id: `combo-flurry-${step.id}-${idx}`,
        kind: "echo-strike",
        knockbackMultiplier: spec.knockbackMultiplier,
        position: { ...effectivePos },
        radius: reach,
        statuses: [...impactStatuses],
        sweepDirection: delayed.sweepDirection,
        weaponKind: meleeKind,
        widthMultiplier: spec.widthMultiplier,
      });
    }

    const matched: Array<{ enemy: EnemyInstance; strikeHits: number }> = [];
    for (const enemy of simultaneousTargets ?? arena.enemies) {
      if (!hasLineOfSight(effectivePos, enemy.position, world.walls)) continue;
      const arch = ENEMY_ARCHETYPES[enemy.kind];
      const enemyRadius = arch.radius * (enemy.isAlpha ? 1.28 : 1);
      let strikeHits = 0;
      for (const offset of immediateOffsets) {
        if (
          isTargetInWeaponHitVolume(
            effectivePos,
            enemy.position,
            enemyRadius,
            offset.angle,
            reach,
            spec.widthMultiplier,
            meleeKind,
            spec.fullCircle,
          )
        ) {
          strikeHits += 1;
          if (spec.multiStrike.pattern !== "cross") break;
        }
      }
      if (strikeHits > 0) {
        matched.push({ enemy, strikeHits: Math.min(2, strikeHits) });
      }
    }

    for (const entry of matched) {
      for (let hitIdx = 0; hitIdx < entry.strikeHits; hitIdx += 1) {
        const currentTarget = arena.enemies.find(
          (e) => e.id === entry.enemy.id,
        );
        if (!currentTarget || currentTarget.health <= 0) break;
        const dx = currentTarget.position.x - effectivePos.x;
        const dy = currentTarget.position.y - effectivePos.y;
        const dist = Math.hypot(dx, dy) || 1;
        const knockDir = { x: dx / dist, y: dy / dist };
        const targetRt = arena.enemyRuntime[currentTarget.id];
        const sig = evaluateWeaponSignatureHit({
          attackerPos: effectivePos,
          hitTargetCount: matched.length,
          reach,
          targetFacing: targetRt?.facing ?? currentTarget.facing,
          targetHasBleed: currentTarget.bleedRemainingSeconds > 0,
          targetHealth: currentTarget.health,
          targetMaxHealth: currentTarget.maxHealth,
          targetPos: currentTarget.position,
          weaponKind: meleeKind,
        });
        const strikeStatuses = [...impactStatuses];
        if (sig.applyBleedOnHit && !strikeStatuses.includes("bleed")) {
          strikeStatuses.push("bleed");
        }
        if (sig.bonusStunSeconds > 0 && !strikeStatuses.includes("stun")) {
          strikeStatuses.push("stun");
        }
        if (sig.bonusBarrierAmount > 0 && hitIdx === 0) {
          barrierDelta += computeDefenseScaledBarrier(
            sig.bonusBarrierAmount,
            { defense: playerDefense },
            0.6,
          );
        }
        const knockbackDist =
          hitIdx === entry.strikeHits - 1
            ? clampSignedKnockbackDistance(
                effectivePos,
                currentTarget.position,
                0.8 * spec.knockbackMultiplier,
                0.85,
              )
            : 0;
        resolveAuthoritativeEnemyHit(arena, {
          actorId: step.actorId,
          castId: step.castId,
          critChance: Math.min(1, spec.critChance + sig.bonusCritChance),
          critMultiplier: spec.critMultiplier,
          depth: 0,
          impactStatuses: strikeStatuses,
          knockbackDir: knockDir,
          knockbackDist,
          origin: { ...effectivePos },
          originEntityKind: "player",
          rawDamage: Math.max(1, Math.round(stepDamage * sig.damageMultiplier)),
          resolveCollision: world.resolveCollision,
          rng,
          tags: ["combo-weapon", "melee", `weapon:${meleeKind}`],
          targetEnemyId: currentTarget.id,
          team: "player",
        });
      }
    }
  } else {
    const rangedKind = step.weaponKind as RangedWeaponKind;
    const baseSpec = composeRangedSpec(
      {
        ...BASE_RANGED_ATTACK_SPEC,
        damage: Math.max(1, Math.round(step.baseDamage * 0.85)),
      },
      [{ kind: "weapon", weaponKind: rangedKind }],
    );
    const chargedSpec = applyChargeToSpec(baseSpec, step.chargeRatio);
    const spawned = spawnRangedProjectiles(
      chargedSpec,
      effectivePos,
      aimDir,
      step.chargeRatio,
      arena.nextEffectIdRef,
      {
        castId: step.castId,
        depth: 0,
        extendedBehaviors: chargedSpec.extendedBehaviors,
        originEntityKind: "player",
        ownerActorId: step.actorId,
      },
    );
    arena.activeEffects.push({
      affinity: null,
      angle: Math.atan2(aimDir.y, aimDir.x),
      color: RANGED_WEAPON_CATALOG[rangedKind].color,
      durationSeconds: 0.28,
      id: `rcast-${arena.nextEffectIdRef.value}`,
      kind: "ranged-cast",
      origin: { ...effectivePos },
      radius: 1,
      rangedWeaponKind: rangedKind,
      remainingSeconds: 0.28,
    });
    arena.nextEffectIdRef.value += 1;

    const combinedStatuses: ExtendedStatusId[] = [...impactStatuses];
    for (const s of chargedSpec.statusEffects ?? []) {
      if (!combinedStatuses.includes(s.kind)) {
        combinedStatuses.push(s.kind);
      }
    }
    for (const proj of spawned.projectiles) {
      nextProjRuntime[proj.id] = {
        castId: step.castId,
        critChance: Math.min(1, 0.08 + (chargedSpec.critChanceBonus ?? 0)),
        critMultiplier: 1.75 + (chargedSpec.critMultiplierBonus ?? 0),
        depth: 0,
        extendedState: createExtendedProjectileState(
          chargedSpec.extendedBehaviors ?? [],
          proj.damage,
          proj.radius,
          proj.speed,
          0,
        ),
        orderedStatuses: combinedStatuses,
        originEntityKind: "player",
        ownerActorId: step.actorId,
      };
      emitDomainEvent(arena.eventBuffer, {
        actorId: step.actorId,
        aim: { x: Math.cos(proj.angle), y: Math.sin(proj.angle) },
        castId: step.castId,
        depth: 0,
        kind: "projectile-spawned",
        origin: { ...proj.position },
        originEntityKind: "projectile",
        tags: ["combo-weapon", "projectile", `ranged-weapon:${rangedKind}`],
        team: "player",
      });
    }
    spawnedProjectiles.push(...spawned.projectiles);
    spawnedPending.push(...spawned.pending);
    arena.legacyEvents.push("ranged-attack");
  }

  return {
    barrierDelta,
    movedTo: effectivePos,
    nextProjectileRuntime: nextProjRuntime,
    nextScheduledMeleeStrikes: nextScheduled,
    spawnedPending,
    spawnedProjectiles,
  };
}

/**
 * Builds a default pure `WorldCollisionAdapter` bounded to `DEFAULT_GRID_BOUNDS`.
 * @returns Default collision and surface adapter
 */
export function createDefaultWorldCollisionAdapter(): WorldCollisionAdapter {
  return {
    bounds: DEFAULT_GRID_BOUNDS,
    getSurface: () => "grass",
    isWalkable: (p) =>
      p.x >= DEFAULT_GRID_BOUNDS.minX &&
      p.x <= DEFAULT_GRID_BOUNDS.maxX &&
      p.y >= DEFAULT_GRID_BOUNDS.minY &&
      p.y <= DEFAULT_GRID_BOUNDS.maxY,
    resolveCollision: (p) => clampToBounds(p, DEFAULT_GRID_BOUNDS),
  };
}

/**
 * Ensures a `GameplayState` carries an initialized `PowerLabRuntimeState`.
 * @param runtime - Optional existing runtime state
 * @returns Non-null `PowerLabRuntimeState`
 */
export function ensurePowerLabRuntime(
  runtime: PowerLabRuntimeState | undefined,
): PowerLabRuntimeState {
  return runtime ?? createInitialPowerLabRuntime();
}

/**
 * Seeds initial extended statuses on an enemy in `PowerLabRuntimeState`
 * (used by Arena scenarios, reaction bench, and Demo 1 wet targets).
 *
 * @param runtime - Current Power Lab runtime
 * @param enemyId - Target enemy ID
 * @param statuses - Statuses to apply in order
 * @returns Updated `PowerLabRuntimeState`
 */
export function applyInitialStatusesToEnemyRuntime(
  runtime: PowerLabRuntimeState,
  enemyId: string,
  statuses: readonly ExtendedStatusId[],
): PowerLabRuntimeState {
  const existing = getOrCreateEnemyRuntime(runtime.enemyRuntime, enemyId);
  let nextList = [...existing.extendedStatuses];
  for (const statusId of statuses) {
    nextList = applyExtendedStatus(nextList, statusId);
  }
  return {
    ...runtime,
    enemyRuntime: {
      ...runtime.enemyRuntime,
      [enemyId]: {
        ...existing,
        extendedStatuses: nextList,
      },
    },
  };
}

/**
 * Builds a slotted `ActiveAbilityDefinition` directly from a `PowerRecipe`
 * so any recipe can be equipped in slots 1–3 and run through the real hotbar.
 *
 * @param recipe - Validated `PowerRecipe`
 * @returns Playable `ActiveAbilityDefinition` carrying `powerRecipe`
 */
export function buildAbilityDefinitionFromRecipe(
  recipe: PowerRecipe,
): ActiveAbilityDefinition {
  if (recipe.delivery === "melee") {
    const meleeModifiers: MeleeModifier[] = [];
    for (const node of recipe.nodes) {
      if (node.featureId.startsWith("melee-weapon:")) {
        const weaponKind = node.featureId.slice(
          "melee-weapon:".length,
        ) as MeleeWeaponKind;
        meleeModifiers.push({ kind: "weapon", weaponKind });
      } else if (node.featureId.startsWith("melee-preset:")) {
        const key = node.featureId.slice(
          "melee-preset:".length,
        ) as MeleePresetKey;
        const mod = MELEE_MODIFIER_PRESETS[key];
        if (mod) meleeModifiers.push(mod);
      }
    }
    return {
      color: recipe.presentation.accentColor,
      cooldownSeconds: Math.max(0.25, recipe.costs.cooldownSeconds),
      description: recipe.description,
      effect: { kind: "melee-cast", modifiers: meleeModifiers },
      id: recipe.id,
      manaCost: Math.max(0, recipe.costs.manaCost),
      maxCharges:
        recipe.costs.maxCharges > 1 ? recipe.costs.maxCharges : undefined,
      name: recipe.name,
      powerRecipe: recipe,
    };
  }

  const rangedModifiers: ProjectileModifier[] = [];
  for (const node of recipe.nodes) {
    if (node.featureId.startsWith("ranged-weapon:")) {
      const weaponKind = node.featureId.slice(
        "ranged-weapon:".length,
      ) as RangedWeaponKind;
      rangedModifiers.push({ kind: "weapon", weaponKind });
    } else if (node.featureId.startsWith("ranged-preset:")) {
      const key = node.featureId.slice(
        "ranged-preset:".length,
      ) as RangedPresetKey;
      const mod = RANGED_MODIFIER_PRESETS[key];
      if (mod) rangedModifiers.push(mod);
    }
  }
  return {
    color: recipe.presentation.accentColor,
    cooldownSeconds: Math.max(0.25, recipe.costs.cooldownSeconds),
    description: recipe.description,
    effect: { kind: "ranged-cast", modifiers: rangedModifiers },
    id: recipe.id,
    manaCost: Math.max(0, recipe.costs.manaCost),
    maxCharges:
      recipe.costs.maxCharges > 1 ? recipe.costs.maxCharges : undefined,
    name: recipe.name,
    powerRecipe: recipe,
  };
}

/**
 * Executes a `PowerRecipe` cast inside the unified simulation spine.
 * Called identically by slotted `castEquippedAbility`, `test-cast`, and preview.
 *
 * @param gameplay - Current gameplay state
 * @param runtime - Current Power Lab runtime
 * @param recipe - Authored `PowerRecipe`
 * @param actorId - Casting actor identifier
 * @param playerPos - Caster world position
 * @param aimDir - Normalized or raw aim vector
 * @param chargeRatio - Optional charge progress in `[0, 1]`
 * @param resolveCollision - World collision resolver
 * @param rng - Deterministic PRNG
 * @param registry - Active feature registry
 * @returns Updated gameplay, runtime, legacy events, and ordered domain events
 */
export function executeRecipeCast(
  gameplay: GameplayState,
  runtime: PowerLabRuntimeState,
  recipe: PowerRecipe,
  actorId: string,
  playerPos: GridPoint,
  aimDir: GridPoint,
  chargeRatio: number,
  resolveCollision: (point: GridPoint) => GridPoint,
  rng: SeededRng,
  registry: PowerNodeRegistry = createDefaultPowerRegistry(),
  context?: ExecuteRecipeCastContext & { visualSet?: VisualSetDefinition },
): {
  barrierDelta?: number;
  domainEvents: WanderersDomainEvent[];
  gameplay: GameplayState;
  hpSpent?: number;
  legacyEvents: GameplayEvent[];
  manaSpent?: number;
  playerHealAmount: number;
  rejected: boolean;
  runtime: PowerLabRuntimeState;
  updatedWanderer?: WandererState;
} {
  const eventBuffer = createDomainEventBuffer(runtime.tick, runtime.nextSeq);
  const castId = `cast-${runtime.nextCastCounter}`;
  const normalizedAim = normalizePoint(aimDir);
  const worldAdapter: WorldCollisionAdapter = context?.world ?? {
    bounds: DEFAULT_GRID_BOUNDS,
    getSurface: () => "grass",
    isWalkable: (p) =>
      p.x >= DEFAULT_GRID_BOUNDS.minX &&
      p.x <= DEFAULT_GRID_BOUNDS.maxX &&
      p.y >= DEFAULT_GRID_BOUNDS.minY &&
      p.y <= DEFAULT_GRID_BOUNDS.maxY,
    resolveCollision,
  };

  // Validate recipe prerequisites, depth/cycles, costs & node handlers before executing
  const diagnostics = validateRecipeCompatibility(recipe, registry, gameplay);
  const blocking = diagnostics.find(
    (d) => d.kind === "incompatible" || d.kind === "requires",
  );
  let reason = blocking?.message;
  if (
    recipe.delivery === "construct" &&
    !recipe.nodes.some((n) => n.featureId.startsWith("spatial:"))
  )
    reason = "Choose a spatial entity before casting a construct.";
  const isPackTacticalSkill =
    recipe.delivery === "companion" &&
    recipe.tags.some((t) => t.startsWith("pack-mode:"));
  const permanentCompanions = gameplay.companions.filter(
    (c) => !c.isTemporary,
  ).length;
  if (
    recipe.delivery === "companion" &&
    !isPackTacticalSkill &&
    permanentCompanions >= gameplay.maxCompanions
  )
    reason = "Companion slots are full.";
  if (
    recipe.delivery === "projectile" &&
    gameplay.playerProjectiles.length + gameplay.pendingProjectiles.length >= 96
  )
    reason = "Projectile limit reached.";
  if (reason) {
    emitCastRejection(eventBuffer, actorId, castId, playerPos, reason);
    return {
      domainEvents: eventBuffer.events,
      gameplay,
      legacyEvents: [],
      playerHealAmount: 0,
      rejected: true,
      runtime: { ...runtime, nextSeq: eventBuffer.nextSeq },
      updatedWanderer: context?.wanderer,
    };
  }

  const compiled = compilePowerRecipe(recipe, gameplay, registry);
  const budgets = runtime.activeTickBudgets ?? createTickActivationBudgets();
  const nextCueRef = { value: runtime.nextCueCounter };
  const nextEffectIdRef = { value: gameplay.nextEffectId };
  const impactStatusSpecs = normalizeImpactStatusSpecs(
    compiled.orderedImpactStatuses,
    compiled.orderedImpactStatusSpecs,
  );

  // Atomic B6 resource cast transaction (blood-magic, heat, overcharge, shield-conversion, etc.)
  let workingGameplay = gameplay;
  let workingRuntime = runtime;
  let workingWanderer = context?.wanderer;
  let effectiveCastDamage = compiled.modifiedDamage;
  let resourceManaSpent: number | undefined;
  let resourceHpSpent = 0;
  let resourceBarrierDelta = 0;

  const resourceTx = runResourceCastTransaction(
    workingGameplay,
    workingRuntime,
    workingWanderer,
    compiled,
    chargeRatio,
    recipe.costs.manaCost,
  );
  if (resourceTx) {
    if (!resourceTx.allowed) {
      emitCastRejection(
        eventBuffer,
        actorId,
        castId,
        playerPos,
        resourceTx.rejectionReason ?? "resource-rejected",
      );
      return {
        domainEvents: eventBuffer.events,
        gameplay,
        legacyEvents: [],
        playerHealAmount: 0,
        rejected: true,
        runtime: { ...runtime, nextSeq: eventBuffer.nextSeq },
        updatedWanderer: context?.wanderer,
      };
    }
    workingRuntime = mergeResourceSlice(workingRuntime, resourceTx.nextRuntime);
    workingRuntime = {
      ...workingRuntime,
      activeResourceModifiers: {
        ...workingRuntime.activeResourceModifiers,
        ...compiled.resourceModifiers,
      },
    };
    effectiveCastDamage = Math.max(
      1,
      Math.round(resourceTx.damageContext.effectiveAttackDamage),
    );
    resourceManaSpent = resourceTx.resourceDelta.manaSpent;
    resourceHpSpent = resourceTx.resourceDelta.hpSpent;
    resourceBarrierDelta = resourceTx.resourceDelta.barrierDelta;
    if (resourceTx.resourceDelta.barrierDelta !== 0) {
      workingGameplay = {
        ...workingGameplay,
        playerBarrier: {
          ...workingGameplay.playerBarrier,
          amount: Math.max(0, resourceTx.nextAccount.barrier),
        },
      };
    }
    if (workingWanderer) {
      workingWanderer = {
        ...workingWanderer,
        health: Math.max(
          0,
          Math.min(
            resourceTx.damageContext.effectiveMaxHealth,
            resourceTx.nextAccount.health,
          ),
        ),
        mana: Math.max(0, resourceTx.nextAccount.mana),
      };
    }
  }

  if (
    (recipe.delivery === "projectile" ||
      recipe.delivery === "melee" ||
      recipe.delivery === "beam" ||
      recipe.delivery === "area") &&
    workingRuntime.momentumStorage.storedPower > 0 &&
    !compiled.movementMechanics.includes("momentum-storage")
  ) {
    const consumedMom = consumeStoredMomentum(workingRuntime.momentumStorage);
    if (consumedMom.bonusDamage > 0) {
      effectiveCastDamage += consumedMom.bonusDamage;
      workingRuntime = {
        ...workingRuntime,
        momentumStorage: consumedMom.state,
      };
      emitDomainEvent(eventBuffer, {
        actorId,
        amount: consumedMom.bonusDamage,
        castId,
        depth: 0,
        kind: "resource-changed",
        origin: { ...playerPos },
        originEntityKind: "player",
        tags: ["movement:momentum-storage", "consumed"],
        team: "player",
      });
    }
  }
  if (
    (recipe.delivery === "projectile" ||
      recipe.delivery === "melee" ||
      recipe.delivery === "beam" ||
      recipe.delivery === "area") &&
    (workingRuntime.perfectDodgeNextHitBonusMult ?? 1) > 1
  ) {
    effectiveCastDamage = Math.max(
      1,
      Math.round(
        effectiveCastDamage *
          (workingRuntime.perfectDodgeNextHitBonusMult ?? 1),
      ),
    );
    workingRuntime = {
      ...workingRuntime,
      perfectDodgeNextHitBonusMult: undefined,
    };
  }

  emitDomainEvent(eventBuffer, {
    actorId,
    aim: normalizedAim,
    castId,
    depth: 0,
    kind: "ability-cast",
    origin: { ...playerPos },
    originEntityKind: "player",
    tags: [recipe.delivery, ...recipe.tags],
    team: "player",
  });

  if (recipe.delivery === "projectile" || recipe.delivery === "melee") {
    workingRuntime = {
      ...workingRuntime,
      pendingCopies: [
        ...(workingRuntime.pendingCopies ?? []),
        {
          aimDir: normalizedAim,
          baseDamage: effectiveCastDamage,
          kind:
            recipe.delivery === "melee"
              ? ("melee" as const)
              : ("ranged" as const),
          origin: playerPos,
          ownerActorId: actorId,
          sourceActionId: castId,
        },
      ].slice(-12),
    };
  }
  const channel = compiled.meleeBehaviors.find((b) => b.kind === "channeling");
  if (channel) {
    const weaponNode = recipe.nodes.find((n) =>
      n.featureId.startsWith("melee-weapon:"),
    );
    const channelWeaponKind = weaponNode
      ? (weaponNode.featureId.slice("melee-weapon:".length) as MeleeWeaponKind)
      : "punch";
    workingRuntime = {
      ...workingRuntime,
      channelAimDir: { ...normalizedAim },
      channelColor: recipe.presentation.accentColor,
      channelConfig: channel,
      channelDamage: effectiveCastDamage,
      channelReach: Math.max(1.8, compiled.effectiveRange),
      channelWeaponKind,
    };
  }
  // Register any recipe-authored B8 conditional rules (deduped by rule id)
  if (compiled.triggerRules.length > 0) {
    const existingIds = new Set(
      workingRuntime.conditionalRules.map((r) => r.id),
    );
    const added = compiled.triggerRules.filter((r) => !existingIds.has(r.id));
    if (added.length > 0) {
      workingRuntime = {
        ...workingRuntime,
        conditionalRules: [...workingRuntime.conditionalRules, ...added],
      };
    }
  }

  // Spawn any recipe-authored B4 spatial entities (capped at budgets.maxSpatialEntities)
  if (compiled.spatialEntities.length > 0) {
    const spRes = spawnRecipeSpatialEntities(
      workingRuntime,
      { ...compiled, modifiedDamage: effectiveCastDamage },
      playerPos,
      normalizedAim,
      castId,
      budgets,
      eventBuffer,
    );
    nextCueRef.value = spRes.nextCueCounter;
    workingRuntime = {
      ...workingRuntime,
      nextCueCounter: spRes.nextCueCounter,
      spatialEntities: spRes.spatialEntities,
      visualCues: spRes.visualCues,
    };
  }

  // Execute B5 movement mechanics if present on movement delivery or non-movement cast
  let effectivePlayerPos = playerPos;
  let movementManaRefund = 0;
  if (
    compiled.delivery === "movement" ||
    compiled.movementMechanics.length > 0
  ) {
    const moveRes = executeMovementNodes(
      workingRuntime,
      compiled,
      actorId,
      playerPos,
      normalizedAim,
      workingWanderer?.health ?? workingGameplay.stats.maxHealth,
      worldAdapter,
      eventBuffer,
      castId,
      workingGameplay.enemies,
      workingGameplay.projectiles,
      recipe.targeting.maxRange ||
        recipe.geometry.range ||
        compiled.effectiveRange,
    );
    if (moveRes.targetId && moveRes.targetTo)
      workingGameplay = {
        ...workingGameplay,
        enemies: workingGameplay.enemies.map((e) =>
          e.id === moveRes.targetId
            ? { ...e, position: moveRes.targetTo ?? e.position }
            : e,
        ),
      };
    if (moveRes.invulnExtensionSeconds) {
      workingGameplay = {
        ...workingGameplay,
        playerInvulnSeconds: Math.max(
          workingGameplay.playerInvulnSeconds,
          moveRes.invulnExtensionSeconds,
        ),
      };
    }
    if (moveRes.manaRefund) {
      movementManaRefund = moveRes.manaRefund;
    }
    effectivePlayerPos = moveRes.movedTo;
    workingRuntime = moveRes.runtime;
    if (moveRes.instantHits && moveRes.instantHits.length > 0) {
      const moveArena: WorkingCombatArena = {
        activeEffects: [...workingGameplay.activeEffects],
        alphaBonusPoints: 0,
        arenaRules: workingRuntime.arenaRules,
        bossDefeated: workingGameplay.runStats.bossDefeated,
        budgets,
        characterAffinity: buildArenaCharacterAffinity(workingGameplay),
        defeatedEnemyIds: { ...workingRuntime.defeatedEnemyIds },
        dyingEnemies: [...workingGameplay.dyingEnemies],
        enemies: [...workingGameplay.enemies],
        enemyRuntime: { ...workingRuntime.enemyRuntime },
        eventBuffer,
        floatingTexts: [...workingGameplay.floatingTexts],
        kills: 0,
        legacyEvents: [],
        nextCueRef,
        nextEffectIdRef,
        totalXpAwarded: 0,
        visualCues: [...workingRuntime.visualCues],
        wildsTraits: workingGameplay.stats.wildsTraits,
      };
      for (const hit of moveRes.instantHits) {
        const dmg = Math.max(
          1,
          Math.round(effectiveCastDamage * hit.damageRatio),
        );
        resolveAuthoritativeEnemyHit(moveArena, {
          actorId,
          castId,
          critChance: compiled.critChance,
          critMultiplier: compiled.critMultiplier,
          depth: 0,
          impactStatuses: compiled.orderedImpactStatuses,
          impactStatusSpecs,
          knockbackDir: hit.knockbackDir,
          knockbackDist: hit.knockbackDist,
          origin: { ...playerPos },
          originEntityKind: "player",
          rawDamage: dmg,
          resolveCollision: worldAdapter.resolveCollision,
          rng,
          tags: [hit.tag],
          targetEnemyId: hit.enemyId,
          team: "player",
        });
      }
      const moveXp = applyArenaXpAndEvolution(
        workingGameplay,
        moveArena,
        effectivePlayerPos,
      );
      workingGameplay = {
        ...workingGameplay,
        activeEffects: moveArena.activeEffects,
        defeatedEncounterIds: moveXp.defeatedEncounterIds,
        dyingEnemies: moveArena.dyingEnemies,
        enemies: moveArena.enemies,
        floatingTexts: moveArena.floatingTexts,
        level: moveXp.level,
        levelUpCelebrationSeconds: moveXp.levelUpCelebrationSeconds,
        nextEffectId: nextEffectIdRef.value,
        pendingEvolutionChoice: moveXp.pendingEvolutionChoice,
        runStats: {
          ...workingGameplay.runStats,
          bossDefeated: moveArena.bossDefeated,
          enemiesDefeated:
            workingGameplay.runStats.enemiesDefeated + moveArena.kills,
        },
        runStatus: moveArena.bossDefeated
          ? "victory"
          : workingGameplay.runStatus,
        stats: moveXp.stats,
        toast: moveXp.toast,
        unspentStatPoints: moveXp.unspentStatPoints,
        xp: moveXp.xp,
        xpToNextLevel: moveXp.xpToNextLevel,
      };
      const moveTotalHeal =
        moveXp.levelHeal + (moveArena.leechHealAccumulated ?? 0);
      if (moveTotalHeal > 0 && workingWanderer) {
        workingWanderer = {
          ...workingWanderer,
          health: Math.min(
            moveXp.stats.maxHealth,
            workingWanderer.health + moveTotalHeal,
          ),
          maxHealth: moveXp.stats.maxHealth,
        };
      }
      // Handle Reset Dash cooldown refund (40% on hit, full reset on kill)
      const resetHit = moveRes.instantHits.find(
        (h) => h.resetOnKill || h.refundOnHitRatio,
      );
      if (resetHit) {
        if (moveArena.kills > 0 && resetHit.resetOnKill) {
          const nextCds = { ...workingGameplay.abilityCooldowns };
          delete nextCds[recipe.id];
          workingGameplay = { ...workingGameplay, abilityCooldowns: nextCds };
          emitDomainEvent(eventBuffer, {
            actorId,
            castId,
            depth: 0,
            kind: "trigger-fired",
            origin: { ...effectivePlayerPos },
            originEntityKind: "player",
            tags: ["movement:reset-dash", "cooldown-reset"],
            team: "player",
          });
        } else if (resetHit.refundOnHitRatio) {
          const prevCd =
            workingGameplay.abilityCooldowns[recipe.id] ??
            recipe.costs.cooldownSeconds;
          workingGameplay = {
            ...workingGameplay,
            abilityCooldowns: {
              ...workingGameplay.abilityCooldowns,
              [recipe.id]: Math.max(
                0,
                prevCd * (1 - resetHit.refundOnHitRatio),
              ),
            },
          };
          emitDomainEvent(eventBuffer, {
            actorId,
            castId,
            depth: 0,
            kind: "trigger-fired",
            origin: { ...effectivePlayerPos },
            originEntityKind: "player",
            tags: ["movement:reset-dash", "cooldown-refund"],
            team: "player",
          });
        }
      }
      workingRuntime = {
        ...workingRuntime,
        defeatedEnemyIds: moveArena.defeatedEnemyIds,
        enemyRuntime: moveArena.enemyRuntime,
        nextCueCounter: nextCueRef.value,
        visualCues: moveArena.visualCues,
      };
    }
    if (workingWanderer) {
      workingWanderer = {
        ...workingWanderer,
        health: moveRes.restoredHealth ?? workingWanderer.health,
        mana: Math.min(
          workingWanderer.maxMana,
          workingWanderer.mana + movementManaRefund,
        ),
        position: { ...effectivePlayerPos },
      };
    }
  }

  // Projectile delivery (e.g. Demo 1: Cone x3 + Homing + [Wet, Shock])
  if (recipe.delivery === "projectile") {
    const extraModifiers: ProjectileModifier[] = [];
    for (const node of recipe.nodes) {
      if (node.featureId.startsWith("ranged-weapon:")) {
        const weaponKind = node.featureId.slice(
          "ranged-weapon:".length,
        ) as RangedWeaponKind;
        extraModifiers.push({ kind: "weapon", weaponKind });
      } else if (node.featureId.startsWith("ranged-preset:")) {
        const key = node.featureId.slice(
          "ranged-preset:".length,
        ) as RangedPresetKey;
        const mod = RANGED_MODIFIER_PRESETS[key];
        if (mod) extraModifiers.push(mod);
      }
    }
    if (recipe.nodes.some((n) => n.featureId === "ranged-preset:recallBlade")) {
      const recalled = recallActiveProjectiles(
        workingGameplay,
        effectivePlayerPos,
      );
      if (recalled.recalledCount > 0) {
        return {
          barrierDelta: 0,
          domainEvents: eventBuffer.events,
          gameplay: recalled.gameplay,
          hpSpent: 0,
          legacyEvents: ["projectile-recalled"],
          manaSpent: 0,
          playerHealAmount: 0,
          rejected: false,
          runtime: { ...workingRuntime, nextSeq: eventBuffer.nextSeq },
          updatedWanderer: context?.wanderer,
        };
      }
    }
    const baseSpec = getEffectiveRangedSpec(workingGameplay, extraModifiers);
    const compiledSpec = {
      ...baseSpec,
      damage: effectiveCastDamage,
      maxRange: Math.max(0.5, compiled.effectiveRange || baseSpec.maxRange),
      multiShot:
        compiled.shotCount > 0
          ? { ...baseSpec.multiShot, count: compiled.shotCount }
          : baseSpec.multiShot,
      radius: Math.max(0.15, compiled.radius || baseSpec.radius),
      speed: Math.max(1, compiled.projectileSpeed || baseSpec.speed),
    };
    const chargedSpec = applyChargeToSpec(compiledSpec, chargeRatio);
    const spawned = spawnRangedProjectiles(
      chargedSpec,
      effectivePlayerPos,
      normalizedAim,
      chargeRatio,
      nextEffectIdRef,
      {
        castId,
        depth: 0,
        extendedBehaviors: compiled.projectileBehaviors,
        originEntityKind: "player",
        ownerActorId: actorId,
      },
    );

    const remaining = Math.max(
      0,
      budgets.maxLiveProjectiles -
        workingGameplay.playerProjectiles.length -
        workingGameplay.pendingProjectiles.length,
    );
    if (spawned.projectiles.length + spawned.pending.length > remaining) {
      spawned.projectiles.splice(remaining);
      spawned.pending.splice(remaining - spawned.projectiles.length);
      emitCastRejection(
        eventBuffer,
        actorId,
        castId,
        playerPos,
        "max-live-projectiles-exceeded",
        "budget-exhausted",
      );
    }
    const nextProjectileRuntime = { ...workingRuntime.projectileRuntime };
    for (const proj of spawned.projectiles) {
      if (context?.visualSet) {
        proj.visualSet = context.visualSet;
      }
      nextProjectileRuntime[proj.id] = {
        castId,
        critChance: compiled.critChance,
        critMultiplier: compiled.critMultiplier,
        depth: 0,
        extendedState: createExtendedProjectileState(
          compiled.projectileBehaviors,
          proj.damage,
          proj.radius,
          proj.speed,
          0,
        ),
        orderedStatuses: [...compiled.orderedImpactStatuses],
        orderedStatusSpecs: impactStatusSpecs,
        originEntityKind: "player",
        ownerActorId: actorId,
      };
      emitDomainEvent(eventBuffer, {
        actorId,
        aim: { x: Math.cos(proj.angle), y: Math.sin(proj.angle) },
        castId,
        depth: 0,
        kind: "projectile-spawned",
        origin: { ...proj.position },
        originEntityKind: "projectile",
        tags: ["projectile", ...compiled.orderedImpactStatuses],
        team: "player",
      });
    }

    const rangedKey = chargedSpec.weaponKind ?? "arcane-bolt";
    const rangedDef = RANGED_WEAPON_CATALOG[rangedKey];
    const recoilDist = rangedDef.recoilDistance * (1 + chargeRatio * 0.45);
    if (workingWanderer && recoilDist > 0) {
      workingWanderer = applyRangedRecoil(
        workingWanderer,
        normalizedAim,
        recoilDist,
      );
    }

    const rangedCastEffect: ActiveAttackEffect = {
      affinity: workingGameplay.affinityPath,
      angle: Math.atan2(normalizedAim.y, normalizedAim.x),
      color: recipe.presentation.accentColor,
      durationSeconds: 0.28,
      id: `rcast-${nextEffectIdRef.value}`,
      kind: "ranged-cast",
      origin: { ...effectivePlayerPos },
      radius: 1,
      rangedWeaponKind: rangedKey,
      remainingSeconds: 0.28,
    };
    nextEffectIdRef.value += 1;

    return {
      barrierDelta: resourceBarrierDelta,
      domainEvents: eventBuffer.events,
      gameplay: {
        ...workingGameplay,
        activeEffects: [
          ...workingGameplay.activeEffects.filter(
            (e) => e.kind !== "ranged-cast",
          ),
          rangedCastEffect,
        ],
        nextEffectId: nextEffectIdRef.value,
        pendingProjectiles: [
          ...workingGameplay.pendingProjectiles,
          ...spawned.pending,
        ],
        playerProjectiles: [
          ...workingGameplay.playerProjectiles,
          ...spawned.projectiles,
        ],
      },
      hpSpent: resourceHpSpent,
      legacyEvents: ["ranged-attack"],
      manaSpent: resourceManaSpent,
      playerHealAmount: 0,
      rejected: false,
      runtime: {
        ...workingRuntime,
        lastAttackKind: "ranged",
        lastAttackTimeSeconds: workingRuntime.elapsedSeconds,
        nextCastCounter: workingRuntime.nextCastCounter + 1,
        nextCueCounter: nextCueRef.value,
        nextSeq: eventBuffer.nextSeq,
        projectileRuntime: nextProjectileRuntime,
      },
      updatedWanderer: workingWanderer,
    };
  }

  // Shared working arena helper for immediate deliveries (`melee`, `area`, `beam`)
  const createArena = (
    initialLegacyEvents: GameplayEvent[],
  ): WorkingCombatArena => ({
    activeEffects: [...workingGameplay.activeEffects],
    alphaBonusPoints: 0,
    arenaRules: workingRuntime.arenaRules,
    bossDefeated: workingGameplay.runStats.bossDefeated,
    budgets,
    characterAffinity: buildArenaCharacterAffinity(workingGameplay),
    defeatedEnemyIds: { ...workingRuntime.defeatedEnemyIds },
    dyingEnemies: [...workingGameplay.dyingEnemies],
    enemies: [...workingGameplay.enemies],
    enemyRuntime: { ...workingRuntime.enemyRuntime },
    eventBuffer,
    floatingTexts: [...workingGameplay.floatingTexts],
    kills: 0,
    legacyEvents: initialLegacyEvents,
    nextCueRef,
    nextEffectIdRef,
    totalXpAwarded: 0,
    visualCues: [...workingRuntime.visualCues],
    weaponLifestealRatio: extractRecipeLifestealRatio(recipe),
    wildsTraits: workingGameplay.stats.wildsTraits,
  });

  function applyArenaXpAndEvolution(
    gameplay: GameplayState,
    arena: WorkingCombatArena,
    origin: GridPoint,
  ) {
    const xpProg = resolveStepXpProgression(
      gameplay.level,
      gameplay.xp,
      gameplay.xpToNextLevel,
      arena.totalXpAwarded,
    );
    const unlockedTier = getUnlockedEvolutionTierForLevel(xpProg.level);
    const unlockedNewEvolution =
      !gameplay.chosenCustomEvolutionId &&
      unlockedTier > gameplay.evolutionTier;
    const nextUnspent =
      gameplay.unspentStatPoints +
      arena.alphaBonusPoints +
      xpProg.gainedLevels * STAT_POINTS_PER_LEVEL;
    const chosenCustomEvolution =
      gameplay.chosenCustomEvolutionId && gameplay.customEvolutions
        ? (gameplay.customEvolutions.find(
            (entry) => entry.contentDefId === gameplay.chosenCustomEvolutionId,
          ) ?? null)
        : null;
    const nextStats =
      xpProg.gainedLevels > 0
        ? computeDerivedStats(
            xpProg.level,
            gameplay.collectedItems,
            gameplay.affinityPath,
            DEFAULT_WANDERER_CONFIG,
            gameplay.allocatedStats,
            gameplay.activeCustomPassives ?? [],
            chosenCustomEvolution,
            gameplay.evolutionTier,
            gameplay.evolutionFormId,
            gameplay.evolutionTier2FormId,
            gameplay.evolutionTier3FormId,
          )
        : gameplay.stats;
    let nextCelebration = gameplay.levelUpCelebrationSeconds;
    let nextToast = gameplay.toast;
    if (xpProg.gainedLevels > 0) {
      arena.legacyEvents.push("level-up");
      nextCelebration = Math.max(nextCelebration, 4.5);
      arena.floatingTexts.push({
        color: "#facc15",
        durationSeconds: 1.2,
        emphasis: "heavy",
        id: `ft-lvl-${arena.nextEffectIdRef.value}`,
        point: { x: origin.x, y: origin.y + 0.5 },
        remainingSeconds: 1.2,
        text: unlockedNewEvolution
          ? `LEVEL ${xpProg.level}! EVOLUTION READY!`
          : `LEVEL ${xpProg.level}! +${xpProg.gainedLevels * STAT_POINTS_PER_LEVEL} PTS`,
      });
      arena.nextEffectIdRef.value += 1;
    }
    if (unlockedNewEvolution) {
      nextCelebration = Math.max(nextCelebration, 4.5);
      nextToast = {
        accentColor: "#eab308",
        body: `Tier ${unlockedTier} Evolution unlocked! Walk up to one of the 3 Evolution Orbs and press [G] to evolve.`,
        remainingSeconds: 6,
        title: `EVOLUTION READY — Level ${xpProg.level}!`,
      };
    }
    const defeatedEncounterIds = [...(gameplay.defeatedEncounterIds ?? [])];
    if (arena.kills > 0) {
      for (const enemy of gameplay.enemies) {
        if (!enemy.isBoss || !arena.defeatedEnemyIds[enemy.id]) continue;
        const outcome = recordDefeatedBossOutcome(
          enemy,
          defeatedEncounterIds,
          gameplay.runStats.bossDefeated,
        );
        if (outcome.toast) nextToast = outcome.toast;
      }
    }
    const levelHeal = xpProg.gainedLevels * LEVEL_UP_HEAL_AMOUNT;
    return {
      defeatedEncounterIds,
      level: xpProg.level,
      levelHeal,
      levelUpCelebrationSeconds: nextCelebration,
      pendingEvolutionChoice:
        gameplay.pendingEvolutionChoice || unlockedNewEvolution,
      stats: nextStats,
      toast: nextToast,
      unspentStatPoints: nextUnspent,
      xp: xpProg.xp,
      xpToNextLevel: xpProg.xpToNextLevel,
    };
  }

  const finalizeArenaResult = (
    arena: WorkingCombatArena,
    lastAttackKind: PowerLabRuntimeState["lastAttackKind"],
    nextScheduledStrikes = workingRuntime.scheduledMeleeStrikes,
    nextChanneling = workingRuntime.channelingMelee,
    nextShockwaves = workingRuntime.meleeShockwaves ?? [],
    nextActiveBeams = workingRuntime.activeBeams ?? [],
  ) => {
    const xpOutcome = applyArenaXpAndEvolution(
      workingGameplay,
      arena,
      effectivePlayerPos,
    );
    return {
      barrierDelta: resourceBarrierDelta,
      domainEvents: eventBuffer.events,
      gameplay: {
        ...workingGameplay,
        activeEffects: arena.activeEffects,
        defeatedEncounterIds: xpOutcome.defeatedEncounterIds,
        dyingEnemies: arena.dyingEnemies,
        enemies: arena.enemies,
        floatingTexts: arena.floatingTexts,
        level: xpOutcome.level,
        levelUpCelebrationSeconds: xpOutcome.levelUpCelebrationSeconds,
        nextEffectId: arena.nextEffectIdRef.value,
        pendingEvolutionChoice: xpOutcome.pendingEvolutionChoice,
        runStats: {
          ...workingGameplay.runStats,
          bossDefeated: arena.bossDefeated,
          enemiesDefeated:
            workingGameplay.runStats.enemiesDefeated + arena.kills,
        },
        runStatus: arena.bossDefeated ? "victory" : workingGameplay.runStatus,
        stats: xpOutcome.stats,
        toast: xpOutcome.toast,
        unspentStatPoints: xpOutcome.unspentStatPoints,
        xp: xpOutcome.xp,
        xpToNextLevel: xpOutcome.xpToNextLevel,
      },
      hpSpent: resourceHpSpent,
      legacyEvents: arena.legacyEvents,
      manaSpent: resourceManaSpent,
      playerHealAmount: xpOutcome.levelHeal + (arena.leechHealAccumulated ?? 0),
      rejected: false,
      runtime: {
        ...workingRuntime,
        activeBeams: nextActiveBeams,
        channelingMelee: nextChanneling,
        defeatedEnemyIds: arena.defeatedEnemyIds,
        enemyRuntime: arena.enemyRuntime,
        lastAttackKind,
        lastAttackTimeSeconds: workingRuntime.elapsedSeconds,
        meleeShockwaves: nextShockwaves,
        nextCastCounter: workingRuntime.nextCastCounter + 1,
        nextCueCounter: arena.nextCueRef.value,
        nextSeq: eventBuffer.nextSeq,
        scheduledMeleeStrikes: nextScheduledStrikes,
        visualCues: arena.visualCues,
      },
      updatedWanderer: workingWanderer,
    };
  };

  // Combo Weapon delivery (Chaos / custom ordered series of melee & ranged weapons)
  if (recipe.tags.includes("combo-weapon")) {
    const comboCfg = parseComboWeaponConfigFromRecipe(recipe);
    const resolvedSteps = resolveComboSteps(comboCfg, rng);
    const arena = createArena([]);
    const simultaneous = comboCfg.stepDelaySeconds === 0;
    const sequenceLabel = formatComboSequenceLabel(resolvedSteps, simultaneous);
    // Check every simultaneous melee swing against pre-knockback positions.
    const simultaneousTargets = simultaneous ? [...arena.enemies] : undefined;
    arena.floatingTexts.push({
      color: comboCfg.mode === "chaos" ? "#ec4899" : "#f59e0b",
      durationSeconds: 1.25,
      emphasis: "heavy",
      id: `ft-combo-${arena.nextEffectIdRef.value}`,
      point: { x: effectivePlayerPos.x, y: effectivePlayerPos.y + 0.85 },
      remainingSeconds: 1.25,
      text: sequenceLabel,
    });
    arena.nextEffectIdRef.value += 1;

    let nextProjRuntime = { ...workingRuntime.projectileRuntime };
    let nextScheduled = [...workingRuntime.scheduledMeleeStrikes];
    const spawnedProjectiles: PlayerProjectile[] = [];
    const spawnedPending: PendingProjectileSpawn[] = [];
    const queuedSteps: PendingComboStepRuntime[] = [
      ...(workingRuntime.pendingComboSteps ?? []),
    ];

    for (const step of resolvedSteps) {
      const attack: PendingComboStepRuntime = {
        ...step,
        actorId,
        aimDir: { ...normalizedAim },
        baseDamage: effectiveCastDamage,
        castId,
        chargeRatio,
        delayRemainingSeconds: step.delaySeconds,
        id: `${castId}-step-${step.stepIndex}`,
        orderedStatuses: [...compiled.orderedImpactStatuses],
        stepTotal: resolvedSteps.length,
      };
      if (step.delaySeconds > 0) {
        queuedSteps.push(attack);
        continue;
      }
      const showTrail =
        !simultaneous ||
        !resolvedSteps.some(
          (other) => other.weaponKind === step.movementWeapon,
        );
      const stepRes = executeSingleComboWeaponStep(
        arena,
        attack,
        effectivePlayerPos,
        nextProjRuntime,
        nextScheduled,
        worldAdapter,
        rng,
        simultaneousTargets,
        showTrail,
      );
      effectivePlayerPos = stepRes.movedTo;
      if (workingWanderer) {
        workingWanderer = {
          ...workingWanderer,
          position: { ...effectivePlayerPos },
        };
      }
      nextProjRuntime = stepRes.nextProjectileRuntime;
      nextScheduled = stepRes.nextScheduledMeleeStrikes;
      spawnedProjectiles.push(...stepRes.spawnedProjectiles);
      spawnedPending.push(...stepRes.spawnedPending);
      if (stepRes.barrierDelta > 0) {
        resourceBarrierDelta += stepRes.barrierDelta;
        workingGameplay = {
          ...workingGameplay,
          playerBarrier: {
            amount: Math.min(
              workingGameplay.stats.maxHealth,
              workingGameplay.playerBarrier.amount + stepRes.barrierDelta,
            ),
            remainingSeconds: Math.max(
              workingGameplay.playerBarrier.remainingSeconds,
              2.2,
            ),
            thornsDamage: workingGameplay.playerBarrier.thornsDamage,
          },
        };
      }
    }

    workingGameplay = {
      ...workingGameplay,
      pendingProjectiles: [
        ...workingGameplay.pendingProjectiles,
        ...spawnedPending,
      ],
      playerProjectiles: [
        ...workingGameplay.playerProjectiles,
        ...spawnedProjectiles,
      ],
    };
    workingRuntime = {
      ...workingRuntime,
      pendingComboSteps: queuedSteps,
      projectileRuntime: nextProjRuntime,
    };

    return finalizeArenaResult(
      arena,
      resolvedSteps[0]?.domain ?? "melee",
      nextScheduled,
    );
  }

  // Melee delivery (e.g. Demo 2: Launch -> Ground Bounce -> Aftershock, plus all 14 B2 behaviors)
  if (recipe.delivery === "melee") {
    const extraModifiers: MeleeModifier[] = [];
    for (const node of recipe.nodes) {
      if (node.featureId.startsWith("melee-weapon:")) {
        const weaponKind = node.featureId.slice(
          "melee-weapon:".length,
        ) as MeleeWeaponKind;
        extraModifiers.push({ kind: "weapon", weaponKind });
      } else if (node.featureId.startsWith("melee-preset:")) {
        const key = node.featureId.slice(
          "melee-preset:".length,
        ) as MeleePresetKey;
        const mod = MELEE_MODIFIER_PRESETS[key];
        if (mod) extraModifiers.push(mod);
      }
    }
    const baseSpec = getEffectiveMeleeSpec(workingGameplay, extraModifiers);
    const rawChargedSpec = applyChargeToMeleeSpec(
      composeMeleeSpec(baseSpec, []),
      chargeRatio,
    );
    // Keep charged melee weapons strictly directional (same weapon, bigger & stronger along aim)
    // unless a gem/modifier explicitly enabled fullCircle.
    const effectiveSpec = !baseSpec.fullCircle
      ? {
          ...rawChargedSpec,
          fullCircle: false,
          widthMultiplier:
            rawChargedSpec.widthMultiplier * (1 + chargeRatio * 0.55),
        }
      : rawChargedSpec;
    const chargeDamageScale =
      chargeRatio > 0 && baseSpec.damageMultiplier > 0
        ? effectiveSpec.damageMultiplier / baseSpec.damageMultiplier
        : 1;
    const chargedCritBonus = Math.max(
      0,
      effectiveSpec.critChance - baseSpec.critChance,
    );
    const isChargedHeavy = chargeRatio >= 0.45;
    const isPunchCombo =
      effectiveSpec.weaponKind === "punch" &&
      !effectiveSpec.fullCircle &&
      !isChargedHeavy;
    const activeComboStep: 1 | 2 | 3 =
      isPunchCombo && workingGameplay.comboResetSeconds > 0
        ? workingGameplay.comboStep
        : 1;
    let comboDmgMult = 1;
    let comboLungeMult = 1;
    let comboReachBonus = 0;
    let comboSweepDirection: -1 | 1 = 1;
    let comboVariant: "combo-1" | "combo-2" | "finisher" | undefined;
    if (isPunchCombo) {
      if (activeComboStep === 2) {
        comboVariant = "combo-2";
        comboSweepDirection = -1;
        comboDmgMult = 1.15;
        comboLungeMult = 1.15;
      } else if (activeComboStep === 3) {
        comboVariant = "finisher";
        comboSweepDirection = 1;
        comboDmgMult = 1.5;
        comboLungeMult = 1.35;
        comboReachBonus = 0.25;
      } else {
        comboVariant = "combo-1";
        comboSweepDirection = 1;
      }
      const nextComboStep: 1 | 2 | 3 =
        activeComboStep === 1 ? 2 : activeComboStep === 2 ? 3 : 1;
      workingGameplay = {
        ...workingGameplay,
        comboResetSeconds: COMBO_WINDOW_SECONDS,
        comboStep: nextComboStep,
      };
    }
    const meleeCastDamage = Math.round(
      effectiveCastDamage * chargeDamageScale * comboDmgMult,
    );
    const weaponDef = MELEE_WEAPON_CATALOG[effectiveSpec.weaponKind];
    const baseReach =
      (compiled.effectiveRange > 0
        ? compiled.effectiveRange
        : BASIC_ATTACK_RANGE * baseSpec.rangeMultiplier) + comboReachBonus;
    const reach = baseReach * (1 + chargeRatio * 0.45);
    const aimAngle = Math.atan2(normalizedAim.y, normalizedAim.x);

    // Hades-style forward footwork lunge (stops cleanly before enemy body collision)
    if (
      compiled.movementMechanics.length === 0 &&
      weaponDef.lungeDistance > 0
    ) {
      const lunge = computeWeaponLungeEndpoint(
        effectivePlayerPos,
        normalizedAim,
        weaponDef.lungeDistance * comboLungeMult,
        workingGameplay.enemies.map((e) => ({
          position: e.position,
          radius: ENEMY_ARCHETYPES[e.kind].radius * (e.isAlpha ? 1.28 : 1),
        })),
        worldAdapter.resolveCollision,
      );
      if (lunge.distanceStepped > 0.001) {
        effectivePlayerPos = lunge.position;
        if (workingWanderer) {
          workingWanderer = {
            ...workingWanderer,
            position: { ...effectivePlayerPos },
          };
        }
      }
    }

    const strikeOffsets = computeMeleeStrikeOffsets(
      effectiveSpec.multiStrike,
      aimAngle,
    );
    const immediateOffsets = strikeOffsets.filter((o) => o.delaySeconds <= 0);
    const delayedOffsets = strikeOffsets.filter((o) => o.delaySeconds > 0);
    const arena = createArena(
      comboVariant === "finisher" ? ["attack", "combo-finisher"] : ["attack"],
    );

    if (effectiveSpec.fullCircle) {
      arena.activeEffects.push({
        affinity: workingGameplay.affinityPath,
        angle: aimAngle,
        color: recipe.presentation.accentColor,
        durationSeconds: 0.28,
        id: `slash-${arena.nextEffectIdRef.value}`,
        kind: "nova",
        origin: { ...effectivePlayerPos },
        radius: reach,
        remainingSeconds: 0.28,
        weaponKind: effectiveSpec.weaponKind,
      });
      arena.nextEffectIdRef.value += 1;
    } else {
      for (const offset of immediateOffsets) {
        const isFinisherStrike = isChargedHeavy || comboVariant === "finisher";
        arena.activeEffects.push({
          affinity: workingGameplay.affinityPath,
          angle: offset.angle,
          color: recipe.presentation.accentColor,
          durationSeconds: isFinisherStrike ? 0.3 : 0.24,
          id: `slash-${arena.nextEffectIdRef.value}`,
          kind: "slash",
          origin: { ...effectivePlayerPos },
          radius: reach,
          remainingSeconds: isFinisherStrike ? 0.3 : 0.24,
          sweepDirection: isPunchCombo
            ? comboSweepDirection
            : offset.sweepDirection,
          variant: isChargedHeavy ? "finisher" : comboVariant,
          weaponKind: effectiveSpec.weaponKind,
        });
        arena.nextEffectIdRef.value += 1;
      }
    }

    if (hasExtendedMeleeBehaviors(compiled.meleeBehaviors)) {
      const extRes = executeExtendedMeleeViaLane(arena, workingRuntime, {
        actorId,
        aimDir: normalizedAim,
        baseDamage: effectiveCastDamage,
        baseReach: reach,
        behaviors: compiled.meleeBehaviors,
        castId,
        chargeRatio,
        impactStatuses: compiled.orderedImpactStatuses,
        playerPos: effectivePlayerPos,
        rng,
        spec: effectiveSpec,
        world: worldAdapter,
      });
      return finalizeArenaResult(
        arena,
        "melee",
        extRes.scheduledMeleeStrikes,
        extRes.channelingMelee,
        extRes.meleeShockwaves,
      );
    }

    const nextScheduledStrikes = [...workingRuntime.scheduledMeleeStrikes];
    const aftershockCfg = compiled.meleeBehaviors.find(
      (b) => b.kind === "aftershock",
    );

    // Queue staggered flurry follow-up strikes (e.g. Nunchucks / Flurry x3)
    for (const [idx, delayed] of delayedOffsets.entries()) {
      nextScheduledStrikes.push({
        actorId,
        angle: delayed.angle,
        baseDamage: effectiveCastDamage,
        castId,
        color: recipe.presentation.accentColor,
        critChance: compiled.critChance,
        critMultiplier: compiled.critMultiplier,
        damageRatio: 1,
        delayRemainingSeconds: delayed.delaySeconds,
        depth: 1,
        id: `flurry-${castId}-${idx}`,
        kind: "echo-strike",
        knockbackMultiplier: effectiveSpec.knockbackMultiplier,
        position: { ...effectivePlayerPos },
        radius: reach,
        statuses: [...compiled.orderedImpactStatuses],
        statusSpecs: impactStatusSpecs,
        sweepDirection: delayed.sweepDirection,
        weaponKind: effectiveSpec.weaponKind,
        widthMultiplier: effectiveSpec.widthMultiplier,
      });
    }

    const matchedEntries: Array<{
      enemy: EnemyInstance;
      strikeHits: number;
    }> = [];
    for (const enemy of arena.enemies) {
      const arch = ENEMY_ARCHETYPES[enemy.kind];
      if (
        !hasLineOfSight(effectivePlayerPos, enemy.position, worldAdapter.walls)
      ) {
        continue;
      }
      const enemyRadius = arch.radius * (enemy.isAlpha ? 1.28 : 1);
      let strikeHits = 0;

      if (effectiveSpec.fullCircle) {
        const dist = Math.hypot(
          enemy.position.x - effectivePlayerPos.x,
          enemy.position.y - effectivePlayerPos.y,
        );
        if (dist <= reach + enemyRadius) {
          strikeHits = 1;
        }
      } else {
        for (const offset of immediateOffsets) {
          if (
            isTargetInWeaponHitVolume(
              effectivePlayerPos,
              enemy.position,
              enemyRadius,
              offset.angle,
              reach,
              effectiveSpec.widthMultiplier,
              effectiveSpec.weaponKind,
              false,
            )
          ) {
            strikeHits += 1;
            if (effectiveSpec.multiStrike.pattern !== "cross") {
              break;
            }
          }
        }
        strikeHits = Math.min(2, strikeHits);
      }

      if (strikeHits > 0) {
        matchedEntries.push({ enemy, strikeHits });
      }
    }

    const hasLaunch = compiled.meleeBehaviors.some((b) => b.kind === "launch");
    for (const entry of matchedEntries) {
      const target = entry.enemy;
      const impactPos = { ...target.position };
      const dx = target.position.x - effectivePlayerPos.x;
      const dy = target.position.y - effectivePlayerPos.y;
      const dist = Math.hypot(dx, dy) || 1;
      const knockDir = { x: dx / dist, y: dy / dist };

      for (let hitIdx = 0; hitIdx < entry.strikeHits; hitIdx += 1) {
        const currentTarget = arena.enemies.find((e) => e.id === target.id);
        if (!currentTarget || currentTarget.health <= 0) break;

        const targetRt = arena.enemyRuntime[currentTarget.id];
        const hasBleed =
          currentTarget.bleedRemainingSeconds > 0 ||
          Boolean(targetRt?.extendedStatuses.some((s) => s.id === "bleed"));
        const sigEval = evaluateWeaponSignatureHit({
          attackerPos: effectivePlayerPos,
          hitTargetCount: matchedEntries.length,
          reach,
          targetFacing: targetRt?.facing ?? currentTarget.facing,
          targetHasBleed: hasBleed,
          targetHealth: currentTarget.health,
          targetMaxHealth: currentTarget.maxHealth,
          targetPos: currentTarget.position,
          weaponKind: effectiveSpec.weaponKind,
        });

        const strikeStatuses = [...compiled.orderedImpactStatuses];
        const strikeStatusSpecs = [...impactStatusSpecs];
        if (sigEval.applyBleedOnHit && !strikeStatuses.includes("bleed")) {
          strikeStatuses.push("bleed");
          strikeStatusSpecs.push({
            durationSeconds: 2.5,
            id: "bleed",
            magnitude: 5,
          });
        }
        if (sigEval.bonusStunSeconds > 0 && !strikeStatuses.includes("stun")) {
          strikeStatuses.push("stun");
          strikeStatusSpecs.push({
            durationSeconds: sigEval.bonusStunSeconds,
            id: "stun",
            magnitude: 1,
          });
        }

        if (sigEval.bonusBarrierAmount > 0 && hitIdx === 0) {
          const scaledBarrier = computeDefenseScaledBarrier(
            sigEval.bonusBarrierAmount,
            workingGameplay.stats,
            0.6,
          );
          workingGameplay = {
            ...workingGameplay,
            playerBarrier: {
              amount: Math.min(
                workingGameplay.stats.maxHealth,
                workingGameplay.playerBarrier.amount + scaledBarrier,
              ),
              remainingSeconds: Math.max(
                workingGameplay.playerBarrier.remainingSeconds,
                2.2,
              ),
              thornsDamage: workingGameplay.playerBarrier.thornsDamage,
            },
          };
          resourceBarrierDelta += scaledBarrier;
        }

        const rawKnockback = hasLaunch
          ? 0.2
          : 0.85 * effectiveSpec.knockbackMultiplier;
        const perStrikeKnockback =
          hitIdx === entry.strikeHits - 1
            ? clampSignedKnockbackDistance(
                effectivePlayerPos,
                currentTarget.position,
                rawKnockback,
                0.85,
              )
            : 0;
        const hitTags = [
          "melee",
          `weapon:${effectiveSpec.weaponKind}`,
          ...recipe.tags,
        ];
        if (sigEval.signatureTag) hitTags.push(sigEval.signatureTag);

        resolveAuthoritativeEnemyHit(arena, {
          actorId,
          castId,
          critChance: Math.min(
            1,
            compiled.critChance + sigEval.bonusCritChance + chargedCritBonus,
          ),
          critMultiplier: compiled.critMultiplier,
          depth: 0,
          impactStatuses: strikeStatuses,
          impactStatusSpecs: strikeStatusSpecs,
          knockbackDir: knockDir,
          knockbackDist: perStrikeKnockback,
          meleeBehaviors: hitIdx === 0 ? compiled.meleeBehaviors : [],
          origin: { ...effectivePlayerPos },
          originEntityKind: "player",
          rawDamage: Math.max(
            1,
            Math.round(meleeCastDamage * sigEval.damageMultiplier),
          ),
          resolveCollision: worldAdapter.resolveCollision,
          rng,
          tags: hitTags,
          targetEnemyId: target.id,
          team: "player",
        });
      }

      if (aftershockCfg) {
        nextScheduledStrikes.push({
          actorId,
          baseDamage: effectiveCastDamage,
          castId,
          damageRatio: aftershockCfg.damageRatio,
          delayRemainingSeconds: aftershockCfg.delaySeconds,
          depth: 1,
          id: `sched-${castId}-${target.id}`,
          kind: "aftershock",
          position: impactPos,
          radius: aftershockCfg.radius,
          statuses: [...compiled.orderedImpactStatuses],
          statusSpecs: impactStatusSpecs,
        });
      }
    }

    return finalizeArenaResult(arena, "melee", nextScheduledStrikes);
  }

  // Area delivery
  if (recipe.delivery === "area") {
    const arena = createArena(["nova"]);
    executeAreaDelivery(
      arena,
      { ...compiled, modifiedDamage: effectiveCastDamage },
      recipe,
      actorId,
      effectivePlayerPos,
      worldAdapter.resolveCollision,
      rng,
      castId,
    );
    return finalizeArenaResult(arena, workingRuntime.lastAttackKind);
  }

  // Beam delivery (Echoes of Mystralia Exae Aura foundations)
  if (recipe.delivery === "beam") {
    const arena = createArena(["ranged-attack"]);
    const nextActiveBeams = executeBeamDelivery(
      arena,
      workingRuntime,
      { ...compiled, modifiedDamage: effectiveCastDamage },
      recipe,
      actorId,
      effectivePlayerPos,
      normalizedAim,
      worldAdapter,
      rng,
      castId,
      chargeRatio,
    );
    if (workingWanderer) {
      const beamWidth = Math.max(
        0.5,
        compiled.radius || recipe.geometry.radius || 0.7,
      );
      const beamRecoil = (0.14 + beamWidth * 0.12) * (1 + chargeRatio * 0.45);
      workingWanderer = applyRangedRecoil(
        workingWanderer,
        normalizedAim,
        beamRecoil,
        0.1,
      );
    }
    return finalizeArenaResult(
      arena,
      "ranged",
      workingRuntime.scheduledMeleeStrikes,
      workingRuntime.channelingMelee,
      workingRuntime.meleeShockwaves ?? [],
      nextActiveBeams,
    );
  }

  // Defense delivery
  if (recipe.delivery === "defense") {
    const defRes = executeDefenseDelivery(workingGameplay, compiled, {
      aimDir: normalizedAim,
      playerPos: effectivePlayerPos,
      resolveCollision: worldAdapter.resolveCollision,
    });
    const nextCues = [...workingRuntime.visualCues];
    for (const cue of defRes.visualCues) {
      pushVisualCue(nextCues, nextCueRef, budgets.maxVisualCues, cue);
    }
    return {
      barrierDelta:
        defRes.gameplay.playerBarrier.amount -
        gameplay.playerBarrier.amount +
        resourceBarrierDelta,
      domainEvents: eventBuffer.events,
      gameplay: defRes.gameplay,
      hpSpent: resourceHpSpent,
      legacyEvents: [],
      manaSpent: resourceManaSpent,
      playerHealAmount: defRes.playerHealAmount,
      rejected: false,
      runtime: {
        ...workingRuntime,
        nextCastCounter: workingRuntime.nextCastCounter + 1,
        nextCueCounter: nextCueRef.value,
        nextSeq: eventBuffer.nextSeq,
        visualCues: nextCues,
      },
      updatedWanderer: workingWanderer,
    };
  }

  // Aura delivery
  if (recipe.delivery === "aura") {
    const nextGameplay = executeAuraDelivery(workingGameplay, recipe, compiled);
    return {
      barrierDelta: resourceBarrierDelta,
      domainEvents: eventBuffer.events,
      gameplay: nextGameplay,
      hpSpent: resourceHpSpent,
      legacyEvents: [],
      manaSpent: resourceManaSpent,
      playerHealAmount: 0,
      rejected: false,
      runtime: {
        ...workingRuntime,
        nextCastCounter: workingRuntime.nextCastCounter + 1,
        nextCueCounter: nextCueRef.value,
        nextSeq: eventBuffer.nextSeq,
      },
      updatedWanderer: workingWanderer,
    };
  }

  // Companion delivery (summon + tactical Pack Skills)
  if (recipe.delivery === "companion") {
    const packModeTag = recipe.tags.find((t) => t.startsWith("pack-mode:"));
    const packMode = packModeTag?.slice("pack-mode:".length);
    let nextGameplay = workingGameplay;
    let packHeal = 0;

    if (packMode === "command") {
      nextGameplay = commandCompanions(
        workingGameplay,
        effectivePlayerPos,
        aimDir,
      );
    } else if (packMode === "rally") {
      nextGameplay = rallyCompanions(workingGameplay, effectivePlayerPos);
    } else if (packMode === "buff") {
      nextGameplay = infuseCompanions(workingGameplay, {
        durationSeconds: 4,
        kind: "frenzy",
        magnitude: 0.45,
      });
    } else if (packMode === "sacrifice") {
      const sac = sacrificeWeakestCompanion(
        workingGameplay,
        effectivePlayerPos,
        { resolveCollision },
      );
      nextGameplay = sac.gameplay;
      packHeal = sac.playerHealAmount;
    } else if (packMode === "fuse") {
      nextGameplay = fuseActiveCompanions(workingGameplay, effectivePlayerPos);
    } else if (packMode === "possess") {
      nextGameplay = possessTargetEnemy(
        workingGameplay,
        effectivePlayerPos,
        aimDir,
      );
    } else {
      nextGameplay = executeCompanionDelivery(
        workingGameplay,
        recipe,
        compiled,
        effectivePlayerPos,
      );
    }

    return {
      barrierDelta: resourceBarrierDelta,
      domainEvents: eventBuffer.events,
      gameplay: nextGameplay,
      hpSpent: resourceHpSpent,
      legacyEvents: [],
      manaSpent: resourceManaSpent,
      playerHealAmount: packHeal,
      rejected: false,
      runtime: {
        ...workingRuntime,
        nextCastCounter: workingRuntime.nextCastCounter + 1,
        nextCueCounter: nextCueRef.value,
        nextSeq: eventBuffer.nextSeq,
      },
      updatedWanderer: workingWanderer,
    };
  }

  // Movement delivery (already executed above via executeMovementNodes)
  return {
    barrierDelta: resourceBarrierDelta,
    domainEvents: eventBuffer.events,
    gameplay: workingGameplay,
    hpSpent: resourceHpSpent,
    legacyEvents: [],
    manaSpent: resourceManaSpent,
    playerHealAmount: 0,
    rejected: false,
    runtime: {
      ...workingRuntime,
      nextCastCounter: workingRuntime.nextCastCounter + 1,
      nextCueCounter: nextCueRef.value,
      nextSeq: eventBuffer.nextSeq,
    },
    updatedWanderer: workingWanderer,
  };
}

/**
 * Resolves hits from `stepPlayerProjectiles` for projectiles tracked in
 * `PowerLabRuntimeState.projectileRuntime` (applying ordered statuses & reactions),
 * and advances airborne arcs, Ground Bounce landings, Aftershocks, extended DoTs,
 * and visual cues for one simulation tick.
 *
 * @param gameplay - Current gameplay state (after `stepPlayerProjectiles`)
 * @param runtime - Current Power Lab runtime
 * @param powerLabHits - Subset of `ProjectileHit`s belonging to `runtime.projectileRuntime`
 * @param dtSeconds - Elapsed simulation seconds
 * @param resolveCollision - World collision resolver
 * @param rng - Deterministic PRNG
 * @returns Updated enemies, effects, runtime, XP/kill totals, and domain events
 */
export function stepPowerLabTick(
  gameplay: {
    stats?: GameplayState["stats"];
    activeEffects: GameplayState["activeEffects"];
    dyingEnemies: GameplayState["dyingEnemies"];
    enemies: EnemyInstance[];
    floatingTexts: GameplayState["floatingTexts"];
    nextEffectId: number;
    playerProjectiles: GameplayState["playerProjectiles"];
    runStats: GameplayState["runStats"];
  },
  runtime: PowerLabRuntimeState,
  powerLabHits: readonly ProjectileHit[],
  dtSeconds: number,
  resolveCollision: (point: GridPoint) => GridPoint,
  rng: SeededRng,
  context?: StepPowerLabTickContext,
): {
  activeEffects: GameplayState["activeEffects"];
  alphaBonusPoints: number;
  bossDefeated: boolean;
  completedCooldowns?: Array<{ abilityId: string; cooldownSeconds: number }>;
  domainEvents: WanderersDomainEvent[];
  dyingEnemies: GameplayState["dyingEnemies"];
  enemies: EnemyInstance[];
  floatingTexts: GameplayState["floatingTexts"];
  interceptedEnemyProjectileIds?: string[];
  channelManaSpent: number;
  kills: number;
  legacyEvents: GameplayEvent[];
  nextEffectId: number;
  playerHealAmount?: number;
  playerManaRefund?: number;
  playerPositionOverride?: GridPoint;
  playerPositionOverrideIgnoresInterior?: boolean;
  playerShieldAmount?: number;
  runtime: PowerLabRuntimeState;
  spawnedPendingProjectiles?: PendingProjectileSpawn[];
  spawnedProjectiles?: PlayerProjectile[];
  totalXpAwarded: number;
} {
  const dt = Math.max(0, dtSeconds);
  const nextTick = runtime.tick + 1;
  const eventBuffer: DomainEventBuffer = createDomainEventBuffer(
    nextTick,
    runtime.nextSeq,
  );
  const budgets =
    context?.sharedBudgets ??
    runtime.activeTickBudgets ??
    createTickActivationBudgets();
  const nextCueRef = { value: runtime.nextCueCounter };
  const nextEffectIdRef = { value: gameplay.nextEffectId };
  const playerPos = context?.playerPos ?? { x: 0, y: 0 };
  const worldAdapter: WorldCollisionAdapter = context?.world ?? {
    bounds: DEFAULT_GRID_BOUNDS,
    getSurface: () => "grass",
    isWalkable: (p) =>
      p.x >= DEFAULT_GRID_BOUNDS.minX &&
      p.x <= DEFAULT_GRID_BOUNDS.maxX &&
      p.y >= DEFAULT_GRID_BOUNDS.minY &&
      p.y <= DEFAULT_GRID_BOUNDS.maxY,
    resolveCollision,
  };

  // Decay existing visual cues
  const survivingCues = runtime.visualCues
    .map((cue) => ({ ...cue, remainingSeconds: cue.remainingSeconds - dt }))
    .filter((cue) => cue.remainingSeconds > 0);

  const arena: WorkingCombatArena = {
    activeEffects: [...gameplay.activeEffects],
    alphaBonusPoints: 0,
    arenaRules: runtime.arenaRules,
    bossDefeated: gameplay.runStats.bossDefeated,
    budgets,
    characterAffinity: buildArenaCharacterAffinity(gameplay),
    defeatedEnemyIds: { ...runtime.defeatedEnemyIds },
    dyingEnemies: [...gameplay.dyingEnemies],
    enemies: [...gameplay.enemies],
    enemyRuntime: { ...runtime.enemyRuntime },
    eventBuffer,
    floatingTexts: [...gameplay.floatingTexts],
    kills: 0,
    legacyEvents: [],
    nextCueRef,
    nextEffectIdRef,
    totalXpAwarded: 0,
    visualCues: survivingCues,
    wildsTraits: gameplay.stats?.wildsTraits,
  };

  for (const ev of context?.fieldEvents ?? [])
    emitDomainEvent(eventBuffer, {
      actorId: "player",
      castId: "field-cross",
      depth: 1,
      kind: ev.kind,
      origin: playerPos,
      originEntityKind: "field",
      tags: ev.tags,
      targetId: ev.targetId,
      team: "player",
    });
  // 1. Resolve Power Lab projectile impacts in deterministic hit order
  for (const hit of powerLabHits) {
    const projRt = runtime.projectileRuntime[hit.projectileId];
    if (!projRt) continue;
    const target = arena.enemies.find((e) => e.id === hit.enemyId);
    const impactOrigin = target ? { ...target.position } : { x: 0, y: 0 };

    const impactEv = emitDomainEvent(eventBuffer, {
      actorId: projRt.ownerActorId,
      castId: projRt.castId,
      depth: projRt.depth,
      kind: "projectile-impact",
      origin: impactOrigin,
      originEntityKind: "projectile",
      tags: ["projectile", ...projRt.orderedStatuses],
      targetId: hit.enemyId,
      team: "player",
    });

    resolveAuthoritativeEnemyHit(arena, {
      actorId: projRt.ownerActorId,
      castId: projRt.castId,
      critChance: projRt.critChance ?? 0,
      critMultiplier: projRt.critMultiplier ?? 1,
      depth: projRt.depth,
      impactStatuses: projRt.orderedStatuses,
      impactStatusSpecs: projRt.orderedStatusSpecs,
      knockbackDir: hit.knockbackDir,
      knockbackDist: hit.knockbackDist,
      origin: impactOrigin,
      originEntityKind: "projectile",
      parentEventId: impactEv.eventId,
      rawDamage: hit.damage,
      resolveCollision,
      rng,
      tags: ["projectile"],
      targetEnemyId: hit.enemyId,
      team: "player",
    });
  }

  // 1b. Consume extended Wave B1 rangedStep outputs (`explosions`, `trails`, `satellites`, `linger`, `payloads`)
  const rangedExt = consumeRangedStepEvents(
    arena,
    runtime,
    context?.rangedStep,
    resolveCollision,
    rng,
  );

  // 2. Step airborne enemies & trigger Ground Bounce ONCE per launch on landing (budget-gated!)
  const enemySnapshotIds = arena.enemies.map((e) => e.id);
  for (const enemyId of enemySnapshotIds) {
    const enemy = arena.enemies.find((e) => e.id === enemyId);
    const enemyRt = arena.enemyRuntime[enemyId];
    if (!enemy || !enemyRt?.airborne) continue;

    const airStep = stepAirborneState(enemyRt.airborne, dt);
    if (!airStep.landed) {
      arena.enemyRuntime[enemyId] = {
        ...enemyRt,
        airborne: airStep.state,
      };
      // Freeze telegraph while airborne
      const idx = arena.enemies.findIndex((e) => e.id === enemyId);
      if (idx !== -1 && arena.enemies[idx]) {
        arena.enemies[idx] = {
          ...arena.enemies[idx],
          stunRemainingSeconds: Math.max(
            arena.enemies[idx].stunRemainingSeconds,
            dt + 0.02,
          ),
          telegraphRemainingSeconds: 0,
          telegraphTarget: null,
        };
      }
      continue;
    }

    // Landed transition — clear airborne & pending bounce BEFORE resolving AoE so it fires at most once!
    const bounceMult = enemyRt.pendingBounceDamageMultiplier;
    const bounceRadius = enemyRt.pendingBounceRadius ?? 1.9;
    const bounceBase = enemyRt.pendingBounceBaseDamage;
    const castId = enemyRt.airborneCastId ?? "cast-airborne";
    const actorId = enemyRt.airborneSourceActorId ?? "player";
    const landingPos = { ...enemy.position };

    arena.enemyRuntime[enemyId] = {
      ...enemyRt,
      airborne: null,
      airborneCastId: null,
      airborneSourceActorId: null,
      pendingBounceBaseDamage: 0,
      pendingBounceDamageMultiplier: null,
      pendingBounceRadius: null,
    };

    const landEvent = emitDomainEvent(eventBuffer, {
      actorId,
      castId,
      depth: 1,
      kind: "airborne-landed",
      origin: landingPos,
      originEntityKind: "world",
      tags: ["airborne", "landing"],
      targetId: enemyId,
      team: "player",
    });

    if (bounceMult !== null && bounceBase > 0) {
      if (budgets.payloadRemaining <= 0 || 1 > budgets.maxDepth) {
        emitDomainEvent(eventBuffer, {
          actorId,
          castId,
          depth: 1,
          kind: "budget-exhausted",
          origin: landingPos,
          originEntityKind: "world",
          parentEventId: landEvent.eventId,
          rejectedReason:
            1 > budgets.maxDepth
              ? "max-depth-exceeded"
              : "payload-budget-exhausted",
          tags: ["melee-behavior:ground-bounce"],
          targetId: enemyId,
          team: "player",
        });
        continue;
      }
      budgets.payloadRemaining -= 1;

      const bounceDmg = Math.max(1, Math.round(bounceBase * bounceMult));
      pushVisualCue(arena.visualCues, nextCueRef, budgets.maxVisualCues, {
        color: "#f97316",
        durationSeconds: 0.4,
        kind: "ground-bounce-ring",
        label: "Ground Bounce",
        layer: "hit",
        origin: landingPos,
        radius: bounceRadius,
        remainingSeconds: 0.4,
      });
      arena.activeEffects.push({
        affinity: null,
        angle: 0,
        color: "#f97316",
        durationSeconds: 0.3,
        id: `bounce-${nextEffectIdRef.value}`,
        kind: "nova",
        origin: landingPos,
        radius: bounceRadius,
        remainingSeconds: 0.3,
      });
      nextEffectIdRef.value += 1;

      const targetsInBounce = arena.enemies
        .filter((peer) => {
          const arch = ENEMY_ARCHETYPES[peer.kind];
          const r = arch.radius * (peer.isAlpha ? 1.28 : 1);
          return (
            Math.hypot(
              peer.position.x - landingPos.x,
              peer.position.y - landingPos.y,
            ) <=
            bounceRadius + r
          );
        })
        .map((peer) => peer.id);

      for (const peerId of targetsInBounce) {
        resolveAuthoritativeEnemyHit(arena, {
          actorId,
          castId,
          critChance: 0,
          critMultiplier: 1,
          depth: 1,
          impactStatuses: [],
          knockbackDir: { x: 1, y: 0 },
          knockbackDist: 0.25,
          origin: landingPos,
          originEntityKind: "world",
          parentEventId: landEvent.eventId,
          rawDamage: bounceDmg,
          resolveCollision,
          rng,
          tags: ["melee-behavior:ground-bounce", "landing-burst"],
          targetEnemyId: peerId,
          team: "player",
        });
      }
    }
  }

  // 3. Step scheduled delayed melee strikes (Aftershock / Echo Strike, budget-gated!)
  const schedStep = stepScheduledMeleeStrikes(
    runtime.scheduledMeleeStrikes,
    dt,
  );
  const readyById = new Set(schedStep.ready.map((s) => s.id));
  const readyFull = runtime.scheduledMeleeStrikes.filter((s) =>
    readyById.has(s.id),
  );
  const remainingFull = runtime.scheduledMeleeStrikes
    .filter((s) => !readyById.has(s.id))
    .map((s) => ({
      ...s,
      delayRemainingSeconds: Math.max(0, s.delayRemainingSeconds - dt),
    }));

  for (const strike of readyFull) {
    if (budgets.payloadRemaining <= 0 || strike.depth > budgets.maxDepth) {
      emitDomainEvent(eventBuffer, {
        actorId: strike.actorId,
        castId: strike.castId,
        depth: strike.depth,
        kind: "budget-exhausted",
        origin: { ...strike.position },
        originEntityKind: "world",
        rejectedReason:
          strike.depth > budgets.maxDepth
            ? "max-depth-exceeded"
            : "payload-budget-exhausted",
        tags: [`melee-behavior:${strike.kind}`],
        team: "player",
      });
      continue;
    }
    budgets.payloadRemaining -= 1;

    const strikeDmg = Math.max(
      1,
      Math.round(strike.baseDamage * strike.damageRatio),
    );
    const strikeEvent = emitDomainEvent(eventBuffer, {
      actorId: strike.actorId,
      castId: strike.castId,
      damage: strikeDmg,
      depth: strike.depth,
      kind: "scheduled-strike-fired",
      origin: { ...strike.position },
      originEntityKind: "world",
      tags: [`melee-behavior:${strike.kind}`],
      team: "player",
    });

    const isFlurryWeaponStrike = Boolean(strike.weaponKind);
    if (isFlurryWeaponStrike && strike.weaponKind) {
      arena.activeEffects.push({
        affinity: null,
        angle: strike.angle ?? 0,
        color: strike.color ?? MELEE_WEAPON_CATALOG[strike.weaponKind].color,
        durationSeconds: 0.2,
        id: `flurryfx-${nextEffectIdRef.value}`,
        kind: "slash",
        origin: { ...strike.position },
        radius: strike.radius,
        remainingSeconds: 0.2,
        sweepDirection: strike.sweepDirection ?? 1,
        weaponKind: strike.weaponKind,
      });
      nextEffectIdRef.value += 1;
    } else {
      pushVisualCue(arena.visualCues, nextCueRef, budgets.maxVisualCues, {
        color: "#a855f7",
        durationSeconds: 0.38,
        kind: "aftershock-ring",
        label: strike.kind === "aftershock" ? "Aftershock" : "Echo Strike",
        layer: "hit",
        origin: { ...strike.position },
        radius: strike.radius,
        remainingSeconds: 0.38,
      });
      arena.activeEffects.push({
        affinity: null,
        angle: 0,
        color: "#a855f7",
        durationSeconds: 0.28,
        id: `schedfx-${nextEffectIdRef.value}`,
        kind: "nova",
        origin: { ...strike.position },
        radius: strike.radius,
        remainingSeconds: 0.28,
      });
      nextEffectIdRef.value += 1;
    }

    const hitTargets = arena.enemies
      .filter((peer) => {
        if (
          !hasLineOfSight(strike.position, peer.position, worldAdapter.walls)
        ) {
          return false;
        }
        const arch = ENEMY_ARCHETYPES[peer.kind];
        const r = arch.radius * (peer.isAlpha ? 1.28 : 1);
        if (isFlurryWeaponStrike && strike.weaponKind) {
          return isTargetInWeaponHitVolume(
            strike.position,
            peer.position,
            r,
            strike.angle ?? 0,
            strike.radius,
            strike.widthMultiplier ?? 1,
            strike.weaponKind,
            false,
          );
        }
        return (
          Math.hypot(
            peer.position.x - strike.position.x,
            peer.position.y - strike.position.y,
          ) <=
          strike.radius + r
        );
      })
      .map((peer) => peer.id);

    for (const peerId of hitTargets) {
      const peer = arena.enemies.find((e) => e.id === peerId);
      const dx = peer ? peer.position.x - strike.position.x : 1;
      const dy = peer ? peer.position.y - strike.position.y : 0;
      const len = Math.hypot(dx, dy) || 1;
      const knockDir = { x: dx / len, y: dy / len };
      const knockDist =
        isFlurryWeaponStrike && peer
          ? clampSignedKnockbackDistance(
              strike.position,
              peer.position,
              0.42 * (strike.knockbackMultiplier ?? 1),
              0.85,
            )
          : 0.2;
      resolveAuthoritativeEnemyHit(arena, {
        actorId: strike.actorId,
        castId: strike.castId,
        critChance: isFlurryWeaponStrike ? (strike.critChance ?? 0) : 0,
        critMultiplier: isFlurryWeaponStrike
          ? (strike.critMultiplier ?? 1.75)
          : 1,
        depth: strike.depth,
        impactStatuses: strike.statuses,
        impactStatusSpecs: strike.statusSpecs,
        knockbackDir: knockDir,
        knockbackDist: knockDist,
        origin: { ...strike.position },
        originEntityKind: "world",
        parentEventId: strikeEvent.eventId,
        rawDamage: strikeDmg,
        resolveCollision,
        rng,
        tags: isFlurryWeaponStrike
          ? ["melee", `weapon:${strike.weaponKind}`, "flurry-followup"]
          : [`melee-behavior:${strike.kind}`],
        targetEnemyId: peerId,
        team: "player",
      });
    }
  }

  // 4. Step extended statuses (Doom expiry, Infection, Panic bleed, partial ticks & expiration cleanup)
  for (const enemy of [...arena.enemies]) {
    const rt = arena.enemyRuntime[enemy.id];
    if (!rt || rt.extendedStatuses.length === 0) continue;
    const nonLegacy = rt.extendedStatuses.filter(
      (s) => s.id !== "burn" && s.id !== "poison" && s.id !== "bleed",
    );
    const legacyPart = rt.extendedStatuses
      .filter((s) => s.id === "burn" || s.id === "poison" || s.id === "bleed")
      .map((s) => ({ ...s, remainingSeconds: s.remainingSeconds - dt }))
      .filter((s) => s.remainingSeconds > 0);
    const stepped = stepExtendedStatusesDetailed(nonLegacy, dt, false, false);
    const combined = [...legacyPart, ...stepped.statuses];

    for (const prev of rt.extendedStatuses) {
      if (!combined.some((c) => c.id === prev.id)) {
        emitDomainEvent(eventBuffer, {
          actorId: "world",
          castId: "status-tick",
          depth: 0,
          kind: "status-expired",
          origin: { ...enemy.position },
          originEntityKind: "world",
          statusId: prev.id,
          tags: [`status:${prev.id}`],
          targetId: enemy.id,
          team: "player",
        });
      }
    }

    arena.enemyRuntime[enemy.id] = {
      ...rt,
      extendedStatuses: combined,
    };

    const totalDotDamage = stepped.damageDealt + stepped.doomDamage;
    if (totalDotDamage > 0) {
      resolveAuthoritativeEnemyHit(arena, {
        actorId: "world",
        castId: "status-dot",
        critChance: 0,
        critMultiplier: 1,
        depth: 1,
        impactStatuses: [],
        knockbackDir: { x: 0, y: 0 },
        knockbackDist: 0,
        origin: { ...enemy.position },
        originEntityKind: "world",
        rawDamage: totalDotDamage,
        resolveCollision,
        rng,
        tags: ["dot"],
        targetEnemyId: enemy.id,
        team: "player",
      });
    }
  }

  // 5. Step Wave B2 extended melee channel & traveling shockwaves
  const meleeStep = stepExtendedMeleeForTick(
    arena,
    runtime,
    playerPos,
    dt,
    rng,
    worldAdapter,
    context?.actor?.mana ?? 0,
  );

  // 5b. Step active sustained / sweeping / ramping / overflowing beams
  const nextActiveBeams = stepActiveBeamsForTick(
    arena,
    runtime,
    playerPos,
    dt,
    worldAdapter,
    rng,
  );

  const effectiveBaseAttack = gameplay.stats?.attackDamage ?? 10;
  const effectiveMaxHealth = gameplay.stats?.maxHealth ?? 100;

  // 5c. Step Wave B5 movement runtime (active Leap arc + landing slam, Dash Trails, Dash Clones, Perfect Dodge window)
  const moveStep = stepMovementRuntimeForTick(
    arena,
    runtime,
    playerPos,
    effectiveBaseAttack,
    dt,
    resolveCollision,
    rng,
    context?.playerDamageTaken ?? 0,
    worldAdapter.bounds,
    worldAdapter.resolveHardBoundary,
    context?.playerMoveInput,
  );
  const effectiveStepPlayerPos = moveStep.playerPositionOverride ?? playerPos;
  const hasLockingMovement = Boolean(
    moveStep.activeLeap?.active ||
      moveStep.activeBurrow?.active ||
      moveStep.activeMovementEffects.some(
        (fx) => fx.kind !== "backstep-bombs" && fx.kind !== "delayed-warp",
      ),
  );

  // 6. Step Wave B4 spatial entities & field combos
  const spatialStep = stepSpatialIntegration(
    arena,
    runtime,
    effectiveStepPlayerPos,
    dt,
    worldAdapter,
    rng,
    context?.playerIsDodging || hasLockingMovement,
  );

  // 7. Step Wave B7 companion relations
  const compStep = stepCompanionRelationsForTick(
    arena,
    runtime,
    effectiveStepPlayerPos,
    context?.relations,
    rng,
    resolveCollision,
  );

  // 8. Step Wave B8 delayed triggers & conditional rules
  const trigStep = stepAndDispatchConditionalTriggers(
    arena,
    runtime,
    effectiveStepPlayerPos,
    dt,
    rng,
    resolveCollision,
    context?.actor,
    effectiveBaseAttack,
  );

  // 8b. Step queued Combo Weapon follow-up steps (Chaos / custom series)
  let comboPosOverride: GridPoint | undefined;
  let comboBarrierAmount = 0;
  let comboProjRuntime = runtime.projectileRuntime;
  let comboScheduledStrikes = remainingFull;
  const comboSpawnedProjectiles: PlayerProjectile[] = [];
  const comboSpawnedPending: PendingProjectileSpawn[] = [];
  const remainingComboSteps: PendingComboStepRuntime[] = [];

  for (const pending of runtime.pendingComboSteps ?? []) {
    const nextDelay = pending.delayRemainingSeconds - dt;
    if (nextDelay > 0.0001) {
      remainingComboSteps.push({
        ...pending,
        delayRemainingSeconds: nextDelay,
      });
      continue;
    }
    const stepOrigin = comboPosOverride ?? effectiveStepPlayerPos;
    const stepRes = executeSingleComboWeaponStep(
      arena,
      pending,
      stepOrigin,
      comboProjRuntime,
      comboScheduledStrikes,
      worldAdapter,
      rng,
    );
    if (
      Math.hypot(
        stepRes.movedTo.x - stepOrigin.x,
        stepRes.movedTo.y - stepOrigin.y,
      ) > 0.001
    ) {
      comboPosOverride = stepRes.movedTo;
    }
    comboBarrierAmount += stepRes.barrierDelta;
    comboProjRuntime = stepRes.nextProjectileRuntime;
    comboScheduledStrikes = stepRes.nextScheduledMeleeStrikes;
    comboSpawnedProjectiles.push(...stepRes.spawnedProjectiles);
    comboSpawnedPending.push(...stepRes.spawnedPending);
  }

  // 9. Step Wave B6 resource mechanics (heat cool, combo decay, kill stacks, stored damage decay)
  let nextRuntime = stepResourcesForTick(
    runtime,
    dt,
    arena.kills,
    effectiveBaseAttack,
    effectiveMaxHealth,
  );

  // Step phase/transformation safely — relocate out of interior walls if phase just expired
  const formStep = stepMovementFormSafely(
    runtime.movementForm,
    comboPosOverride ?? effectiveStepPlayerPos,
    dt,
    {
      collision: worldAdapter,
      occupied: arena.enemies.map((e) => ({
        id: e.id,
        position: e.position,
        radius: ENEMY_ARCHETYPES[e.kind].radius * 0.85,
      })),
    },
  );
  let formDashOverride: GridPoint | null = null;
  if (formStep.form.transformDash) {
    formDashOverride = computeTransformDashPosition(
      formStep.form.transformDash,
    );
  } else if (
    runtime.movementForm.transformDash &&
    formStep.form.transformRemainingSeconds > 0
  ) {
    formDashOverride = { ...runtime.movementForm.transformDash.to };
  }
  const finalPositionOverride = formStep.relocated
    ? formStep.position
    : (comboPosOverride ??
      moveStep.playerPositionOverride ??
      formDashOverride ??
      undefined);

  // Prune projectileRuntime entries whose projectiles have expired (keep newly spawned combo shots!)
  const liveProjIds = new Set([
    ...gameplay.playerProjectiles.map((p) => p.id),
    ...comboSpawnedProjectiles.map((p) => p.id),
  ]);
  const nextProjRuntime: PowerLabRuntimeState["projectileRuntime"] = {};
  for (const [projId, projRt] of Object.entries(comboProjRuntime)) {
    if (liveProjIds.has(projId)) {
      nextProjRuntime[projId] = projRt;
    }
  }

  nextRuntime = {
    ...nextRuntime,
    activeBeams: nextActiveBeams,
    activeBurrow: moveStep.activeBurrow,
    activeLeap: moveStep.activeLeap,
    activeMovementEffects: moveStep.activeMovementEffects,
    channelingMelee: meleeStep.channelingMelee,
    companionRelationState: compStep.companionRelationState,
    conditionalCooldowns: trigStep.conditionalCooldowns,
    dashActive: context?.playerIsDodging,
    dashClones: moveStep.dashClones,
    defeatedEnemyIds: arena.defeatedEnemyIds,
    delayedTriggers: trigStep.delayedTriggers,
    elapsedSeconds: runtime.elapsedSeconds + dt,
    enemyRuntime: arena.enemyRuntime,
    meleeShockwaves: meleeStep.meleeShockwaves,
    momentumStorage: nextRuntime.momentumStorage,
    movementForm: formStep.form,
    movementTrailSegments: moveStep.movementTrailSegments,
    movementTrailTickAccumulator: moveStep.movementTrailTickAccumulator,
    nextCueCounter: nextCueRef.value,
    nextSeq: eventBuffer.nextSeq,
    pendingComboSteps: remainingComboSteps,
    pendingPerfectDodgeWindowSeconds: moveStep.pendingPerfectDodgeWindowSeconds,
    perfectDodgeNextHitBonusMult: moveStep.perfectDodgeNextHitBonusMult,
    previousHealth: context?.actor?.health,
    previousPosition: finalPositionOverride ?? playerPos,
    projectileRuntime: nextProjRuntime,
    rewindBuffer: stepRewindBufferByElapsedTime(
      runtime.rewindBuffer,
      dt,
      runtime.previousPosition ?? playerPos,
      finalPositionOverride ?? playerPos,
      runtime.previousHealth ?? context?.actor?.health ?? 100,
      context?.actor?.health ?? 100,
    ),
    scheduledMeleeStrikes: comboScheduledStrikes,
    spatialEntities: spatialStep.spatialEntities,
    spatialRuntimeState: spatialStep.spatialRuntimeState,
    tick: nextTick,
    visualCues: arena.visualCues,
  };

  return {
    activeEffects: arena.activeEffects,
    alphaBonusPoints: arena.alphaBonusPoints,
    bossDefeated: arena.bossDefeated,
    channelManaSpent: meleeStep.manaSpent,
    completedCooldowns: moveStep.completedCooldowns,
    domainEvents: eventBuffer.events,
    dyingEnemies: arena.dyingEnemies,
    enemies: arena.enemies,
    floatingTexts: arena.floatingTexts,
    interceptedEnemyProjectileIds: rangedExt.interceptedEnemyProjectileIds,
    kills: arena.kills,
    legacyEvents: arena.legacyEvents,
    nextEffectId: nextEffectIdRef.value,
    playerHealAmount:
      spatialStep.playerHealAmount +
      compStep.playerHealAmount +
      moveStep.playerHealFromPerfectDodge +
      (arena.leechHealAccumulated ?? 0),
    playerManaRefund: moveStep.manaRefund,
    playerPositionOverride: finalPositionOverride,
    playerPositionOverrideIgnoresInterior:
      moveStep.playerPositionOverrideIgnoresInterior &&
      !formStep.relocated &&
      !comboPosOverride,
    playerShieldAmount: spatialStep.playerShieldAmount + comboBarrierAmount,
    runtime: nextRuntime,
    spawnedPendingProjectiles:
      comboSpawnedPending.length > 0 ? comboSpawnedPending : undefined,
    spawnedProjectiles:
      comboSpawnedProjectiles.length > 0 ? comboSpawnedProjectiles : undefined,
    totalXpAwarded: arena.totalXpAwarded,
  };
}

/**
 * Executes a single atomic `WanderersCombatCommand` through the unified command
 * boundary. A rejected cast spends zero mana, zero HP, zero charges, and sets
 * zero cooldowns. `test-cast` never overwrites equipped slots or clears unrelated cooldowns.
 *
 * @param wanderer - Current character locomotion & resource state
 * @param gameplay - Current gameplay state
 * @param runtime - Current Power Lab runtime
 * @param command - Sequenced combat command
 * @param world - Collision/surface adapter
 * @param rng - Deterministic PRNG
 * @param registry - Active feature registry
 * @returns Updated states, resource deltas, and ordered domain events
 */
export function executePowerCommand(
  wanderer: WandererState,
  gameplay: GameplayState,
  runtime: PowerLabRuntimeState,
  command: WanderersCombatCommand,
  world: WorldCollisionAdapter = createDefaultWorldCollisionAdapter(),
  rng: SeededRng = createSeededRng(1),
  registry: PowerNodeRegistry = createDefaultPowerRegistry(),
): DeterministicCombatStepResult {
  const deltas: PowerResourceDelta = {
    barrierDelta: 0,
    chargesSpent: 0,
    heatDelta: 0,
    hpHealed: 0,
    hpSpent: 0,
    manaRefunded: 0,
    manaSpent: 0,
  };

  if ("moveInput" in command) {
    return {
      domainEvents: [],
      gameplay,
      resourceDeltas: deltas,
      runtime,
      visualCues: runtime.visualCues,
      wanderer,
    };
  }

  if (command.kind === "aim" || command.kind === "revive-step") {
    return {
      domainEvents: [],
      gameplay,
      resourceDeltas: deltas,
      runtime,
      visualCues: runtime.visualCues,
      wanderer,
    };
  }

  // Actor incapacitation guard (dead or downed actors cannot act)
  if (gameplay.runStatus === "dead" || gameplay.runStatus === "downed") {
    const buf = createDomainEventBuffer(runtime.tick, runtime.nextSeq);
    emitCastRejection(
      buf,
      command.actorId,
      `rej-${command.seq}`,
      wanderer.position,
      "actor-incapacitated",
    );
    return {
      domainEvents: buf.events,
      gameplay,
      resourceDeltas: deltas,
      runtime: { ...runtime, nextSeq: buf.nextSeq },
      visualCues: runtime.visualCues,
      wanderer,
    };
  }

  if (command.kind === "equip-recipe") {
    const problem = validateRecipeCompatibility(
      command.recipe,
      registry,
      gameplay,
    ).find((d) => d.kind === "incompatible" || d.kind === "requires");
    if (problem) {
      const buffer = createDomainEventBuffer(runtime.tick, runtime.nextSeq);
      emitCastRejection(
        buffer,
        command.actorId,
        `equip-${command.seq}`,
        wanderer.position,
        problem.message,
      );
      return {
        domainEvents: buffer.events,
        gameplay,
        resourceDeltas: deltas,
        runtime: { ...runtime, nextSeq: buffer.nextSeq },
        visualCues: runtime.visualCues,
        wanderer,
      };
    }
    const ab = buildAbilityDefinitionFromRecipe(command.recipe);
    const nextGameplay = setEquippedAbilityAtSlot(
      gameplay,
      command.slotIndex,
      ab,
    );
    const nextRuntime: PowerLabRuntimeState = {
      ...runtime,
      equippedRecipes: {
        ...runtime.equippedRecipes,
        [command.slotIndex]: command.recipe,
      },
    };
    return {
      domainEvents: [],
      gameplay: nextGameplay,
      resourceDeltas: deltas,
      runtime: nextRuntime,
      visualCues: nextRuntime.visualCues,
      wanderer,
    };
  }

  if (command.kind === "dodge") {
    const beforeMana = wanderer.mana;
    const nextGameplay = resetComboOnDodge(gameplay);
    const nextWanderer = requestDodge(
      wanderer,
      command.aim,
      DEFAULT_WANDERER_CONFIG,
    );
    deltas.manaSpent = Math.max(0, beforeMana - nextWanderer.mana);
    const buf = createDomainEventBuffer(runtime.tick, runtime.nextSeq);
    if (nextWanderer.activity === "dodging") {
      emitDomainEvent(buf, {
        actorId: command.actorId,
        aim: command.aim,
        castId: `dodge-${command.seq}`,
        depth: 0,
        kind: "movement-executed",
        origin: { ...nextWanderer.position },
        originEntityKind: "player",
        tags: ["dodge"],
        team: "player",
      });
    }
    return {
      domainEvents: buf.events,
      gameplay: nextGameplay,
      resourceDeltas: deltas,
      runtime: { ...runtime, nextSeq: buf.nextSeq },
      visualCues: runtime.visualCues,
      wanderer: nextWanderer,
    };
  }

  if (command.kind === "test-cast") {
    // Isolated test-cast: never touches equippedAbilities, abilityCooldowns, or abilityCharges!
    const compiledCheck = compilePowerRecipe(
      command.recipe,
      gameplay,
      registry,
    );
    const hasResourceMods = Boolean(
      compiledCheck.resourceModifiers &&
        Object.keys(compiledCheck.resourceModifiers).length > 0,
    );
    if (!hasResourceMods && wanderer.mana < command.recipe.costs.manaCost) {
      const buf = createDomainEventBuffer(runtime.tick, runtime.nextSeq);
      emitCastRejection(
        buf,
        command.actorId,
        `test-${command.seq}`,
        wanderer.position,
        "insufficient-mana",
      );
      return {
        domainEvents: buf.events,
        gameplay,
        resourceDeltas: deltas,
        runtime: { ...runtime, nextSeq: buf.nextSeq },
        visualCues: runtime.visualCues,
        wanderer,
      };
    }
    const exec = executeRecipeCast(
      { ...gameplay, powerLab: runtime },
      runtime,
      command.recipe,
      command.actorId,
      wanderer.position,
      command.aim,
      command.chargeRatio ?? 0,
      world.resolveCollision,
      rng,
      registry,
      { wanderer, world },
    );
    if (exec.rejected) {
      return {
        domainEvents: exec.domainEvents,
        gameplay,
        resourceDeltas: deltas,
        runtime: exec.runtime,
        visualCues: exec.runtime.visualCues,
        wanderer,
      };
    }
    deltas.manaSpent = exec.manaSpent ?? command.recipe.costs.manaCost;
    deltas.hpSpent = exec.hpSpent ?? 0;
    deltas.hpHealed = exec.playerHealAmount;
    deltas.barrierDelta = exec.barrierDelta ?? 0;
    const baseNextWanderer = {
      ...(exec.updatedWanderer ?? wanderer),
      mana:
        exec.manaSpent !== undefined && exec.updatedWanderer
          ? Math.min(
              exec.gameplay.stats.maxMana,
              Math.max(0, exec.updatedWanderer.mana),
            )
          : Math.max(0, wanderer.mana - deltas.manaSpent),
    };
    const nextWanderer: WandererState = {
      ...baseNextWanderer,
      health: Math.min(
        exec.gameplay.stats.maxHealth,
        Math.max(0, baseNextWanderer.health + exec.playerHealAmount),
      ),
      maxHealth: exec.gameplay.stats.maxHealth,
    };
    return {
      domainEvents: exec.domainEvents,
      gameplay: { ...exec.gameplay, powerLab: exec.runtime },
      resourceDeltas: deltas,
      runtime: exec.runtime,
      visualCues: exec.runtime.visualCues,
      wanderer: nextWanderer,
    };
  }

  // `cast-slot` command (`0`, `1`, `2`, `"basic-melee"`, `"basic-ranged"`, `"ink-nova"`)
  if (command.slot === "basic-melee") {
    if (command.inputPhase === "hold") {
      return {
        domainEvents: [],
        gameplay,
        resourceDeltas: deltas,
        runtime,
        visualCues: runtime.visualCues,
        wanderer,
      };
    }
    const res = requestBasicAttack(
      gameplay,
      wanderer.position,
      command.aim,
      world.resolveCollision,
      {
        dodgeRemainingSeconds: wanderer.dodgeRemainingSeconds,
        isDodging: wanderer.activity === "dodging",
      },
      command.chargeRatio ?? 0,
      rng,
    );
    deltas.hpHealed = res.playerHealAmount;
    return {
      domainEvents: [],
      gameplay: res.gameplay,
      resourceDeltas: deltas,
      runtime,
      visualCues: runtime.visualCues,
      wanderer: {
        ...wanderer,
        health: Math.min(
          res.gameplay.stats.maxHealth,
          wanderer.health + res.playerHealAmount,
        ),
      },
    };
  }

  if (command.slot === "basic-ranged") {
    if (command.inputPhase === "hold") {
      return {
        domainEvents: [],
        gameplay,
        resourceDeltas: deltas,
        runtime,
        visualCues: runtime.visualCues,
        wanderer,
      };
    }
    const res = triggerRangedAttack(gameplay, wanderer.position, command.aim, {
      chargeRatio: command.chargeRatio ?? 0,
    });
    return {
      domainEvents: [],
      gameplay: res.gameplay,
      resourceDeltas: deltas,
      runtime,
      visualCues: runtime.visualCues,
      wanderer,
    };
  }

  if (command.slot === "ink-nova") {
    const res = requestInkNova(
      gameplay,
      wanderer.position,
      wanderer.mana,
      world.resolveCollision,
    );
    deltas.manaSpent = res.manaSpent;
    deltas.hpHealed = res.playerHealAmount;
    return {
      domainEvents: [],
      gameplay: res.gameplay,
      resourceDeltas: deltas,
      runtime,
      visualCues: runtime.visualCues,
      wanderer: {
        ...wanderer,
        health: Math.min(
          res.gameplay.stats.maxHealth,
          wanderer.health + res.playerHealAmount,
        ),
        mana: Math.max(0, wanderer.mana - res.manaSpent),
      },
    };
  }

  // Slotted ability 0 | 1 | 2 via `castEquippedAbility`
  const beforeGameplayWithLab: GameplayState = {
    ...gameplay,
    powerLab: runtime,
  };
  const slotAbility = getEquippedAbilityInSlot(
    beforeGameplayWithLab,
    command.slot,
  );
  if (!slotAbility) {
    const buf = createDomainEventBuffer(runtime.tick, runtime.nextSeq);
    emitCastRejection(
      buf,
      command.actorId,
      `slot-${command.slot}-${command.seq}`,
      wanderer.position,
      "empty-slot",
    );
    return {
      domainEvents: buf.events,
      gameplay,
      resourceDeltas: deltas,
      runtime: { ...runtime, nextSeq: buf.nextSeq },
      visualCues: runtime.visualCues,
      wanderer,
    };
  }

  const chargeState = beforeGameplayWithLab.abilityCharges[slotAbility.id];
  const onCooldown = chargeState
    ? chargeState.charges <= 0
    : (beforeGameplayWithLab.abilityCooldowns[slotAbility.id] ?? 0) > 0;
  if (onCooldown) {
    const buf = createDomainEventBuffer(runtime.tick, runtime.nextSeq);
    emitCastRejection(
      buf,
      command.actorId,
      `slot-${command.slot}-${command.seq}`,
      wanderer.position,
      "on-cooldown",
    );
    return {
      domainEvents: buf.events,
      gameplay,
      resourceDeltas: deltas,
      runtime: { ...runtime, nextSeq: buf.nextSeq },
      visualCues: runtime.visualCues,
      wanderer,
    };
  }
  // Execute recipe-backed slots directly so actorId, chargeRatio, custom registry, world & wanderer are preserved!
  if (slotAbility.powerRecipe) {
    const compiledSlot = compilePowerRecipe(
      slotAbility.powerRecipe,
      beforeGameplayWithLab,
      registry,
    );
    const hasResourceMods = Boolean(
      compiledSlot.resourceModifiers &&
        Object.keys(compiledSlot.resourceModifiers).length > 0,
    );
    if (!hasResourceMods && wanderer.mana < slotAbility.manaCost) {
      const buf = createDomainEventBuffer(runtime.tick, runtime.nextSeq);
      emitCastRejection(
        buf,
        command.actorId,
        `slot-${command.slot}-${command.seq}`,
        wanderer.position,
        "insufficient-mana",
      );
      return {
        domainEvents: buf.events,
        gameplay,
        resourceDeltas: deltas,
        runtime: { ...runtime, nextSeq: buf.nextSeq },
        visualCues: runtime.visualCues,
        wanderer,
      };
    }
    const exec = executeRecipeCast(
      beforeGameplayWithLab,
      runtime,
      slotAbility.powerRecipe,
      command.actorId,
      wanderer.position,
      command.aim,
      command.chargeRatio ?? 0,
      world.resolveCollision,
      rng,
      registry,
      { visualSet: slotAbility.visualSet, wanderer, world },
    );
    if (exec.rejected) {
      return {
        domainEvents: exec.domainEvents,
        gameplay: { ...gameplay, powerLab: exec.runtime },
        resourceDeltas: deltas,
        runtime: exec.runtime,
        visualCues: exec.runtime.visualCues,
        wanderer,
      };
    }
    const nextCharges = chargeState
      ? {
          ...exec.gameplay.abilityCharges,
          [slotAbility.id]: consumeAbilityCharge(chargeState),
        }
      : exec.gameplay.abilityCharges;
    const nextCooldowns = chargeState
      ? exec.gameplay.abilityCooldowns
      : {
          ...exec.gameplay.abilityCooldowns,
          [slotAbility.id]: computeScaledCooldownSeconds(
            slotAbility.cooldownSeconds,
            exec.gameplay.stats,
          ),
        };
    deltas.manaSpent = exec.manaSpent ?? slotAbility.manaCost;
    deltas.hpSpent = exec.hpSpent ?? 0;
    deltas.hpHealed = exec.playerHealAmount;
    deltas.barrierDelta = exec.barrierDelta ?? 0;
    if (chargeState) deltas.chargesSpent = 1;
    const baseNextWanderer = {
      ...(exec.updatedWanderer ?? wanderer),
      mana:
        exec.manaSpent !== undefined && exec.updatedWanderer
          ? Math.min(
              exec.gameplay.stats.maxMana,
              Math.max(0, exec.updatedWanderer.mana),
            )
          : Math.max(0, wanderer.mana - deltas.manaSpent),
    };
    return {
      domainEvents: exec.domainEvents,
      gameplay: {
        ...exec.gameplay,
        abilityCharges: nextCharges,
        abilityCooldowns: nextCooldowns,
        powerLab: exec.runtime,
      },
      resourceDeltas: deltas,
      runtime: exec.runtime,
      visualCues: exec.runtime.visualCues,
      wanderer: {
        ...baseNextWanderer,
        health: Math.min(
          exec.gameplay.stats.maxHealth,
          Math.max(0, baseNextWanderer.health + exec.playerHealAmount),
        ),
        maxHealth: exec.gameplay.stats.maxHealth,
      },
    };
  }

  if (wanderer.mana < slotAbility.manaCost) {
    const buf = createDomainEventBuffer(runtime.tick, runtime.nextSeq);
    emitCastRejection(
      buf,
      command.actorId,
      `slot-${command.slot}-${command.seq}`,
      wanderer.position,
      "insufficient-mana",
    );
    return {
      domainEvents: buf.events,
      gameplay,
      resourceDeltas: deltas,
      runtime: { ...runtime, nextSeq: buf.nextSeq },
      visualCues: runtime.visualCues,
      wanderer,
    };
  }

  const castRes = castEquippedAbility(
    beforeGameplayWithLab,
    command.slot,
    wanderer.position,
    command.aim,
    wanderer.mana,
    world.resolveCollision,
    rng,
  );
  const nextRuntime = ensurePowerLabRuntime(castRes.gameplay.powerLab);
  deltas.manaSpent = castRes.manaSpent;
  deltas.hpHealed = castRes.playerHealAmount;
  if (chargeState && castRes.events.includes("ability-cast")) {
    deltas.chargesSpent = 1;
  }

  return {
    domainEvents: castRes.domainEvents ?? [],
    gameplay: castRes.gameplay,
    resourceDeltas: deltas,
    runtime: nextRuntime,
    visualCues: nextRuntime.visualCues,
    wanderer: {
      ...wanderer,
      health: Math.min(
        castRes.gameplay.stats.maxHealth,
        wanderer.health + castRes.playerHealAmount,
      ),
      mana: Math.max(0, wanderer.mana - castRes.manaSpent),
    },
  };
}

/**
 * Advances one deterministic fixed-dt simulation step over ordered commands,
 * movement (`stepWanderer`), and combat (`stepGameplayLoop` + `stepPowerLabTick`).
 *
 * @param state - Current `{ wanderer, gameplay, runtime }`
 * @param commands - Ordered commands scheduled for this tick
 * @param dtSeconds - Fixed elapsed simulation step (e.g. `1/30` or `1/60`)
 * @param rng - Seeded PRNG threaded through movement, crit, evasion, and reactions
 * @param world - Pure world collision adapter
 * @param registry - Active feature registry
 * @returns Next state, resource deltas, domain events, and visual cues
 */
export function stepDeterministicCombat(
  state: {
    gameplay: GameplayState;
    runtime?: PowerLabRuntimeState;
    wanderer: WandererState;
  },
  commands: readonly WanderersCombatCommand[],
  dtSeconds: number,
  rng: SeededRng,
  world: WorldCollisionAdapter = createDefaultWorldCollisionAdapter(),
  registry: PowerNodeRegistry = createDefaultPowerRegistry(),
): DeterministicCombatStepResult {
  let wanderer = state.wanderer;
  const sharedTickBudgets = createTickActivationBudgets();
  let runtime: PowerLabRuntimeState = {
    ...ensurePowerLabRuntime(state.runtime ?? state.gameplay.powerLab),
    activeTickBudgets: sharedTickBudgets,
  };
  let gameplay: GameplayState = { ...state.gameplay, powerLab: runtime };
  const allDomainEvents: WanderersDomainEvent[] = [];
  const totalDeltas: PowerResourceDelta = {
    barrierDelta: 0,
    chargesSpent: 0,
    heatDelta: 0,
    hpHealed: 0,
    hpSpent: 0,
    manaRefunded: 0,
    manaSpent: 0,
  };

  let moveInput: GridPoint = { x: 0, y: 0 };
  let walkSlow = false;

  for (const cmd of commands) {
    if ("moveInput" in cmd) {
      moveInput = cmd.moveInput;
      walkSlow = cmd.walkSlow;
      continue;
    }
    const cmdRes = executePowerCommand(
      wanderer,
      gameplay,
      runtime,
      cmd,
      world,
      rng,
      registry,
    );
    wanderer = cmdRes.wanderer;
    gameplay = cmdRes.gameplay;
    runtime = cmdRes.runtime;
    allDomainEvents.push(...cmdRes.domainEvents);
    totalDeltas.manaSpent += cmdRes.resourceDeltas.manaSpent;
    totalDeltas.hpSpent += cmdRes.resourceDeltas.hpSpent;
    totalDeltas.hpHealed += cmdRes.resourceDeltas.hpHealed;
    totalDeltas.chargesSpent += cmdRes.resourceDeltas.chargesSpent;
    totalDeltas.heatDelta += cmdRes.resourceDeltas.heatDelta;
    totalDeltas.barrierDelta += cmdRes.resourceDeltas.barrierDelta;
  }

  const effectiveMove = walkSlow
    ? { x: moveInput.x * 0.55, y: moveInput.y * 0.55 }
    : moveInput;
  const formSpeedMult = runtime.movementForm.transformSpeedMultiplier || 1;
  const canPhase = canPhaseThroughObstacles(runtime.movementForm);
  const hasLockingMoveEffect = Boolean(
    runtime.activeMovementEffects?.some(
      (fx) => fx.kind !== "backstep-bombs" && fx.kind !== "delayed-warp",
    ),
  );
  const hasActiveTransformDash = Boolean(
    runtime.movementForm.transformDash &&
      runtime.movementForm.transformRemainingSeconds > 0,
  );
  if (
    !runtime.activeLeap?.active &&
    !runtime.activeBurrow?.active &&
    !hasLockingMoveEffect &&
    !hasActiveTransformDash
  ) {
    wanderer = stepWanderer(
      wanderer,
      dtSeconds,
      {
        ...DEFAULT_WANDERER_CONFIG,
        bounds: world.bounds,
        walkSpeedCellsPerSecond:
          DEFAULT_WANDERER_CONFIG.walkSpeedCellsPerSecond * formSpeedMult,
      },
      rng,
      effectiveMove,
      canPhase
        ? (p) => clampToBounds(p, world.bounds)
        : (p) => world.resolveCollision(p),
    );
  }

  const stepRes = stepGameplayLoop(
    { ...gameplay, powerLab: runtime },
    wanderer.position,
    wanderer.activity === "dodging" ||
      Boolean(runtime.activeLeap?.active) ||
      Boolean(runtime.activeBurrow?.active) ||
      hasLockingMoveEffect ||
      runtime.movementForm.phaseRemainingSeconds > 0,
    dtSeconds,
    world.resolveCollision,
    rng,
    wanderer,
    world,
  );
  gameplay = stepRes.gameplay;
  if (stepRes.playerPositionOverride) {
    wanderer = { ...wanderer, position: { ...stepRes.playerPositionOverride } };
  }
  if (stepRes.playerManaRefund)
    wanderer = {
      ...wanderer,
      mana: Math.max(
        0,
        Math.min(wanderer.maxMana, wanderer.mana + stepRes.playerManaRefund),
      ),
    };
  runtime = {
    ...ensurePowerLabRuntime(gameplay.powerLab),
    activeTickBudgets: undefined,
  };
  gameplay = { ...gameplay, powerLab: runtime };
  if (stepRes.domainEvents) {
    allDomainEvents.push(...stepRes.domainEvents);
  }
  totalDeltas.hpHealed += stepRes.playerHealAmount;
  totalDeltas.manaRefunded += stepRes.playerManaRefund ?? 0;

  if (stepRes.playerDamageTaken > 0 || stepRes.playerHealAmount > 0) {
    wanderer = {
      ...wanderer,
      health: Math.max(
        0,
        Math.min(
          gameplay.stats.maxHealth,
          wanderer.health -
            stepRes.playerDamageTaken +
            stepRes.playerHealAmount,
        ),
      ),
      maxHealth: gameplay.stats.maxHealth,
    };
  }

  return {
    domainEvents: allDomainEvents,
    gameplay,
    resourceDeltas: totalDeltas,
    runtime,
    visualCues: runtime.visualCues,
    wanderer,
  };
}
