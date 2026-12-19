import type { CompanionLaneExtension } from "../types";
import { COMPANION_RELATION_DESCRIPTORS } from "./descriptors";

/** Coordinator extension seam registering all 15 verified `companion-relation:*` nodes. */
export const COMPANION_LANE_EXTENSION: CompanionLaneExtension = {
  descriptors: COMPANION_RELATION_DESCRIPTORS,
};

export {
  type CompanionCarriedAura,
  type CompanionCommandOrder,
  type CompanionCopySourceAction,
  type CompanionLinkRef,
  type CompanionMimicAction,
  canCopyAction,
  clampPossessions,
  cleanupCompanionReferences,
  computePackFocusCounts,
  createEchoAction,
  createMimicAction,
  createPossession,
  DEFAULT_BREEDER_LIFETIME_SECONDS,
  DEFAULT_POSSESSION_DURATION_SECONDS,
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
  MAX_COPY_DEPTH,
  MAX_PENDING_COPIED_CASTS,
  type RelationCompanionRef,
  type RelationEnemyHit,
  type RelationHealEffect,
  resolveScavengerPickupClaims,
  type ScavengerPickupCandidate,
  type ScavengerPickupClaim,
  selectBodyguardCompanion,
  stepCarriedAura,
  stepLinkBeams,
} from "../../companionRelations";
export {
  applyCompanionEvolution,
  applyDamageToCompanion,
  applyPersonalCompanionModifier,
  type CompanionAttackRecord,
  type CompanionDamageResult,
  type CompanionRangedSnapshot,
  composeCompanionConfig,
  computeMaxCompanions,
  createFusedCompanion,
  createTemporaryOffspring,
  executeCompanionCopiedAction,
  modifierAppliesToCompanion,
  reviveCompanion,
  stepCompanions,
} from "../../companions";
export { COMPANION_RELATION_DESCRIPTORS } from "./descriptors";
export {
  createCompanionPackScenario,
  DEMO_COMPANION_MIMIC_ECHO_RECIPE,
  DEMO_COMPANION_PACK_RECIPE,
} from "./fixtures";
export {
  type CompanionRelationRuntimeState,
  type CompanionRelationStepInput,
  type CompanionRelationStepResult,
  createInitialCompanionRelationState,
  type IncomingPlayerDamageEvent,
  stepCompanionRelations,
} from "./runtime";
