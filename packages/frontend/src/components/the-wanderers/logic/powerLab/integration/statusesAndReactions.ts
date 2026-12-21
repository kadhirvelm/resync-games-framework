import type { PowerEffectNode } from "@resync-game-framework/api";
import type { EnemyInstance } from "../../gameplayLoop";
import {
  type ActiveExtendedStatus,
  applyExtendedStatus,
  type ExtendedStatusId,
  evaluateReaction,
  type InfectionSpreadTarget,
  type LinkedDamageNode,
  resolveInfectionSpread,
  resolveLinkedDamageChain,
  resolveVulnerabilityConsumption,
  STATUS_CATALOG,
  type VulnerabilityHitKind,
} from "../../statusReactions";
import type {
  ReactionPeerSnapshot,
  ReactionResolutionContext,
  ResolvedReactionEffect,
} from "../statuses/reactions";

type ReactionResolverFn = (ctx: ReactionResolutionContext) => {
  effects: ResolvedReactionEffect[];
  remainingStatuses: ActiveExtendedStatus[];
};

let activeReactionResolver: ReactionResolverFn | null = null;

/**
 * Registers the Wave B3 `resolveReactionGameplayOutcomes` engine without
 * introducing a circular ESM import back into `dispatcher.ts`.
 */
export function registerReactionResolver(fn: ReactionResolverFn): void {
  activeReactionResolver = fn;
}

import type {
  ArenaRulesState,
  CompiledPowerStatusSpec,
  PowerLabEnemyRuntime,
} from "../types";

/**
 * Extracts authored status metadata from a `PowerEffectNode` so duration,
 * magnitude, stacks, source metadata, and linkedGroupId survive compilation.
 *
 * @param node - Authored effect node whose `featureId` starts with `status:`
 * @param statusId - Parsed `ExtendedStatusId`
 * @returns Full `CompiledPowerStatusSpec` preserving authored parameters
 */
export function extractStatusSpecFromNode(
  node: PowerEffectNode,
  statusId: ExtendedStatusId,
): CompiledPowerStatusSpec {
  const durationFromSpec =
    node.duration?.kind === "seconds" ? node.duration.seconds : undefined;
  const durationSeconds =
    typeof node.params.durationSeconds === "number" &&
    Number.isFinite(node.params.durationSeconds)
      ? node.params.durationSeconds
      : durationFromSpec;
  const magnitude =
    typeof node.params.magnitude === "number" &&
    Number.isFinite(node.params.magnitude)
      ? node.params.magnitude
      : undefined;
  const stacks =
    typeof node.params.stacks === "number" &&
    Number.isFinite(node.params.stacks)
      ? Math.max(1, Math.floor(node.params.stacks))
      : undefined;
  const linkedGroupId =
    typeof node.params.linkedGroupId === "string" &&
    node.params.linkedGroupId.length > 0
      ? node.params.linkedGroupId
      : undefined;
  const sourceActorId =
    typeof node.params.sourceActorId === "string" &&
    node.params.sourceActorId.length > 0
      ? node.params.sourceActorId
      : undefined;
  return {
    durationSeconds,
    id: statusId,
    linkedGroupId,
    magnitude,
    sourceActorId,
    stacks,
  };
}

/**
 * Checks whether an enemy is immune to `statusId` under active `arenaRules`.
 * @param arenaRules - Optional Arena rules override
 * @param statusId - Status about to be applied
 * @returns True if status application must be skipped
 */
export function isStatusImmuneByArenaRules(
  arenaRules: ArenaRulesState | undefined,
  statusId: ExtendedStatusId,
): boolean {
  if (!arenaRules || arenaRules.statusImmunities.length === 0) return false;
  return arenaRules.statusImmunities.includes(statusId);
}

/**
 * Applies clamped `[0, 1]` damage resistance from `arenaRules` to raw damage.
 * @param rawDamage - Pre-resistance damage
 * @param arenaRules - Optional Arena rules override
 * @returns Mitigated damage (>= 0; `0` only if resistance is exactly `1` and raw > 0)
 */
