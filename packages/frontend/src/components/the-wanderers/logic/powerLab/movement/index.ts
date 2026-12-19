import type { MovementLaneExtension } from "../types";
import { MOVEMENT_NODE_DESCRIPTORS } from "./descriptors";

export * from "./descriptors";
export * from "./executor";
export * from "./raycast";

/**
 * Frozen Wave B5 extension seam providing verified `PowerNodeDescriptor`s
 * for all 13 `movement:*` catalog entries.
 */
export const MOVEMENT_LANE_EXTENSION: MovementLaneExtension = {
  descriptors: MOVEMENT_NODE_DESCRIPTORS,
};
