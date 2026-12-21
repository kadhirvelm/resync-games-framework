import {
  countTotalMarkStacks,
  detonateMarksOnList,
  type EnemyMark,
} from "../../marks";
import {
  type ActiveExtendedStatus,
  ELEMENTAL_REACTIONS,
  type ElementalReactionId,
  type ExtendedStatusId,
  type ReactionTriggerEvent,
  STATUS_CATALOG,
} from "../../statusReactions";
import type { GridPoint } from "../../wandererSimulation";
import {
  CONDUCT_JUMP_RADIUS,
  CONDUCT_SECONDARY_DAMAGE_RATIO,
} from "../dispatcher";

/** Detailed execution specification for one elemental reaction. */
export interface ReactionRuleSpec {
  baseBurstDamage: number;
  consumePrimary: boolean;
  consumeSecondary: boolean;
  grantStatus?: ExtendedStatusId;
  grantStatusDurationSeconds?: number;
  id: ElementalReactionId;
  knockbackDistance: number;
  priority: number;
  requiresEvent?: ReactionTriggerEvent;
  requiresMarks: boolean;
  secondaryDamageRatio: number;
  splashRadius: number;
  spreadStatus?: ExtendedStatusId;
  stackScalingPerStack: number;
  symmetric: boolean;
}

/** Concrete gameplay specifications for all 12 elemental reactions. */
export const ELEMENTAL_REACTION_SPECS: Record<
  ElementalReactionId,
  ReactionRuleSpec
> = {
  combust: {
    baseBurstDamage: 14,
    consumePrimary: true,
    consumeSecondary: false,
    id: "combust",
    knockbackDistance: 0.75,
    priority: 90,
    requiresMarks: false,
    secondaryDamageRatio: 0.85,
    splashRadius: 2.8,
    stackScalingPerStack: 0.45,
    symmetric: true,
  },
  conduct: {
    baseBurstDamage: 10,
    consumePrimary: false,
    consumeSecondary: true,
    id: "conduct",
    knockbackDistance: 0.35,
    priority: 105,
    requiresMarks: false,
    secondaryDamageRatio: CONDUCT_SECONDARY_DAMAGE_RATIO,
    splashRadius: CONDUCT_JUMP_RADIUS,
    stackScalingPerStack: 0.25,
    symmetric: true,
  },
  demolition: {
    baseBurstDamage: 24,
    consumePrimary: true,
    consumeSecondary: false,
    id: "demolition",
    knockbackDistance: 4.5,
    priority: 115,
    requiresEvent: "knockback",
    requiresMarks: false,
    secondaryDamageRatio: 1.0,
    splashRadius: 2.4,
    stackScalingPerStack: 0.2,
    symmetric: false,
  },
  freeze: {
    baseBurstDamage: 0,
    consumePrimary: true,
    consumeSecondary: true,
    grantStatus: "freeze",
    grantStatusDurationSeconds: STATUS_CATALOG.freeze.defaultDurationSeconds,
    id: "freeze",
    knockbackDistance: 0,
    priority: 110,
    requiresMarks: false,
    secondaryDamageRatio: 0,
    splashRadius: 0,
    stackScalingPerStack: 0.15,
    symmetric: true,
  },
  ignite: {
    baseBurstDamage: 18,
    consumePrimary: true,
    consumeSecondary: false,
    id: "ignite",
    knockbackDistance: 0.6,
    priority: 95,
    requiresMarks: false,
    secondaryDamageRatio: 0.8,
    splashRadius: 3.2,
    spreadStatus: "burn",
    stackScalingPerStack: 0.35,
    symmetric: true,
  },
  overload: {
    baseBurstDamage: 16,
    consumePrimary: true,
    consumeSecondary: false,
    id: "overload",
    knockbackDistance: 2.0,
    priority: 100,
    requiresMarks: false,
    secondaryDamageRatio: 0.9,
    splashRadius: 2.9,
    stackScalingPerStack: 0.3,
    symmetric: true,
  },
  panic: {
    baseBurstDamage: 0,
    consumePrimary: false,
    consumeSecondary: false,
    id: "panic",
    knockbackDistance: 0,
    priority: 70,
    requiresMarks: false,
    secondaryDamageRatio: 0,
    splashRadius: 0,
    stackScalingPerStack: 0.25,
    symmetric: true,
  },
  rupture: {
    baseBurstDamage: 12,
    consumePrimary: true,
    consumeSecondary: false,
    id: "rupture",
    knockbackDistance: 0.5,
    priority: 80,
    requiresEvent: "crit",
    requiresMarks: true,
    secondaryDamageRatio: 0,
    splashRadius: 0,
    stackScalingPerStack: 0.5,
    symmetric: false,
  },
  shatter: {
    baseBurstDamage: 26,
    consumePrimary: true,
    consumeSecondary: false,
    id: "shatter",
    knockbackDistance: 1.4,
    priority: 120,
    requiresEvent: "heavy-melee",
    requiresMarks: false,
    secondaryDamageRatio: 0.65,
    splashRadius: 2.6,
    stackScalingPerStack: 0.3,
    symmetric: false,
  },
  singularity: {
    baseBurstDamage: 8,
    consumePrimary: false,
    consumeSecondary: false,
    id: "singularity",
    knockbackDistance: -1.5,
    priority: 65,
    requiresEvent: "projectile",
    requiresMarks: false,
    secondaryDamageRatio: 0.7,
    splashRadius: 3.4,
    stackScalingPerStack: 0.2,
    symmetric: false,
  },
  steam: {
    baseBurstDamage: 8,
    consumePrimary: true,
    consumeSecondary: true,
    id: "steam",
    knockbackDistance: 0.25,
    priority: 85,
    requiresMarks: false,
    secondaryDamageRatio: 0.35,
    splashRadius: 3.0,
    spreadStatus: "blind",
    stackScalingPerStack: 0.15,
    symmetric: true,
  },
  wildfire: {
    baseBurstDamage: 6,
    consumePrimary: false,
    consumeSecondary: false,
    id: "wildfire",
    knockbackDistance: 0,
    priority: 75,
    requiresMarks: false,
    secondaryDamageRatio: 0.5,
    splashRadius: 3.0,
    spreadStatus: "burn",
    stackScalingPerStack: 0.25,
    symmetric: true,
  },
};