export function applyArenaDamageResistance(
  rawDamage: number,
  arenaRules: ArenaRulesState | undefined,
): number {
  if (!arenaRules || !Number.isFinite(arenaRules.damageResistance)) {
    return rawDamage;
  }
  const clamped = Math.min(1, Math.max(0, arenaRules.damageResistance));
  if (clamped <= 0) return rawDamage;
  if (clamped >= 1) return 0;
  return Math.max(1, Math.round(rawDamage * (1 - clamped)));
}

/**
 * Mirrors legacy-applied `EnemyInstance` statuses (basic attacks, auras,
 * ground hazards, companions) into `PowerLabEnemyRuntime.extendedStatuses`
 * when not already tracked so Power Lab follow-ups react with them seamlessly.
 *
 * @param enemy - Current `EnemyInstance`
 * @param existing - Current authoritative `ActiveExtendedStatus[]`
 * @returns Merged `ActiveExtendedStatus[]` including untracked legacy timers
 */
export function seedLegacyStatusesIntoRuntime(
  enemy: EnemyInstance,
  existing: readonly ActiveExtendedStatus[],
): ActiveExtendedStatus[] {
  let working = [...existing];
  const hasId = (id: ExtendedStatusId) =>
    working.some((s) => s.id === id && s.remainingSeconds > 0);

  if (enemy.burnRemainingSeconds > 0 && !hasId("burn")) {
    working = applyExtendedStatus(working, "burn", {
      durationSeconds: enemy.burnRemainingSeconds,
      magnitude:
        enemy.burnDamagePerSecond > 0
          ? enemy.burnDamagePerSecond
          : STATUS_CATALOG.burn.defaultMagnitude,
      stacks: 1,
    });
  }
  if (enemy.chillRemainingSeconds > 0 && !hasId("chill")) {
    working = applyExtendedStatus(working, "chill", {
      durationSeconds: enemy.chillRemainingSeconds,
    });
  }
  if (enemy.bleedRemainingSeconds > 0 && !hasId("bleed")) {
    working = applyExtendedStatus(working, "bleed", {
      durationSeconds: enemy.bleedRemainingSeconds,
      magnitude:
        enemy.bleedDamagePerSecond > 0
          ? enemy.bleedDamagePerSecond
          : STATUS_CATALOG.bleed.defaultMagnitude,
      stacks: 1,
    });
  }
  if (enemy.poisonRemainingSeconds > 0 && !hasId("poison")) {
    working = applyExtendedStatus(working, "poison", {
      durationSeconds: enemy.poisonRemainingSeconds,
      magnitude:
        enemy.poisonDamagePerSecond > 0
          ? enemy.poisonDamagePerSecond
          : STATUS_CATALOG.poison.defaultMagnitude,
      stacks: Math.max(1, enemy.poisonStacks),
    });
  }
  if (enemy.stunRemainingSeconds > 0 && !hasId("stun")) {
    const hasFreezeLike =
      hasId("freeze") || hasId("petrified") || hasId("suspension");
    if (!hasFreezeLike) {
      working = applyExtendedStatus(working, "stun", {
        durationSeconds: enemy.stunRemainingSeconds,
      });
    }
  }
  if (enemy.confusionRemainingSeconds > 0 && !hasId("confusion")) {
    working = applyExtendedStatus(working, "confusion", {
      durationSeconds: enemy.confusionRemainingSeconds,
    });
  }

  return working;
}

/**
 * Synchronizes legacy `EnemyInstance` status fields strictly from authoritative
 * `ActiveExtendedStatus[]`:
 * - Consumed statuses immediately drop to `0` so they stop ticking/slowing.
 * - Multi-stack `burn` and `bleed` scale DPS by `stacks`.
 * - Multi-stack `poison` preserves both per-stack DPS and `poisonStacks`.
 *
 * @param enemy - Enemy to update
 * @param statuses - Authoritative active statuses
 * @returns Updated `EnemyInstance`
 */
