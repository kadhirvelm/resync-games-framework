import type { WanderersDomainEvent } from "@resync-game-framework/api";
import {
  type CompanionCommandOrder,
  type CompanionCopySourceAction,
  type CompanionEchoAction,
  type CompanionLinkRef,
  type CompanionMimicAction,
  clampPossessions,
  cleanupCompanionReferences,
  computePackFocusCounts,
  createEchoAction,
  createMimicAction,
  createPossession,
  enqueueEchoAction,
  evaluateBreederSpawn,
  evaluateFusionPlan,
  evaluateMedicHeal,
  evaluateRebirthBurstHits,
  executeSacrificeBurst,
  MAX_ACTIVE_POSSESSIONS,
  MAX_BREEDER_OFFSPRING_PER_PARENT,
  MAX_BREEDER_OFFSPRING_TOTAL,
  MAX_COPIED_CASTS_PER_TICK,
  MAX_PENDING_COPIED_CASTS,
  type PossessionState,
  type RelationEnemyHit,
  type RelationHealEffect,
  resolveScavengerPickupClaims,
  type ScavengerPickupCandidate,
  type ScavengerPickupClaim,
  selectBodyguardCompanion,
  stepCarriedAura,
  stepCompanionEchoes,
  stepLinkBeams,
  stepPossessions,
} from "../../companionRelations";
import {
  applyCompanionEvolution,
  applyDamageToCompanion,
  type CompanionEnemyTarget,
  type CompanionInstance,
  type CompanionMeleeHit,
  type CompanionRangedSnapshot,
  createFusedCompanion,
  createTemporaryOffspring,
  executeCompanionCopiedAction,
  type PackFormation,
  stepCompanions,
} from "../../companions";
import type {
  PendingProjectileSpawn,
  PlayerProjectile,
} from "../../rangedProjectiles";
import type { GridPoint } from "../../wandererSimulation";
import type { PowerVisualCue, SeededRng } from "../types";

/** Player damage request that can be intercepted by a living `bodyguard`. */
export interface IncomingPlayerDamageEvent {
  amount: number;
  interceptRatio?: number;
  playerId: string;
}

/** Complete pure runtime sidecar managed by the B7 companion relationship step. */
export interface CompanionRelationRuntimeState {
  commands: CompanionCommandOrder[];
  echoes: CompanionEchoAction[];
  links: CompanionLinkRef[];
  nextId: number;
  possessions: PossessionState[];
  tick: number;
}

/** Input payload for one deterministic B7 companion relationship step. */
export interface CompanionRelationStepInput {
  /** Optional player aim direction for directional formations like `vanguard`. */
  aimDir?: GridPoint;
  /** Optional kill/XP awards credited to companions for `evolution`. */
  awardEvolutionProgress?: Readonly<Record<string, number>>;
  /** Optional breeder parent IDs requesting temporary mini-ally spawns this tick. */
  breederSpawnRequests?: readonly string[];
  companions: readonly CompanionInstance[];
  dtSeconds: number;
  enemies: readonly CompanionEnemyTarget[];
  /** Optional active pack formation controlling anchor placement. */
  formation?: PackFormation;
  /** Optional group of companion IDs requesting `fusion` this tick. */
  fusionMemberIds?: readonly string[];
  /** Optional incoming player damage events eligible for `bodyguard` intercept. */
  incomingPlayerDamage?: readonly IncomingPlayerDamageEvent[];
  /** Optional hard cap on total active companions (including breeder offspring). */
  maxTotalCompanions?: number;
  /** Optional world pickups available for deterministic `scavenger` claiming. */
  pickups?: readonly ScavengerPickupCandidate[];
  /** Optional player health info for `medic` and `carrier` heals. */
  playerHealthById?: Readonly<
    Record<string, { health: number; maxHealth: number }>
  >;
  playerPositions: Readonly<Record<string, GridPoint>>;
  /** Optional possession cast requests `{ enemyId, ownerCompanionId, durationSeconds? }`. */
  possessionRequests?: readonly {
    durationSeconds?: number;
    enemyId: string;
    ownerCompanionId: string;
  }[];
  primaryPlayerId?: string;
  resolveCollision?: (point: GridPoint) => GridPoint;
  rng: SeededRng;
  /** Optional companion ID requested for `sacrifice` this tick. */
  sacrificeCompanionId?: string;
  /** Original (non-copied) source actions eligible for `mimic` / `echo`. */
  sourceActions?: readonly CompanionCopySourceAction[];
  state: CompanionRelationRuntimeState;
  /** Optional monotonic elapsed seconds used by rotating formations like `orbit`. */
  timeSeconds?: number;
}