/** Result entry matching `StatusLaneExtension.evaluateReactionChain`. */
export interface ReactionChainEntry {
  consumedIds: ExtendedStatusId[];
  grantStatus?: ExtendedStatusId;
  reactionId: ElementalReactionId;
  secondaryDamageRatio: number;
  splashRadius: number;
}

/**
 * Evaluates simultaneous reaction matches in descending priority order while
 * enforcing consumption order so a higher-priority reaction that consumes a
 * status prevents lower-priority reactions from reusing that consumed status.
 * @param statuses - Existing active statuses on the target
 * @param incoming - Incoming status id, `"mark"`, or combat event
 * @param hasMarks - Whether the target currently carries marks
 * @returns Ordered reaction chain entries
 */
export function evaluateReactionChain(
  statuses: readonly ActiveExtendedStatus[],
  incoming: ExtendedStatusId | string,
  hasMarks: boolean,
): ReactionChainEntry[] {
  const availableIds = new Set<string>(
    statuses
      .filter((s) => s.remainingSeconds > 0 && s.stacks > 0)
      .map((s) => s.id),
  );
  const stackById = new Map<ExtendedStatusId, number>();
  for (const s of statuses) {
    if (s.remainingSeconds > 0 && s.stacks > 0) {
      stackById.set(s.id, Math.max(stackById.get(s.id) ?? 0, s.stacks));
    }
  }
  let incomingAvailable = incoming in STATUS_CATALOG;

  const sortedDefs = [...ELEMENTAL_REACTIONS].sort(
    (a, b) => b.priority - a.priority,
  );
  const results: ReactionChainEntry[] = [];

  for (const def of sortedDefs) {
    const spec = ELEMENTAL_REACTION_SPECS[def.id];
    const hasPrimary =
      def.primary === "mark" ? hasMarks : availableIds.has(def.primary);
    const matchesSecond =
      def.secondary === incoming &&
      (def.secondary in STATUS_CATALOG ? incomingAvailable : true);
    const matchesFirstAsIncoming =
      def.symmetric &&
      def.primary !== "mark" &&
      def.primary === incoming &&
      incomingAvailable &&
      availableIds.has(def.secondary as ExtendedStatusId);

    if (!((hasPrimary && matchesSecond) || matchesFirstAsIncoming)) {
      continue;
    }

    const consumedIds: ExtendedStatusId[] = [];
    if (spec.consumePrimary && def.primary !== "mark") {
      consumedIds.push(def.primary);
      if (def.primary === incoming) incomingAvailable = false;
      else availableIds.delete(def.primary);
    }
    if (spec.consumeSecondary && def.secondary in STATUS_CATALOG) {
      const secId = def.secondary as ExtendedStatusId;
      consumedIds.push(secId);
      if (secId === incoming) incomingAvailable = false;
      else availableIds.delete(secId);
    }

    // Scale secondary ratio gently with primary/secondary stack counts
    const primStacks =
      def.primary !== "mark" ? (stackById.get(def.primary) ?? 1) : 1;
    const secStacks =
      def.secondary in STATUS_CATALOG
        ? (stackById.get(def.secondary as ExtendedStatusId) ?? 1)
        : 1;
    const bonusStacks = Math.max(0, Math.max(primStacks, secStacks) - 1);
    const scaledRatio =
      spec.secondaryDamageRatio > 0
        ? spec.secondaryDamageRatio *
          (1 + bonusStacks * spec.stackScalingPerStack)
        : 0;

    results.push({
      consumedIds,
      grantStatus: spec.grantStatus,
      reactionId: def.id,
      secondaryDamageRatio: Number(scaledRatio.toFixed(4)),
      splashRadius: spec.splashRadius,
    });

    if (spec.grantStatus) {
      availableIds.add(spec.grantStatus);
    }
  }

  return results;
}

