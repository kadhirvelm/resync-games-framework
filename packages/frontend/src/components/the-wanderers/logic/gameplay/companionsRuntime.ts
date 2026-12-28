/**
 * @file Companion summoning, formations, pack commands, rally, sacrifice, fusion,
 * possession, and modifier helpers extracted from `gameplayLoop.ts`.
 */

import { ENEMY_ARCHETYPES } from "../../data/regionContent";
import { type ActiveAbilityDefinition } from "../abilities";
import {
  mergeStatuses,
  normalizeDir,
  pickBestTargetAlongAim,
  pushRingEffect,
} from "../combatUtils";
import {
  type CompanionCommandOrder,
  type CompanionRelationKind,
  clampPossessions,
  createPossession,
  evaluateFusionPlan,
  evaluateRebirthBurstHits,
  executeSacrificeBurst,
} from "../companionRelations";
import {
  applyBuffToCompanion,
  COMPANION_ARCHETYPES,
  type CompanionArchetypeId,
  type CompanionBuff,
  type CompanionInstance,
  type CompanionModifier,
  composeCompanionConfig,
  computeMaxCompanions,
  createCompanionInstance,
  createFusedCompanion,
  getCompanionFormationAnchor,
  hydrateCompanionRelations,
  type PackFormation,
} from "../companions";
import {
  type GameplayEvent,
  type GameplayState,
  HOTBAR_SLOT_INDICES,
} from "../gameplayTypes";
import { applyMarkToList, type EnemyMarkKind } from "../marks";
import { type MeleeStatusApplication } from "../meleeSkills";
import { createInitialCompanionRelationState } from "../powerLab/companions/runtime";
import { createInitialPowerLabRuntime } from "../powerLab/dispatcher";
import { type GridPoint } from "../wandererSimulation";
import { damageEnemy, recordEnemyDeath } from "./combatDamage";
import { pushFloatingText } from "./combatEffects";

/** Optional configuration applied when summoning a companion. */
export interface SummonCompanionOptions {
  /** Optional pack formation to switch to immediately on summon. */
  formation?: PackFormation;
  /** Optional modifiers scoped strictly to this summoned companion (never stacked onto the pack). */
  personalModifiers?: readonly CompanionModifier[];
  /** Optional relation bonds to attach and hydrate on the summoned companion. */
  relations?: readonly CompanionRelationKind[];
  /** Optional world collision clamp for the companion spawn point. */
  resolveCollision?: (point: GridPoint) => GridPoint;
  /** Optional extra on-hit statuses merged onto the summoned companion. */
  statuses?: readonly MeleeStatusApplication[];
}

/**
 * Computes the effective maximum companion capacity from global `companionModifiers`
 * plus deduplicated `+Slot` bonuses declared on currently equipped hotbar abilities.
 * @param gameplay - Current gameplay state
 * @returns Clamped effective max companion count
 */
export function computeEffectiveMaxCompanions(
  gameplay: Pick<
    GameplayState,
    "companionModifiers" | "equippedAbilities" | "equippedAbilitySlotMap"
  >,
): number {
  const slotMap = gameplay.equippedAbilitySlotMap;
  const equipped = slotMap
    ? HOTBAR_SLOT_INDICES.map((idx) => slotMap[idx]).filter(
        (ab): ab is ActiveAbilityDefinition => Boolean(ab),
      )
    : gameplay.equippedAbilities;

  const abilityCapMods: CompanionModifier[] = [];
  for (const ab of equipped) {
    if (ab.effect.kind === "summon-companion" && ab.effect.modifiers) {
      for (const mod of ab.effect.modifiers) {
        if (mod.kind === "capacity") {
          abilityCapMods.push(mod);
        }
      }
    } else if (ab.powerRecipe?.delivery === "companion") {
      for (const node of ab.powerRecipe.nodes) {
        if (node.featureId === "companion-mod:extraCompanionSlot") {
          abilityCapMods.push({ bonusSlots: 1, kind: "capacity" });
        }
      }
    }
  }
  return computeMaxCompanions([
    ...gameplay.companionModifiers,
    ...abilityCapMods,
  ]);
}