/** Complete deterministic output emitted by one B7 companion relationship step. */
export interface CompanionRelationStepResult {
  bodyguardResults: Array<{
    companionDamage: number;
    companionId: string | null;
    playerDamage: number;
    playerId: string;
  }>;
  companions: CompanionInstance[];
  domainEvents: WanderersDomainEvent[];
  droppedCopiedCasts: number;
  evolvedCompanionIds: string[];
  expiredCompanionIds: string[];
  expiredPossessionIds: string[];
  fusedCompanionId: string | null;
  meleeHits: CompanionMeleeHit[];
  pickupClaims: ScavengerPickupClaim[];
  playerDamageTaken: Record<string, number>;
  playerHeals: RelationHealEffect[];
  rangedSnapshots: CompanionRangedSnapshot[];
  rebirthCompanionIds: string[];
  relationHits: RelationEnemyHit[];
  removedRefs: {
    commands: number;
    links: number;
    possessions: number;
  };
  revivedCompanionIds: string[];
  sacrificedCompanionId: string | null;
  spawnedPending: PendingProjectileSpawn[];
  spawnedProjectiles: PlayerProjectile[];
  state: CompanionRelationRuntimeState;
  visualCues: PowerVisualCue[];
}

/** Creates an empty B7 companion relation runtime state. */
export function createInitialCompanionRelationState(
  nextId = 1,
): CompanionRelationRuntimeState {
  return {
    commands: [],
    echoes: [],
    links: [],
    nextId,
    possessions: [],
    tick: 0,
  };
}

/** Emits a structured `WanderersDomainEvent` inside a local tick buffer. */
function pushEvent(
  events: WanderersDomainEvent[],
  tick: number,
  nextIdRef: { value: number },
  kind: WanderersDomainEvent["kind"],
  actorId: string,
  extra?: Partial<WanderersDomainEvent>,
): void {
  const seq = nextIdRef.value;
  nextIdRef.value += 1;
  events.push({
    actorId,
    castId: `b7-${tick}-${seq}`,
    depth: 0,
    eventId: `ev-b7-${tick}-${seq}`,
    kind,
    origin: { x: 0, y: 0 },
    originEntityKind: "companion",
    seq,
    tags: [],
    team: "player",
    tick,
    ...extra,
  });
}

/** Appends a pure render cue descriptor. */
function pushCue(
  cues: PowerVisualCue[],
  nextIdRef: { value: number },
  cue: Omit<PowerVisualCue, "id">,
): void {
  const id = `cue-b7-${nextIdRef.value}`;
  nextIdRef.value += 1;
  cues.push({ ...cue, id });
}

/**
 * Steps all 15 companion relationship mechanics deterministically for one tick:
 * `mimic`, `echo`, `bodyguard`, `medic`, `scavenger`, `carrier`, `breeder`,
 * `fusion`, `sacrifice`, `rebirth`, `pack-tactics`, `link`, `command`,
 * `evolution`, and `possession`.
 *
 * Guarantees:
 * - Zero recursion on `mimic` / `echo` (copied actions are stamped `isCopied: true, copyDepth: 1`).
 * - Snapshot ownership, outgoing statuses, and stats survive delayed `echo` and ranged casts.
 * - Offspring and copied casts are strictly bounded.
 * - Simultaneous `scavenger` pickup claims assign at most one companion per pickup ID per tick.
 * - Obsolete `link`, `command`, and `possession` refs are removed whenever allies or enemies vanish.
 *
 * @param input - Tick state, world targets, requests, and seeded RNG
 * @returns Updated companions, relation state, combat hits/projectiles, claims, events, and cues
 */