export function syncLegacyStatusesFromAuthoritative(
  enemy: EnemyInstance,
  statuses: readonly ActiveExtendedStatus[],
): EnemyInstance {
  let burnRem = 0;
  let burnDps = 0;
  let chillRem = 0;
  let bleedRem = 0;
  let bleedDps = 0;
  let poisonRem = 0;
  let poisonDps = 0;
  let poisonStacks = 0;
  let stunRem = 0;
  let confusionRem = 0;
  let telegraphRem = enemy.telegraphRemainingSeconds;
  let telegraphTarget = enemy.telegraphTarget;

  for (const s of statuses) {
    if (s.remainingSeconds <= 0) continue;
    const stackCount = Math.max(1, s.stacks);
    if (s.id === "burn") {
      burnRem = Math.max(burnRem, s.remainingSeconds);
      burnDps = Math.max(burnDps, s.magnitude * stackCount);
    } else if (s.id === "chill") {
      chillRem = Math.max(chillRem, s.remainingSeconds);
    } else if (s.id === "bleed") {
      bleedRem = Math.max(bleedRem, s.remainingSeconds);
      bleedDps = Math.max(bleedDps, s.magnitude * stackCount);
    } else if (s.id === "poison") {
      poisonRem = Math.max(poisonRem, s.remainingSeconds);
      poisonDps = Math.max(poisonDps, s.magnitude);
      poisonStacks = Math.max(poisonStacks, stackCount);
    } else if (s.id === "confusion") {
      confusionRem = Math.max(confusionRem, s.remainingSeconds);
      telegraphRem = 0;
      telegraphTarget = null;
    } else if (
      s.id === "stun" ||
      s.id === "freeze" ||
      s.id === "petrified" ||
      s.id === "suspension"
    ) {
      stunRem = Math.max(stunRem, s.remainingSeconds);
      telegraphRem = 0;
      telegraphTarget = null;
    }
  }

  return {
    ...enemy,
    bleedDamagePerSecond: bleedDps,
    bleedRemainingSeconds: bleedRem,
    burnDamagePerSecond: burnDps,
    burnRemainingSeconds: burnRem,
    chillRemainingSeconds: chillRem,
    confusionRemainingSeconds: confusionRem,
    poisonDamagePerSecond: poisonDps,
    poisonRemainingSeconds: poisonRem,
    poisonStacks,
    stunRemainingSeconds: stunRem,
    telegraphRemainingSeconds: telegraphRem,
    telegraphTarget,
  };
}

/**
 * Resolves all 12 elemental reactions on a hit target via Wave B3's
 * `resolveReactionGameplayOutcomes`, returning concrete burst, chain, spread,
 * knockback/pull, and mark-detonation outcomes.
 */
export function resolveHitReactions(
  target: EnemyInstance,
  currentStatuses: readonly ActiveExtendedStatus[],
  incoming:
    | ExtendedStatusId
    | "crit"
    | "heavy-melee"
    | "knockback"
    | "projectile",
  incomingDamage: number,
  knockbackDir: { x: number; y: number },
  allEnemies: readonly EnemyInstance[],
  enemyRuntime: Readonly<Record<string, PowerLabEnemyRuntime>>,
): {
  effects: ResolvedReactionEffect[];
  remainingStatuses: ActiveExtendedStatus[];
} {
  const nearbyPeers: ReactionPeerSnapshot[] = allEnemies
    .filter((peer) => peer.id !== target.id && peer.health > 0)
    .map((peer) => ({
      health: peer.health,
      id: peer.id,
      position: peer.position,
      statuses: seedLegacyStatusesIntoRuntime(
        peer,
        enemyRuntime[peer.id]?.extendedStatuses ?? [],
      ),
    }));

  const ctx: ReactionResolutionContext = {
    baseAttack: Math.max(1, incomingDamage),
    incoming,
    incomingDamage: Math.max(1, incomingDamage),
    knockbackDir,
    marks: target.marks,
    nearbyPeers,
    origin: target.position,
    statuses: currentStatuses,
    targetId: target.id,
  };
  if (activeReactionResolver) {
    return activeReactionResolver(ctx);
  }
  const fallback = evaluateReaction(
    currentStatuses,
    incoming,
    target.marks.length > 0,
  );
  return {
    effects: fallback.map((rx) => ({
      bleedTickMultiplier: 1,
      burstDamage: 0,
      chainTargets: [],
      consumedIds: [...rx.consumedIds],
      consumedMarkStacks: 0,
      fleeSpeedMultiplier: 1,
      grantStatus: rx.grantStatus,
      knockbackImpulse: { x: 0, y: 0 },
      launchAsProjectile: false,
      launchDistance: 0,
      reactionId: rx.reaction.id,
      splashRadius: 0,
      spreadTargets: [],
      trappedProjectileIds: [],
    })),
    remainingStatuses: [...currentStatuses],
  };
}