/**
 * Summons a new companion of `archetypeId` up to `gameplay.maxCompanions`,
 * applying all active global `companionModifiers` automatically and hydrating
 * any innate or requested companion relation bonds (`carrier`, `link`, etc.).
 * @param gameplay - Current gameplay state
 * @param archetypeId - Key from `COMPANION_ARCHETYPES`
 * @param playerPos - Current player world coordinate
 * @param options - Optional formation, personal modifiers, relation bonds, and bonus statuses
 * @returns Updated gameplay state (unchanged if already at companion capacity)
 */
export function summonCompanion(
  gameplay: GameplayState,
  archetypeId: CompanionArchetypeId,
  playerPos: GridPoint,
  options?: SummonCompanionOptions,
): GameplayState {
  const maxCap = Math.max(1, gameplay.maxCompanions);
  const permanentCompanions = gameplay.companions.filter((c) => !c.isTemporary);
  if (permanentCompanions.length >= maxCap) {
    return gameplay;
  }
  const archetype = COMPANION_ARCHETYPES[archetypeId];
  const nextIdRef = { value: gameplay.nextEffectId };
  const totalAfter = gameplay.companions.length + 1;
  const personalMods = (options?.personalModifiers ?? []).filter(
    (m) => m.kind !== "capacity",
  );
  const anchorPos = options?.resolveCollision
    ? options.resolveCollision(playerPos)
    : playerPos;
  let created = createCompanionInstance(
    archetype,
    [...gameplay.companionModifiers, ...personalMods],
    anchorPos,
    gameplay.companions.length,
    totalAfter,
    nextIdRef,
  );
  if (options?.resolveCollision) {
    created = {
      ...created,
      position: options.resolveCollision(created.position),
    };
  }
  if (personalMods.length > 0) {
    created = {
      ...created,
      personalModifiers: personalMods.map((m) => ({
        ...m,
        scope: "personal" as const,
        targetCompanionId: created.id,
      })),
    };
  }
  if (options?.relations && options.relations.length > 0) {
    created = hydrateCompanionRelations(created, options.relations);
  }
  if (options?.statuses && options.statuses.length > 0) {
    created = {
      ...created,
      statusEffects: mergeStatuses(created.statusEffects, options.statuses),
    };
  }
  const nextComp: CompanionInstance = { ...created, ownerPlayerId: "player" };
  let nextPowerLab = gameplay.powerLab;
  if (
    nextComp.relations?.includes("link") ||
    nextComp.relations?.includes("breeder")
  ) {
    const baseRuntime = nextPowerLab ?? createInitialPowerLabRuntime();
    const baseRel =
      baseRuntime.companionRelationState ??
      createInitialCompanionRelationState();
    const shouldAddLink =
      nextComp.relations.includes("link") &&
      !baseRel.links.some((l) => l.companionId === nextComp.id);
    nextPowerLab = {
      ...baseRuntime,
      companionRelationState: shouldAddLink
        ? {
            ...baseRel,
            links: [
              ...baseRel.links,
              {
                beamHalfWidth: 0.45,
                companionId: nextComp.id,
                damagePerTick: Math.max(
                  6,
                  Math.round(nextComp.stats.attackDamage * 0.65),
                ),
                playerId: "player",
                tickIntervalSeconds: 0.45,
                tickRemainingSeconds: 0.1,
              },
            ],
          }
        : baseRel,
    };
  }
  return {
    ...gameplay,
    companions: [...gameplay.companions, nextComp],
    nextEffectId: nextIdRef.value,
    packFormation: options?.formation ?? gameplay.packFormation ?? "flank",
    powerLab: nextPowerLab,
  };
}