/** Nearby peer descriptor for AoE, Conduct, Wildfire, Steam, and Demolition outcomes. */
export interface ReactionPeerSnapshot {
  health: number;
  id: string;
  position: GridPoint;
  statuses: readonly ActiveExtendedStatus[];
}

/** Nearby projectile descriptor for Singularity trapping outcomes. */
export interface ReactionProjectileSnapshot {
  id: string;
  position: GridPoint;
}

/** Full context passed into `resolveReactionGameplayOutcomes`. */
export interface ReactionResolutionContext {
  baseAttack: number;
  incoming: ExtendedStatusId | ReactionTriggerEvent | "mark";
  incomingDamage?: number;
  knockbackDir?: GridPoint;
  marks?: readonly EnemyMark[];
  nearbyPeers?: readonly ReactionPeerSnapshot[];
  nearbyProjectiles?: readonly ReactionProjectileSnapshot[];
  origin: GridPoint;
  statuses: readonly ActiveExtendedStatus[];
  targetId: string;
}

/** Concrete gameplay effect emitted for one triggered reaction. */
export interface ResolvedReactionEffect {
  bleedTickMultiplier: number;
  burstDamage: number;
  chainTargets: Array<{ damage: number; enemyId: string }>;
  consumedIds: ExtendedStatusId[];
  consumedMarkStacks: number;
  fleeSpeedMultiplier: number;
  grantStatus?: ExtendedStatusId;
  grantStatusDurationSeconds?: number;
  knockbackImpulse: GridPoint;
  launchAsProjectile: boolean;
  launchDistance: number;
  nextMarks?: EnemyMark[];
  reactionId: ElementalReactionId;
  splashRadius: number;
  spreadTargets: Array<{
    durationSeconds: number;
    enemyId: string;
    statusId: ExtendedStatusId;
  }>;
  trappedProjectileIds: string[];
}

/**
 * Resolves concrete gameplay outcomes for ALL 12 elemental reactions
 * (`conduct`, `freeze`, `shatter`, `ignite`, `combust`, `steam`, `panic`,
 * `wildfire`, `overload`, `rupture`, `singularity`, `demolition`) using
 * priority ordering, consumption guards, stack scaling, and event prerequisites.
 * @param ctx - Target statuses, marks, incoming trigger, base attack, and nearby entities
 * @returns Ordered list of resolved gameplay outcomes plus updated remaining statuses
 */