/**
 * Resolves vulnerability status consumption (`exposed`, `brittle`)
 * and returns the bonus damage multiplier, consumed IDs, and remaining statuses.
 */
export function applyVulnerabilityConsumption(
  statuses: readonly ActiveExtendedStatus[],
  hitKind: VulnerabilityHitKind = "physical",
): {
  consumedIds: ExtendedStatusId[];
  damageMultiplier: number;
  statuses: ActiveExtendedStatus[];
} {
  const res = resolveVulnerabilityConsumption(statuses, hitKind);
  return {
    consumedIds: res.consumedIds,
    damageMultiplier: res.totalDamageMultiplier,
    statuses: res.nextStatuses,
  };
}

/**
 * Propagates damage across `linked` enemies sharing the same `linkedGroupId`
 * without cycles, strictly bounded by `maxDepth` (`<= 3` from tick budgets).
 */
export function computeLinkedDamageTargets(
  rootEnemyId: string,
  rawDamage: number,
  allEnemies: readonly EnemyInstance[],
  enemyRuntime: Readonly<Record<string, PowerLabEnemyRuntime>>,
  maxDepth: number,
): Array<{ damage: number; depth: number; enemyId: string; fromId: string }> {
  const rootRt = enemyRuntime[rootEnemyId];
  const rootLinked = rootRt?.extendedStatuses.find(
    (s) => s.id === "linked" && s.remainingSeconds > 0,
  );
  if (!rootLinked) return [];
  const groupId = rootLinked.linkedGroupId ?? "default";

  const groupEnemies = allEnemies.filter((enemy) => {
    if (enemy.health <= 0) return false;
    const rt = enemyRuntime[enemy.id];
    const link = rt?.extendedStatuses.find(
      (s) => s.id === "linked" && s.remainingSeconds > 0,
    );
    return Boolean(link && (link.linkedGroupId ?? "default") === groupId);
  });

  if (groupEnemies.length < 2) return [];

  const nodes: LinkedDamageNode[] = groupEnemies.map((enemy) => {
    const link = enemyRuntime[enemy.id]?.extendedStatuses.find(
      (s) => s.id === "linked" && s.remainingSeconds > 0,
    );
    const ratio = link ? Math.min(0.9, Math.max(0.05, link.magnitude)) : 0.35;
    return {
      id: enemy.id,
      peers: groupEnemies
        .filter((peer) => peer.id !== enemy.id)
        .sort((a, b) => a.id.localeCompare(b.id))
        .map((peer) => ({ id: peer.id, shareRatio: ratio })),
    };
  });

  return resolveLinkedDamageChain(
    rootEnemyId,
    rawDamage,
    nodes,
    Math.max(1, Math.min(3, maxDepth)),
  );
}

/**
 * Computes nearby alive peers inheriting `infection` when an infected enemy dies.
 */
export function computeInfectionSpreadOnDeath(
  deadEnemy: EnemyInstance,
  deadStatuses: readonly ActiveExtendedStatus[],
  allEnemies: readonly EnemyInstance[],
): InfectionSpreadTarget[] {
  return resolveInfectionSpread(
    {
      id: deadEnemy.id,
      position: deadEnemy.position,
      statuses: deadStatuses,
    },
    allEnemies.map((e) => ({
      health: e.health,
      id: e.id,
      position: e.position,
    })),
  );
}