/**
 * Updates the active tactical formation (`flank`, `vanguard`, `orbit`, `ring`)
 * governing where companions anchor around the player.
 * @param gameplay - Current gameplay state
 * @param formation - Target pack formation
 * @returns Updated gameplay state
 */
export function setPackFormation(
  gameplay: GameplayState,
  formation: PackFormation,
): GameplayState {
  return {
    ...gameplay,
    packFormation: formation,
  };
}

/**
 * Applies a timed buff to all active companions and optionally infuses their
 * attacks with bonus elemental statuses for reaction priming.
 * @param gameplay - Current gameplay state
 * @param buff - Timed companion buff (`frenzy`, `haste`, `shield`, `stun`)
 * @param infuseStatuses - Optional statuses merged onto every active companion
 * @returns Updated gameplay state
 */
export function infuseCompanions(
  gameplay: GameplayState,
  buff: Omit<CompanionBuff, "remainingSeconds">,
  infuseStatuses?: readonly MeleeStatusApplication[],
): GameplayState {
  const next = applyCompanionBuff(gameplay, buff);
  if (!infuseStatuses || infuseStatuses.length === 0) return next;
  return {
    ...next,
    companions: next.companions.map((comp) => ({
      ...comp,
      statusEffects: mergeStatuses(comp.statusEffects, infuseStatuses),
    })),
  };
}

/**
 * Issues a Pack Command (`focus-target` on the best enemy near the aim line, or
 * `move-to` ahead if no enemy is in range), stamps a Pack Mark on the target,
 * and grants a brief haste surge so the entire pack converges together.
 * @param gameplay - Current gameplay state
 * @param playerPos - Current player position
 * @param aimDir - Normalized aim direction
 * @param options - Radius, mark kind, haste duration, and accent color
 * @returns Updated gameplay state with active commands, mark, and visual cue
 */
export function commandCompanions(
  gameplay: GameplayState,
  playerPos: GridPoint,
  aimDir: GridPoint,
  options?: {
    color?: string;
    focusRadius?: number;
    hasteSeconds?: number;
    markKind?: EnemyMarkKind;
  },
): GameplayState {
  const focusRadius = options?.focusRadius ?? 10.5;
  const hasteSeconds = options?.hasteSeconds ?? 3.0;
  const color = options?.color ?? "#f59e0b";
  const dir = normalizeDir(aimDir);
  const bestEnemyId =
    pickBestTargetAlongAim(playerPos, dir, gameplay.enemies, focusRadius)?.id ??
    null;

  const baseRuntime = gameplay.powerLab ?? createInitialPowerLabRuntime();
  const baseRel =
    baseRuntime.companionRelationState ?? createInitialCompanionRelationState();
  const targetPoint = {
    x: playerPos.x + dir.x * 4.5,
    y: playerPos.y + dir.y * 4.5,
  };
  const nextIdRef = { value: gameplay.nextEffectId };
  const floatingTexts = [...gameplay.floatingTexts];
  const activeEffects = [...gameplay.activeEffects];

  const orders: CompanionCommandOrder[] = gameplay.companions.map((comp) =>
    bestEnemyId
      ? {
          companionId: comp.id,
          enemyId: bestEnemyId,
          issuedAtTick: baseRel.tick,
          kind: "focus-target",
        }
      : {
          companionId: comp.id,
          issuedAtTick: baseRel.tick,
          kind: "move-to",
          point: targetPoint,
        },
  );

  let nextEnemies = gameplay.enemies;
  if (bestEnemyId) {
    const markKind: EnemyMarkKind = options?.markKind ?? "ink-mark";
    nextEnemies = gameplay.enemies.map((enemy) => {
      if (enemy.id !== bestEnemyId) return enemy;
      pushFloatingText(
        floatingTexts,
        nextIdRef,
        enemy.position,
        "PACK MARK",
        color,
        "normal",
      );
      pushRingEffect(
        activeEffects,
        nextIdRef,
        "pack-cmd",
        enemy.position,
        1.35,
        color,
        0.45,
        null,
      );
      return {
        ...enemy,
        marks: applyMarkToList(enemy.marks, {
          damageScalePerStack: 0.35,
          durationSeconds: 5.5,
          kind: markKind,
          maxStacks: 3,
          stacks: 1,
        }),
      };
    });
  } else {
    pushRingEffect(
      activeEffects,
      nextIdRef,
      "pack-move",
      targetPoint,
      1.1,
      color,
      0.45,
      null,
    );
  }

  const nextCompanions = gameplay.companions.map((comp) =>
    hasteSeconds > 0
      ? applyBuffToCompanion(comp, {
          durationSeconds: hasteSeconds,
          kind: "haste",
          magnitude: 0.35,
        })
      : comp,
  );

  return {
    ...gameplay,
    activeEffects,
    companions: nextCompanions,
    enemies: nextEnemies,
    floatingTexts,
    nextEffectId: nextIdRef.value,
    powerLab: {
      ...baseRuntime,
      companionRelationState: {
        ...baseRel,
        commands: orders,
      },
    },
  };
}

