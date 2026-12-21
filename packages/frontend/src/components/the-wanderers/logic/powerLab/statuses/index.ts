import type { StatusLaneExtension } from "../types";
import {
  type ControlTargetCandidate,
  type ControlTargetMode,
  type EnemyControlDecision,
  type EnemyControlInput,
  evaluateEnemyControlDecision,
  rollBlindAttackMiss,
  STATUS_LANE_CONTROL_PRECEDENCE,
  selectTargetWithControl,
} from "./aiControl";
import {
  buildReactionNodeDescriptors,
  buildStatusNodeDescriptors,
  STATUS_AND_REACTION_DESCRIPTORS,
} from "./descriptors";
import {
  ELEMENTAL_REACTION_SPECS,
  evaluateReactionChain,
  type ReactionChainEntry,
  type ReactionPeerSnapshot,
  type ReactionProjectileSnapshot,
  type ReactionResolutionContext,
  type ReactionRuleSpec,
  type ResolvedReactionEffect,
  resolveReactionGameplayOutcomes,
} from "./reactions";

export {
  collectExtendedStatusBadges,
  collectReactionBadge,
  collectStatusBadgeForId,
} from "../../statusIndicators";
export {
  accumulateDoomDamage,
  type CursePunishmentOutcome,
  computeMagnetizedProjectilePull,
  type InfectionSpreadTarget,
  type LinkedDamageNode,
  type MagnetizedPullResult,
  resolveCursePunishment,
  resolveDoomDetonation,
  resolveInfectionSpread,
  resolveLinkedDamageChain,
  resolveLinkedDamageShares,
  resolveVulnerabilityConsumption,
  type StepExtendedStatusesResult,
  stepExtendedStatusesDetailed,
  type VulnerabilityConsumptionResult,
  type VulnerabilityHitKind,
} from "../../statusReactions";
export {
  buildReactionNodeDescriptors,
  buildStatusNodeDescriptors,
  type ControlTargetCandidate,
  type ControlTargetMode,
  ELEMENTAL_REACTION_SPECS,
  type EnemyControlDecision,
  type EnemyControlInput,
  evaluateEnemyControlDecision,
  evaluateReactionChain,
  type ReactionChainEntry,
  type ReactionPeerSnapshot,
  type ReactionProjectileSnapshot,
  type ReactionResolutionContext,
  type ReactionRuleSpec,
  type ResolvedReactionEffect,
  resolveReactionGameplayOutcomes,
  rollBlindAttackMiss,
  STATUS_AND_REACTION_DESCRIPTORS,
  STATUS_LANE_CONTROL_PRECEDENCE,
  selectTargetWithControl,
};

/**
 * Frozen B3 extension seam registered by the coordinator into
 * `PowerNodeRegistry` and dispatcher reaction evaluation.
 */
export const STATUS_LANE_EXTENSION: StatusLaneExtension = {
  descriptors: STATUS_AND_REACTION_DESCRIPTORS,
  evaluateReactionChain,
};
