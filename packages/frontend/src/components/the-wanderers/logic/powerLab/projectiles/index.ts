import type { ProjectileLaneExtension } from "../types";
import {
  buildProjectileBehaviorFromNode,
  PROJECTILE_EXAMPLE_RECIPES,
  PROJECTILE_NODE_DESCRIPTORS,
} from "./descriptors";

export {
  computeSatellitePositions,
  createExtendedProjectileState,
  createPayloadBudget,
  type DelayedExplosionEvent,
  type ExtendedProjectileBehavior,
  type ExtendedProjectileBehaviorKind,
  type ExtendedProjectileState,
  evaluateConvergingAngle,
  MAX_PAYLOAD_ACTIVATIONS_PER_STEP,
  MAX_PAYLOAD_DEPTH,
  type PayloadActivation,
  type PayloadBudget,
  type PayloadResolutionResult,
  type PayloadTriggerHook,
  PROJECTILE_BEHAVIOR_CATALOG,
  type ProjectileOwnership,
  reflectVelocityOffNormal,
  resolveProjectilePayloads,
  resolveProjectilePayloadsWithDiagnostics,
  resolveSatelliteHits,
  type SatelliteHitEvent,
  stepExtendedProjectileState,
  type TrailEmission,
} from "../../projectileBehaviors";

export {
  findFirstWallHit,
  findSweptHitsOrdered,
  findSweptProjectileInterceptions,
  type SweptCircleHit,
  type SweptCircleTarget,
  type SweptEnemyProjectile,
  type SweptWallHit,
  segmentCircleHitTime,
  segmentIntersectBounds,
  segmentIntersectWallSegment,
  type WallSegment,
} from "./sweptCollision";
export {
  buildProjectileBehaviorFromNode,
  PROJECTILE_EXAMPLE_RECIPES,
  PROJECTILE_NODE_DESCRIPTORS,
};

/**
 * Frozen B1-projectiles lane extension consumed by the coordinator registry.
 * Supplies verified `PowerNodeDescriptor`s for all 14 `proj-behavior:*` IDs.
 */
export const PROJECTILE_LANE_EXTENSION: ProjectileLaneExtension = {
  descriptors: PROJECTILE_NODE_DESCRIPTORS,
};