/**
 * Recalls all living companions to tight formation around the player, healing
 * them, cleansing stun debuffs, granting a shield buff, and emitting a rally
 * shockwave ring (Wildfrost-inspired tactical recall).
 * @param gameplay - Current gameplay state
 * @param playerPos - Current player position
 * @param options - Heal ratio, shield amount, optional formation switch, shockwave radius, color
 * @returns Updated gameplay state
 */
export function rallyCompanions(
  gameplay: GameplayState,
  playerPos: GridPoint,
  options?: {
    color?: string;
    formation?: PackFormation;
    healRatio?: number;
    shieldAmount?: number;
    shockwaveRadius?: number;
  },
): GameplayState {
  const healRatio = options?.healRatio ?? 0.35;
  const shieldAmount = options?.shieldAmount ?? 24;
  const shockwaveRadius = options?.shockwaveRadius ?? 2.8;
  const color = options?.color ?? "#10b981";
  const formation = options?.formation ?? gameplay.packFormation ?? "flank";
  const nextIdRef = { value: gameplay.nextEffectId };
  const floatingTexts = [...gameplay.floatingTexts];
  const activeEffects = [...gameplay.activeEffects];
  const total = Math.max(1, gameplay.companions.length);

  const nextCompanions = gameplay.companions.map((comp) => {
    if (comp.reviveRemainingSeconds > 0 || comp.health <= 0) return comp;
    const anchor = getCompanionFormationAnchor(
      playerPos,
      comp.slotIndex,
      total,
      comp.combatRole,
      formation,
    );
    const healed = Math.min(
      comp.stats.maxHealth,
      comp.health + Math.max(1, Math.round(comp.stats.maxHealth * healRatio)),
    );
    const cleansed = comp.buffs.filter((b) => b.kind !== "stun");
    return applyBuffToCompanion(
      { ...comp, buffs: cleansed, health: healed, position: anchor },
      { durationSeconds: 4.5, kind: "shield", magnitude: shieldAmount },
    );
  });

  if (nextCompanions.length > 0) {
    pushFloatingText(
      floatingTexts,
      nextIdRef,
      playerPos,
      "PACK RALLY",
      color,
      "normal",
    );
  }
  pushRingEffect(
    activeEffects,
    nextIdRef,
    "pack-rally",
    playerPos,
    shockwaveRadius,
    color,
    0.42,
    null,
  );

  return {
    ...gameplay,
    activeEffects,
    companions: nextCompanions,
    floatingTexts,
    nextEffectId: nextIdRef.value,
    packFormation: formation,
  };
}

/**
 * Sacrifices the lowest-HP (or temporary breeder offspring first) living
 * companion for an AoE burst + player heal, also triggering `rebirth` bursts
 * if the companion is bonded with `rebirth`.
 * @param gameplay - Current gameplay state
 * @param playerPos - Current player position
 * @param options - Blast radius, damage multiplier, heal ratio, color, collision resolver
 * @returns Updated gameplay state, player heal amount, and emitted events
 */
