import type { SpatialLaneExtension } from "../types";
import { SPATIAL_NODE_DESCRIPTORS } from "./descriptors";

export * from "./combos";
export * from "./descriptors";
export * from "./geometry";
export * from "./runtime";

/** B4 spatial lane extension seam exposing all 16 `spatial:*` and 21 `field-combo:*:*` verified descriptors. */
export const SPATIAL_LANE_EXTENSION: SpatialLaneExtension = {
  descriptors: SPATIAL_NODE_DESCRIPTORS,
};