export function resolveReactionGameplayOutcomes(
  ctx: ReactionResolutionContext,
): {
  effects: ResolvedReactionEffect[];
  remainingStatuses: ActiveExtendedStatus[];
} {
  const marks = ctx.marks ?? [];
  const hasMarks = countTotalMarkStacks(marks) > 0;
  const chain = evaluateReactionChain(ctx.statuses, ctx.incoming, hasMarks);
  const peers = ctx.nearbyPeers ?? [];
  const projectiles = ctx.nearbyProjectiles ?? [];
  const rawDir = ctx.knockbackDir ?? { x: 1, y: 0 };
  const dirLen = Math.hypot(rawDir.x, rawDir.y) || 1;
  const dir = { x: rawDir.x / dirLen, y: rawDir.y / dirLen };
  const baseDmg = Math.max(1, ctx.incomingDamage ?? ctx.baseAttack);

  const stackMap = new Map<ExtendedStatusId, number>();
  const magMap = new Map<ExtendedStatusId, number>();
  for (const s of ctx.statuses) {
    if (s.remainingSeconds > 0 && s.stacks > 0) {
      stackMap.set(s.id, s.stacks);
      magMap.set(s.id, s.magnitude);
    }
  }

  const allConsumed = new Set<ExtendedStatusId>();
  const effects: ResolvedReactionEffect[] = [];
  let workingMarks: readonly EnemyMark[] = marks;

  for (const entry of chain) {
    const spec = ELEMENTAL_REACTION_SPECS[entry.reactionId];
    for (const cid of entry.consumedIds) allConsumed.add(cid);

    let burstDamage = 0;
    let bleedTickMultiplier = 1;
    let fleeSpeedMultiplier = 1;
    let consumedMarkStacks = 0;
    let launchAsProjectile = false;
    let launchDistance = 0;
    let grantDuration = spec.grantStatusDurationSeconds;
    const chainTargets: Array<{ damage: number; enemyId: string }> = [];
    const spreadTargets: Array<{
      durationSeconds: number;
      enemyId: string;
      statusId: ExtendedStatusId;
    }> = [];
    const trappedProjectileIds: string[] = [];

    const peersInRadius = peers
      .filter((p) => {
        if (p.id === ctx.targetId || p.health <= 0) return false;
        return (
          Math.hypot(
            p.position.x - ctx.origin.x,
            p.position.y - ctx.origin.y,
          ) <= spec.splashRadius
        );
      })
      .sort((a, b) => a.id.localeCompare(b.id));

    switch (entry.reactionId) {
      case "conduct": {
        const shockStacks = stackMap.get("shock") ?? 1;
        burstDamage = Math.round(
          spec.baseBurstDamage *
            (1 + (shockStacks - 1) * spec.stackScalingPerStack),
        );
        for (const peer of peersInRadius) {
          const isWet = peer.statuses.some(
            (s) => s.id === "wet" && s.remainingSeconds > 0,
          );
          if (!isWet) continue;
          chainTargets.push({
            damage: Math.max(
              1,
              Math.round(baseDmg * entry.secondaryDamageRatio),
            ),
            enemyId: peer.id,
          });
        }
        break;
      }
      case "freeze": {
        const chillStacks = stackMap.get("chill") ?? 1;
        grantDuration =
          STATUS_CATALOG.freeze.defaultDurationSeconds +
          (chillStacks - 1) * 0.45;
        break;
      }
      case "shatter": {
        burstDamage = Math.max(
          spec.baseBurstDamage,
          Math.round(baseDmg * 1.45),
        );
        for (const peer of peersInRadius) {
          chainTargets.push({
            damage: Math.max(
              1,
              Math.round(burstDamage * entry.secondaryDamageRatio),
            ),
            enemyId: peer.id,
          });
        }
        break;
      }
      case "ignite": {
        const oilMag =
          magMap.get("oiled") ?? STATUS_CATALOG.oiled.defaultMagnitude;
        const burnStacks = stackMap.get("burn") ?? 1;
        burstDamage = Math.round(
          spec.baseBurstDamage *
            (1 + oilMag) *
            (1 + (burnStacks - 1) * spec.stackScalingPerStack),
        );
        for (const peer of peersInRadius) {
          chainTargets.push({
            damage: Math.max(
              1,
              Math.round(burstDamage * entry.secondaryDamageRatio),
            ),
            enemyId: peer.id,
          });
          spreadTargets.push({
            durationSeconds: STATUS_CATALOG.burn.defaultDurationSeconds,
            enemyId: peer.id,
            statusId: "burn",
          });
        }
        break;
      }
      case "combust": {
        const poisonStacks = stackMap.get("poison") ?? 1;
        const poisonMag =
          magMap.get("poison") ?? STATUS_CATALOG.poison.defaultMagnitude;
        burstDamage = Math.round(
          spec.baseBurstDamage + poisonStacks * poisonMag * 2.5,
        );
        for (const peer of peersInRadius) {
          chainTargets.push({
            damage: Math.max(
              1,
              Math.round(burstDamage * entry.secondaryDamageRatio),
            ),
            enemyId: peer.id,
          });
        }
        break;
      }
      case "steam": {
        burstDamage = spec.baseBurstDamage;
        for (const peer of peersInRadius) {
          spreadTargets.push({
            durationSeconds: STATUS_CATALOG.blind.defaultDurationSeconds,
            enemyId: peer.id,
            statusId: "blind",
          });
        }
        break;
      }
      case "panic": {
        const bleedStacks = stackMap.get("bleed") ?? 1;
        bleedTickMultiplier = 2 + (bleedStacks - 1) * 0.25;
        fleeSpeedMultiplier = 1.35;
        break;
      }
      case "wildfire": {
        const burnStacks = stackMap.get("burn") ?? 1;
        burstDamage = Math.round(spec.baseBurstDamage * burnStacks);
        for (const peer of peersInRadius) {
          const isRooted = peer.statuses.some(
            (s) => s.id === "root" && s.remainingSeconds > 0,
          );
          spreadTargets.push({
            durationSeconds: isRooted
              ? STATUS_CATALOG.burn.defaultDurationSeconds * 1.5
              : STATUS_CATALOG.burn.defaultDurationSeconds,
            enemyId: peer.id,
            statusId: "burn",
          });
        }
        break;
      }
      case "overload": {
        const shockStacks = stackMap.get("shock") ?? 1;
        burstDamage = Math.round(
          spec.baseBurstDamage *
            (1 + (shockStacks - 1) * spec.stackScalingPerStack),
        );
        for (const peer of peersInRadius) {
          chainTargets.push({
            damage: Math.max(
              1,
              Math.round(burstDamage * entry.secondaryDamageRatio),
            ),
            enemyId: peer.id,
          });
        }
        break;
      }
      case "rupture": {
        const det = detonateMarksOnList(workingMarks, ctx.baseAttack, 1.25);
        consumedMarkStacks = det.consumedStacks;
        burstDamage = Math.max(spec.baseBurstDamage, det.damage);
        workingMarks = det.remainingMarks;
        break;
      }
      case "singularity": {
        burstDamage = spec.baseBurstDamage;
        for (const proj of projectiles) {
          const dist = Math.hypot(
            proj.position.x - ctx.origin.x,
            proj.position.y - ctx.origin.y,
          );
          if (dist <= spec.splashRadius) {
            trappedProjectileIds.push(proj.id);
          }
        }
        break;
      }
      case "demolition": {
        burstDamage = Math.max(
          spec.baseBurstDamage,
          Math.round(baseDmg * 1.35),
        );
        launchAsProjectile = true;
        launchDistance = spec.knockbackDistance;
        for (const peer of peersInRadius) {
          chainTargets.push({
            damage: Math.max(
              1,
              Math.round(burstDamage * entry.secondaryDamageRatio),
            ),
            enemyId: peer.id,
          });
        }
        break;
      }
    }

    effects.push({
      bleedTickMultiplier,
      burstDamage,
      chainTargets,
      consumedIds: entry.consumedIds,
      consumedMarkStacks,
      fleeSpeedMultiplier,
      grantStatus: entry.grantStatus,
      grantStatusDurationSeconds: grantDuration,
      knockbackImpulse: {
        x: dir.x * spec.knockbackDistance,
        y: dir.y * spec.knockbackDistance,
      },
      launchAsProjectile,
      launchDistance,
      nextMarks: entry.reactionId === "rupture" ? [...workingMarks] : undefined,
      reactionId: entry.reactionId,
      splashRadius: spec.splashRadius,
      spreadTargets,
      trappedProjectileIds,
    });
  }

  let remainingStatuses = ctx.statuses.filter((s) => !allConsumed.has(s.id));
  for (const eff of effects) {
    if (!eff.grantStatus) continue;
    const def = STATUS_CATALOG[eff.grantStatus];
    const dur = eff.grantStatusDurationSeconds ?? def.defaultDurationSeconds;
    const existing = remainingStatuses.find((s) => s.id === eff.grantStatus);
    if (existing) {
      remainingStatuses = remainingStatuses.map((s) =>
        s.id === eff.grantStatus
          ? { ...s, remainingSeconds: Math.max(s.remainingSeconds, dur) }
          : s,
      );
    } else {
      remainingStatuses = [
        ...remainingStatuses,
        {
          id: eff.grantStatus,
          magnitude: def.defaultMagnitude,
          remainingSeconds: dur,
          stacks: 1,
          tickAccumulator: 0,
        },
      ];
    }
  }

  return { effects, remainingStatuses };
}