export function sacrificeWeakestCompanion(
  gameplay: GameplayState,
  playerPos: GridPoint,
  options?: {
    blastRadius?: number;
    color?: string;
    damageMultiplier?: number;
    healRatio?: number;
    resolveCollision?: (point: GridPoint) => GridPoint;
  },
): {
  events: GameplayEvent[];
  gameplay: GameplayState;
  playerHealAmount: number;
} {
  const living = gameplay.companions.filter(
    (c) => c.health > 0 && c.reviveRemainingSeconds <= 0,
  );
  if (living.length === 0) {
    return { events: [], gameplay, playerHealAmount: 0 };
  }
  // Prefer sacrificing temporary mini-allies first, then lowest-HP persistent companion
  const sorted = [...living].sort((a, b) => {
    const tempDiff =
      Number(Boolean(b.isTemporary)) - Number(Boolean(a.isTemporary));
    if (tempDiff !== 0) return tempDiff;
    return a.health - b.health;
  });
  const target = sorted[0];
  if (!target) return { events: [], gameplay, playerHealAmount: 0 };

  const blastRadius = options?.blastRadius ?? 3.8;
  const damageMultiplier = options?.damageMultiplier ?? 3.2;
  const healRatio = options?.healRatio ?? 0.35;
  const color = options?.color ?? "#ef4444";
  const resolveCollision = options?.resolveCollision ?? ((p) => p);

  const enemyTargets = gameplay.enemies.map((e) => ({
    id: e.id,
    position: e.position,
    radius: ENEMY_ARCHETYPES[e.kind].radius * (e.isAlpha ? 1.28 : 1),
  }));
  const compRef = {
    attackDamage: target.stats.attackDamage,
    health: target.health,
    id: target.id,
    isTemporary: target.isTemporary,
    maxHealth: target.stats.maxHealth,
    ownerPlayerId: target.ownerPlayerId ?? "player",
    position: target.position,
    relations: target.relations,
    reviveRemainingSeconds: target.reviveRemainingSeconds,
    statusEffects: target.statusEffects,
  };
  const burst = executeSacrificeBurst(compRef, enemyTargets, blastRadius);
  const scaleFactor = Math.max(0.5, damageMultiplier / 3.2);
  const scaledBurstHits = (burst?.hits ?? []).map((h) => ({
    ...h,
    damage: Math.max(1, Math.round(h.damage * scaleFactor)),
  }));
  const rebirthHits = target.relations?.includes("rebirth")
    ? evaluateRebirthBurstHits(compRef, enemyTargets).hits
    : [];
  const allHits = [...scaledBurstHits, ...rebirthHits];

  const nextIdRef = { value: gameplay.nextEffectId };
  const floatingTexts = [...gameplay.floatingTexts];
  const activeEffects = [...gameplay.activeEffects];
  const dyingEnemies = [...gameplay.dyingEnemies];
  const events: GameplayEvent[] = [];
  const workingEnemies = [...gameplay.enemies];

  for (const hit of allHits) {
    const idx = workingEnemies.findIndex((e) => e.id === hit.enemyId);
    if (idx === -1) continue;
    const enemy = workingEnemies[idx];
    if (!enemy) continue;
    const dmgRes = damageEnemy(
      enemy,
      hit.damage,
      target.affinity,
      gameplay.stats,
      { x: 1, y: 0 },
      0.85,
      resolveCollision,
      floatingTexts,
      nextIdRef,
      events,
      { extraStatuses: hit.statuses },
    );
    if (dmgRes.enemy) {
      workingEnemies[idx] = dmgRes.enemy;
    } else {
      recordEnemyDeath(
        enemy,
        { x: 1, y: 0 },
        dyingEnemies,
        activeEffects,
        nextIdRef,
      );
      workingEnemies.splice(idx, 1);
    }
  }

  pushRingEffect(
    activeEffects,
    nextIdRef,
    "pack-sac",
    target.position,
    blastRadius,
    color,
    0.45,
    target.affinity,
  );
  pushFloatingText(
    floatingTexts,
    nextIdRef,
    target.position,
    "SACRIFICE!",
    color,
    "heavy",
  );

  // Temporary offspring vanish; persistent companions enter revive cooldown
  const nextCompanions = target.isTemporary
    ? gameplay.companions.filter((c) => c.id !== target.id)
    : gameplay.companions.map((c) =>
        c.id === target.id
          ? {
              ...c,
              health: 0,
              reviveRemainingSeconds: c.stats.reviveSeconds,
            }
          : c,
      );

  const healAmt =
    burst?.healAmount ?? Math.round(target.stats.maxHealth * healRatio);
  if (healAmt > 0) {
    pushFloatingText(
      floatingTexts,
      nextIdRef,
      playerPos,
      `+${healAmt} HP`,
      "#4ade80",
      "normal",
    );
  }

  return {
    events,
    gameplay: {
      ...gameplay,
      activeEffects,
      companions: nextCompanions,
      dyingEnemies,
      enemies: workingEnemies,
      floatingTexts,
      nextEffectId: nextIdRef.value,
    },
    playerHealAmount: healAmt,
  };
}