export function stepCompanionRelations(
  input: CompanionRelationStepInput,
): CompanionRelationStepResult {
  const dt = Math.max(0, input.dtSeconds);
  const tick = input.state.tick + 1;
  const nextIdRef = { value: input.state.nextId };
  const primaryPlayerId =
    input.primaryPlayerId ??
    Object.keys(input.playerPositions).sort()[0] ??
    "player-1";
  const primaryPlayerPos = input.playerPositions[primaryPlayerId] ?? {
    x: 0,
    y: 0,
  };
  const livingPlayerIds = new Set(Object.keys(input.playerPositions));
  const livingEnemyIds = new Set(input.enemies.map((e) => e.id));

  let companions = input.companions.map((c) => ({ ...c }));
  let commands = [...input.state.commands];
  let links = [...input.state.links];
  let echoes = [...input.state.echoes];
  let possessions = [...input.state.possessions];

  const domainEvents: WanderersDomainEvent[] = [];
  const visualCues: PowerVisualCue[] = [];
  const meleeHits: CompanionMeleeHit[] = [];
  const relationHits: RelationEnemyHit[] = [];
  const playerHeals: RelationHealEffect[] = [];
  const spawnedProjectiles: PlayerProjectile[] = [];
  const spawnedPending: PendingProjectileSpawn[] = [];
  const rangedSnapshots: CompanionRangedSnapshot[] = [];
  const bodyguardResults: CompanionRelationStepResult["bodyguardResults"] = [];
  const playerDamageTaken: Record<string, number> = {};
  const evolvedCompanionIds: string[] = [];
  const rebirthCompanionIds: string[] = [];
  let droppedCopiedCasts = 0;
  let fusedCompanionId: string | null = null;
  let sacrificedCompanionId: string | null = null;
  const removedRefs = { commands: 0, links: 0, possessions: 0 };

  const recordCleanup = () => {
    const presentIds = new Set(companions.map((c) => c.id));
    const activeIds = new Set(
      companions
        .filter((c) => c.health > 0 && c.reviveRemainingSeconds <= 0)
        .map((c) => c.id),
    );
    const pruned = cleanupCompanionReferences(
      { commands, links, possessions },
      presentIds,
      activeIds,
      livingEnemyIds,
      livingPlayerIds,
    );
    commands = pruned.commands;
    links = pruned.links;
    possessions = pruned.possessions;
    removedRefs.commands += pruned.removedCommands;
    removedRefs.links += pruned.removedLinks;
    removedRefs.possessions += pruned.removedPossessions;
  };

  // 0. Prune obsolete refs up front in case enemies/allies disappeared between ticks
  recordCleanup();

  // 1. Bodyguard intercepts incoming player damage & applies real companion damage/downing
  for (const dmg of input.incomingPlayerDamage ?? []) {
    if (dmg.amount <= 0) continue;
    const pPos = input.playerPositions[dmg.playerId] ?? primaryPlayerPos;
    const guardId = selectBodyguardCompanion(pPos, companions.map(toRef));
    if (!guardId) {
      playerDamageTaken[dmg.playerId] =
        (playerDamageTaken[dmg.playerId] ?? 0) + dmg.amount;
      bodyguardResults.push({
        companionDamage: 0,
        companionId: null,
        playerDamage: dmg.amount,
        playerId: dmg.playerId,
      });
      continue;
    }
    const guardIdx = companions.findIndex((c) => c.id === guardId);
    const guard = companions[guardIdx];
    if (!guard) continue;
    const ratio = dmg.interceptRatio ?? 0.45;
    const redirected = Math.min(guard.health, Math.round(dmg.amount * ratio));
    const playerPart = Math.max(0, dmg.amount - redirected);
    const applied = applyDamageToCompanion(guard, redirected);
    companions[guardIdx] = applied.companion;
    playerDamageTaken[dmg.playerId] =
      (playerDamageTaken[dmg.playerId] ?? 0) + playerPart;
    bodyguardResults.push({
      companionDamage: applied.damageApplied,
      companionId: guard.id,
      playerDamage: playerPart,
      playerId: dmg.playerId,
    });
    pushEvent(domainEvents, tick, nextIdRef, "companion-action", guard.id, {
      amount: applied.damageApplied,
      tags: ["companion-relation:bodyguard"],
      targetId: dmg.playerId,
    });
    pushCue(visualCues, nextIdRef, {
      color: "#60a5fa",
      durationSeconds: 0.35,
      kind: "field-ring",
      label: "Bodyguard",
      layer: "status",
      origin: { ...guard.position },
      radius: 1.1,
      remainingSeconds: 0.35,
    });
    if (applied.downed) {
      pushEvent(domainEvents, tick, nextIdRef, "actor-downed", guard.id, {
        tags: applied.expired ? ["temporary-expired"] : ["companion-downed"],
      });
    }
  }

  // Drop temporary or non-reviving companions killed by bodyguard damage
  const expiredCompanionIds: string[] = [];
  companions = companions.filter((c) => {
    if (c.health <= 0 && c.reviveRemainingSeconds <= 0) {
      expiredCompanionIds.push(c.id);
      return false;
    }
    return true;
  });

  // 2. Fusion merges 2+ living non-temporary companions
  if (input.fusionMemberIds && input.fusionMemberIds.length >= 2) {
    const memberSet = new Set(input.fusionMemberIds);
    const members = companions.filter((c) => memberSet.has(c.id));
    const plan = evaluateFusionPlan(members.map(toRef));
    if (plan) {
      const fused = createFusedCompanion(
        members.filter((m) => plan.memberIds.includes(m.id)),
        plan,
        0,
        nextIdRef,
      );
      const consumed = new Set(plan.consumedIds);
      companions = [...companions.filter((c) => !consumed.has(c.id)), fused];
      fusedCompanionId = fused.id;
      pushEvent(domainEvents, tick, nextIdRef, "companion-action", fused.id, {
        tags: ["companion-relation:fusion"],
      });
      pushCue(visualCues, nextIdRef, {
        color: "#a855f7",
        durationSeconds: 0.5,
        kind: "aftershock-ring",
        label: "Fusion",
        layer: "cast",
        origin: { ...fused.position },
        radius: 2.2,
        remainingSeconds: 0.5,
      });
      recordCleanup();
    }
  }

  // 3. Sacrifice consumes a living companion for an AoE burst + player heal
  if (input.sacrificeCompanionId) {
    const target = companions.find((c) => c.id === input.sacrificeCompanionId);
    if (target) {
      const burst = executeSacrificeBurst(toRef(target), input.enemies);
      if (burst) {
        sacrificedCompanionId = burst.consumedCompanionId;
        relationHits.push(...burst.hits);
        playerHeals.push({
          amount: burst.healAmount,
          ownerCompanionId: target.id,
          relation: "sacrifice",
          targetId: target.ownerPlayerId ?? primaryPlayerId,
        });
        companions = companions.filter((c) => c.id !== target.id);
        pushEvent(
          domainEvents,
          tick,
          nextIdRef,
          "companion-action",
          target.id,
          {
            damage: burst.burstDamage,
            tags: ["companion-relation:sacrifice"],
          },
        );
        pushCue(visualCues, nextIdRef, {
          color: "#ef4444",
          durationSeconds: 0.5,
          kind: "aftershock-ring",
          label: "Sacrifice",
          layer: "hit",
          origin: { ...target.position },
          radius: 3.2,
          remainingSeconds: 0.5,
        });
        recordCleanup();
      }
    }
  }

  // 4. Evolution progress updates
  if (input.awardEvolutionProgress) {
    companions = companions.map((c) => {
      const delta = input.awardEvolutionProgress?.[c.id] ?? 0;
      if (delta <= 0 || !c.relations?.includes("evolution")) return c;
      const ev = applyCompanionEvolution(c, delta);
      if (ev.evolved) {
        evolvedCompanionIds.push(c.id);
        pushEvent(domainEvents, tick, nextIdRef, "companion-action", c.id, {
          tags: ["companion-relation:evolution", `stage-${ev.stage}`],
        });
        pushCue(visualCues, nextIdRef, {
          color: "#fbbf24",
          durationSeconds: 0.5,
          kind: "aftershock-ring",
          label: `Stage ${ev.stage}`,
          layer: "cast",
          origin: { ...c.position },
          radius: 1.8,
          remainingSeconds: 0.5,
        });
      }
      return ev.companion;
    });
  }

  // 5. Breeder spawns bounded temporary mini-allies (strictly respecting maxTotalCompanions when provided)
  for (const parentId of input.breederSpawnRequests ?? []) {
    if (
      input.maxTotalCompanions !== undefined &&
      companions.length >= Math.max(1, input.maxTotalCompanions)
    ) {
      pushEvent(domainEvents, tick, nextIdRef, "budget-exhausted", parentId, {
        tags: ["companion-relation:breeder", "pack-cap"],
      });
      continue;
    }
    const parent = companions.find((c) => c.id === parentId);
    if (!parent) continue;
    const check = evaluateBreederSpawn(toRef(parent), companions.map(toRef), {
      maxOffspringPerParent: MAX_BREEDER_OFFSPRING_PER_PARENT,
      maxOffspringTotal: MAX_BREEDER_OFFSPRING_TOTAL,
    });
    if (!check.allowed) {
      pushEvent(domainEvents, tick, nextIdRef, "budget-exhausted", parent.id, {
        tags: ["companion-relation:breeder", check.reason],
      });
      continue;
    }
    const offspring = createTemporaryOffspring(
      parent,
      check,
      companions.length,
      nextIdRef,
    );
    companions = [...companions, offspring];
    pushEvent(domainEvents, tick, nextIdRef, "companion-action", offspring.id, {
      tags: ["companion-relation:breeder"],
      targetId: parent.id,
    });
    pushCue(visualCues, nextIdRef, {
      color: "#84cc16",
      durationSeconds: 0.4,
      kind: "reaction-pop",
      label: "Spawn Mini",
      layer: "cast",
      origin: { ...offspring.position },
      radius: 0.9,
      remainingSeconds: 0.4,
    });
  }

  // 6. Compute pack-tactics focus counts & step core companion AI
  const targetAssignments: Record<string, string> = {};
  for (const cmd of commands) {
    if (cmd.kind === "focus-target") {
      targetAssignments[cmd.companionId] = cmd.enemyId;
    }
  }
  const activeCompanionIds = new Set(
    companions
      .filter((c) => c.health > 0 && c.reviveRemainingSeconds <= 0)
      .map((c) => c.id),
  );
  const packTacticsTargets = computePackFocusCounts(
    targetAssignments,
    activeCompanionIds,
  );

  const originalAttacksThisTick: CompanionCopySourceAction[] = [];
  const stepRes = stepCompanions(
    companions,
    input.enemies,
    primaryPlayerPos,
    dt,
    input.resolveCollision,
    nextIdRef,
    input.rng,
    {
      aimDir: input.aimDir,
      commandOrders: commands,
      formation: input.formation,
      onCompanionAttack: (record) => {
        originalAttacksThisTick.push({
          aimDir: record.aimDir,
          baseDamage: record.damage,
          copyDepth: 0,
          isCopied: false,
          kind: record.kind,
          origin: record.origin,
          ownerActorId: record.companionId,
          ownerPlayerId: record.ownerPlayerId,
          sourceActionId: record.sourceActionId,
          statuses: record.statuses,
        });
      },
      ownerPlayerId: primaryPlayerId,
      packTacticsTargets,
      timeSeconds: input.timeSeconds,
    },
  );
  companions = stepRes.nextCompanions;
  expiredCompanionIds.push(...stepRes.expiredCompanionIds);
  meleeHits.push(...stepRes.meleeHits);
  spawnedProjectiles.push(...stepRes.spawnedProjectiles);
  spawnedPending.push(...stepRes.spawnedPending);
  rangedSnapshots.push(...stepRes.spawnedRangedSnapshots);

  // 7. Rebirth bursts for newly revived companions holding `rebirth`
  for (const revivedId of stepRes.revivedCompanionIds) {
    const comp = companions.find((c) => c.id === revivedId);
    if (!comp) continue;
    pushEvent(domainEvents, tick, nextIdRef, "actor-revived", comp.id, {
      tags: ["companion-revived"],
    });
    if (comp.relations?.includes("rebirth")) {
      rebirthCompanionIds.push(comp.id);
      const burst = evaluateRebirthBurstHits(toRef(comp), input.enemies);
      relationHits.push(...burst.hits);
      playerHeals.push({
        amount: burst.healAmount,
        ownerCompanionId: comp.id,
        relation: "rebirth",
        targetId: comp.ownerPlayerId ?? primaryPlayerId,
      });
      pushEvent(domainEvents, tick, nextIdRef, "companion-action", comp.id, {
        damage: burst.damage,
        tags: ["companion-relation:rebirth"],
      });
      pushCue(visualCues, nextIdRef, {
        color: "#f97316",
        durationSeconds: 0.5,
        kind: "aftershock-ring",
        label: "Rebirth",
        layer: "hit",
        origin: { ...comp.position },
        radius: burst.radius,
        remainingSeconds: 0.5,
      });
    }
  }

  // 8. Medic heals lowest HP-ratio living ally
  const medicCandidates = [
    ...companions.map((c) => ({
      health: c.health,
      id: c.id,
      maxHealth: c.stats.maxHealth,
      position: c.position,
    })),
    ...Object.entries(input.playerHealthById ?? {}).map(([id, vitals]) => ({
      health: vitals.health,
      id,
      maxHealth: vitals.maxHealth,
      position: input.playerPositions[id] ?? primaryPlayerPos,
    })),
  ];
  for (const comp of companions) {
    if (!comp.relations?.includes("medic")) continue;
    const heal = evaluateMedicHeal(toRef(comp), medicCandidates);
    if (!heal) continue;
    const allyIdx = companions.findIndex((c) => c.id === heal.targetId);
    if (allyIdx !== -1) {
      const ally = companions[allyIdx];
      if (ally) {
        companions[allyIdx] = {
          ...ally,
          health: Math.min(ally.stats.maxHealth, ally.health + heal.amount),
        };
      }
    } else {
      playerHeals.push(heal);
    }
    pushEvent(domainEvents, tick, nextIdRef, "actor-healed", comp.id, {
      amount: heal.amount,
      tags: ["companion-relation:medic"],
      targetId: heal.targetId,
    });
  }

  // 9. Scavenger deterministic simultaneous pickup claims
  const pickupClaims =
    input.pickups && input.pickups.length > 0
      ? resolveScavengerPickupClaims(companions.map(toRef), input.pickups)
          .claims
      : [];
  for (const claim of pickupClaims) {
    pushEvent(
      domainEvents,
      tick,
      nextIdRef,
      "companion-action",
      claim.companionId,
      {
        tags: ["companion-relation:scavenger"],
        targetId: claim.pickupId,
      },
    );
  }

  // 10. Carrier aura pulses
  companions = companions.map((c) => {
    if (!c.carriedAura || !c.relations?.includes("carrier")) return c;
    const res = stepCarriedAura(toRef(c), input.enemies, medicCandidates, dt);
    if (res.pulsed) {
      relationHits.push(...res.enemyHits);
      for (const heal of res.heals) {
        playerHeals.push(heal);
      }
      pushCue(visualCues, nextIdRef, {
        color: "#22d3ee",
        durationSeconds: 0.35,
        kind: "field-ring",
        label: "Carrier Aura",
        layer: "travel",
        origin: { ...c.position },
        radius: c.carriedAura.radius,
        remainingSeconds: 0.35,
      });
    }
    return { ...c, carriedAura: res.aura };
  });

  // 11. Link beam segment hits
  const linkStep = stepLinkBeams(
    links,
    input.playerPositions,
    companions.map(toRef),
    input.enemies,
    dt,
  );
  links = linkStep.links;
  relationHits.push(...linkStep.hits);
  for (const hit of linkStep.hits) {
    pushEvent(
      domainEvents,
      tick,
      nextIdRef,
      "damage-dealt",
      hit.ownerCompanionId,
      {
        damage: hit.damage,
        tags: ["companion-relation:link"],
        targetId: hit.enemyId,
      },
    );
  }

  // 12. Step delayed echoes & execute ready echoes (strictly bounded & non-recursive)
  let copiedBudget = MAX_COPIED_CASTS_PER_TICK;
  const echoStep = stepCompanionEchoes(echoes, dt);
  echoes = echoStep.remaining;

  const executeCopied = (
    action: CompanionMimicAction | CompanionEchoAction,
    tag: string,
  ) => {
    if (copiedBudget <= 0) {
      droppedCopiedCasts += 1;
      pushEvent(
        domainEvents,
        tick,
        nextIdRef,
        "budget-exhausted",
        action.ownerCompanionId ?? primaryPlayerId,
        { tags: [tag] },
      );
      return;
    }
    copiedBudget -= 1;
    const exec = executeCompanionCopiedAction(
      action,
      input.enemies,
      nextIdRef,
      input.rng,
    );
    meleeHits.push(...exec.meleeHits);
    spawnedProjectiles.push(...exec.spawnedProjectiles);
    spawnedPending.push(...exec.spawnedPending);
    rangedSnapshots.push(...exec.rangedSnapshots);
    pushEvent(
      domainEvents,
      tick,
      nextIdRef,
      "companion-action",
      action.ownerCompanionId ?? primaryPlayerId,
      { tags: [tag, "non-recursive"] },
    );
  };

  for (const readyEcho of echoStep.ready) {
    executeCopied(readyEcho, "companion-relation:echo");
  }

  // 13. Enqueue new mimic & echo actions from original (non-copied) source actions ONLY
  const copySources = [
    ...(input.sourceActions ?? []),
    ...originalAttacksThisTick,
  ];
  for (const source of copySources) {
    if (source.isCopied || (source.copyDepth ?? 0) >= 1) {
      // Strictly reject recursive mimic/echo attempts
      continue;
    }
    for (const comp of companions) {
      if (comp.id === source.ownerActorId) continue;
      if (comp.relations?.includes("mimic")) {
        const mimic = createMimicAction(source, toRef(comp));
        if (mimic) {
          executeCopied(mimic, "companion-relation:mimic");
        }
      }
      if (comp.relations?.includes("echo")) {
        const echo = createEchoAction(source, toRef(comp));
        if (echo) {
          const enq = enqueueEchoAction(echoes, echo, MAX_PENDING_COPIED_CASTS);
          echoes = enq.queue;
          if (!enq.accepted) {
            droppedCopiedCasts += 1;
            pushEvent(
              domainEvents,
              tick,
              nextIdRef,
              "budget-exhausted",
              comp.id,
              {
                tags: [
                  "companion-relation:echo",
                  enq.droppedReason ?? "capped",
                ],
              },
            );
          }
        }
      }
    }
  }

  // 14. Possessions: add requests, clamp cap, step timers
  for (const req of input.possessionRequests ?? []) {
    if (!livingEnemyIds.has(req.enemyId)) continue;
    const owner = companions.find((c) => c.id === req.ownerCompanionId);
    if (!owner || owner.health <= 0 || owner.reviveRemainingSeconds > 0) {
      continue;
    }
    possessions.push(
      createPossession(
        req.enemyId,
        owner.id,
        req.durationSeconds,
        owner.ownerPlayerId ?? primaryPlayerId,
      ),
    );
  }
  const clamped = clampPossessions(possessions, MAX_ACTIVE_POSSESSIONS);
  const posStep = stepPossessions(clamped.active, dt);
  possessions = posStep.active;
  const expiredPossessionIds = [...clamped.droppedIds, ...posStep.expiredIds];

  // 15. Final obsolete reference cleanup after expirations/removals
  recordCleanup();

  return {
    bodyguardResults,
    companions,
    domainEvents,
    droppedCopiedCasts,
    evolvedCompanionIds,
    expiredCompanionIds,
    expiredPossessionIds,
    fusedCompanionId,
    meleeHits,
    pickupClaims,
    playerDamageTaken,
    playerHeals,
    rangedSnapshots,
    rebirthCompanionIds,
    relationHits,
    removedRefs,
    revivedCompanionIds: stepRes.revivedCompanionIds,
    sacrificedCompanionId,
    spawnedPending,
    spawnedProjectiles,
    state: {
      commands,
      echoes,
      links,
      nextId: nextIdRef.value,
      possessions,
      tick,
    },
    visualCues,
  };
}

/** Projects a live `CompanionInstance` to the lightweight `RelationCompanionRef` view. */
function toRef(c: CompanionInstance) {
  return {
    affinity: c.affinity,
    attackDamage: c.stats.attackDamage,
    attackRange: c.stats.attackRange,
    buffs: c.buffs,
    carriedAura: c.carriedAura,
    critChance: c.stats.critChance,
    critMultiplier: c.stats.critMultiplier,
    evolutionProgress: c.evolutionProgress,
    evolutionStage: c.evolutionStage,
    health: c.health,
    id: c.id,
    isTemporary: c.isTemporary,
    maxHealth: c.stats.maxHealth,
    ownerPlayerId: c.ownerPlayerId,
    parentCompanionId: c.parentCompanionId,
    position: c.position,
    rangedModifiers: c.rangedModifiers,
    relations: c.relations,
    reviveRemainingSeconds: c.reviveRemainingSeconds,
    statusEffects: c.statusEffects,
  };
}