/**
 * Merges 2+ living companions into a single Alpha Fused Giant combining their
 * stats, statuses, ranged modifiers, and relation bonds with a synergy bonus.
 * @param gameplay - Current gameplay state
 * @param playerPos - Current player position
 * @param synergyBonus - Multiplier applied to merged stats (default `1.3`)
 * @param color - Visual shockwave accent color
 * @returns Updated gameplay state (unchanged if fewer than 2 living companions)
 */
export function fuseActiveCompanions(
  gameplay: GameplayState,
  playerPos: GridPoint,
  synergyBonus = 1.3,
  color = "#a855f7",
): GameplayState {
  const living = gameplay.companions.filter(
    (c) => c.health > 0 && c.reviveRemainingSeconds <= 0,
  );
  if (living.length < 2) return gameplay;
  const plan = evaluateFusionPlan(
    living.map((c) => ({
      attackDamage: c.stats.attackDamage,
      health: c.health,
      id: c.id,
      maxHealth: c.stats.maxHealth,
      position: c.position,
      reviveRemainingSeconds: c.reviveRemainingSeconds,
    })),
    synergyBonus,
  );
  if (!plan) return gameplay;

  const nextIdRef = { value: gameplay.nextEffectId };
  const memberIds = new Set(living.map((c) => c.id));
  const remaining = gameplay.companions.filter((c) => !memberIds.has(c.id));
  const fused = createFusedCompanion(living, plan, remaining.length, nextIdRef);
  if (!fused) return gameplay;
  const activeEffects = [...gameplay.activeEffects];
  const floatingTexts = [...gameplay.floatingTexts];
  pushRingEffect(
    activeEffects,
    nextIdRef,
    "pack-fuse",
    fused.position,
    2.2,
    color,
    0.55,
    fused.affinity,
  );
  pushFloatingText(
    floatingTexts,
    nextIdRef,
    playerPos,
    "ALPHA FUSION!",
    color,
    "heavy",
  );

  return {
    ...gameplay,
    activeEffects,
    companions: [...remaining, { ...fused, ownerPlayerId: "player" }],
    floatingTexts,
    nextEffectId: nextIdRef.value,
  };
}

/**
 * Temporarily possesses/charms the closest enemy in the aim direction within
 * `range`, registering it in `companionRelationState.possessions`.
 * @param gameplay - Current gameplay state
 * @param playerPos - Current player position
 * @param aimDir - Normalized aim direction
 * @param range - Maximum cast range
 * @param durationSeconds - Possession duration
 * @param color - Visual ring color
 * @returns Updated gameplay state
 */
export function possessTargetEnemy(
  gameplay: GameplayState,
  playerPos: GridPoint,
  aimDir: GridPoint,
  range = 8.5,
  durationSeconds = 5.0,
  color = "#ec4899",
): GameplayState {
  const bestEnemy = pickBestTargetAlongAim(
    playerPos,
    aimDir,
    gameplay.enemies,
    range,
  );
  if (!bestEnemy) return gameplay;

  const baseRuntime = gameplay.powerLab ?? createInitialPowerLabRuntime();
  const baseRel =
    baseRuntime.companionRelationState ?? createInitialCompanionRelationState();
  const ownerCompanionId = gameplay.companions[0]?.id ?? "player-charm";
  const nextPoss = clampPossessions([
    ...baseRel.possessions,
    createPossession(bestEnemy.id, ownerCompanionId, durationSeconds, "player"),
  ]).active;
  const nextIdRef = { value: gameplay.nextEffectId };
  const floatingTexts = [...gameplay.floatingTexts];
  const activeEffects = [...gameplay.activeEffects];
  pushFloatingText(
    floatingTexts,
    nextIdRef,
    bestEnemy.position,
    "CHARMED!",
    color,
    "normal",
  );
  pushRingEffect(
    activeEffects,
    nextIdRef,
    "pack-poss",
    bestEnemy.position,
    1.25,
    color,
    0.45,
    null,
  );

  return {
    ...gameplay,
    activeEffects,
    floatingTexts,
    nextEffectId: nextIdRef.value,
    powerLab: {
      ...baseRuntime,
      companionRelationState: {
        ...baseRel,
        possessions: nextPoss,
      },
    },
  };
}

/**
 * Adds persistent companion modifiers (capacity, damage, attack speed, move
 * speed, range, crit, status effects, or ranged projectile modifiers) and
 * immediately recomputes stats on all active companions.
 * @param gameplay - Current gameplay state
 * @param modifiers - Companion modifiers to append
 * @returns Updated gameplay state with recomputed companions & max capacity
 */
export function addCompanionModifiers(
  gameplay: GameplayState,
  modifiers: readonly CompanionModifier[],
): GameplayState {
  if (modifiers.length === 0) return gameplay;
  const nextModifiers = [...gameplay.companionModifiers, ...modifiers];
  const recomputed = gameplay.companions.map((comp) => {
    const archetype =
      COMPANION_ARCHETYPES[comp.archetypeId as CompanionArchetypeId];
    if (!archetype) return comp;
    const composed = composeCompanionConfig(archetype, nextModifiers, {
      companionId: comp.id,
      personalModifiers: comp.personalModifiers,
    });
    return {
      ...comp,
      health: Math.min(composed.stats.maxHealth, comp.health),
      rangedModifiers: composed.rangedModifiers,
      stats: composed.stats,
      statusEffects: composed.statusEffects,
    };
  });
  const nextState: GameplayState = {
    ...gameplay,
    companionModifiers: nextModifiers,
    companions: recomputed,
  };
  return {
    ...nextState,
    maxCompanions: computeEffectiveMaxCompanions(nextState),
  };
}

/**
 * Applies a timed buff or status (`haste`, `frenzy`, `shield`, `stun`) to one
 * specific companion or to all active companions when `companionId` is omitted.
 * @param gameplay - Current gameplay state
 * @param buff - Timed buff payload to apply
 * @param companionId - Optional target companion id
 * @returns Updated gameplay state
 */
export function applyCompanionBuff(
  gameplay: GameplayState,
  buff: Omit<CompanionBuff, "remainingSeconds">,
  companionId?: string,
): GameplayState {
  return {
    ...gameplay,
    companions: gameplay.companions.map((comp) =>
      !companionId || comp.id === companionId
        ? applyBuffToCompanion(comp, buff)
        : comp,
    ),
  };
}
