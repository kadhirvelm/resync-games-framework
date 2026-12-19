import { FrameInbetweenServiceDefinition } from "@resync-game-framework/api";
import { createAssetClassController } from "../shared/createAssetClassController";
import { FrameInbetweenService } from "./frame-inbetween.service";

/** `generate`, `cancel`, and `list` endpoints for keyframe in-betweening. */
export const FrameInbetweenController = createAssetClassController(
  FrameInbetweenServiceDefinition,
  FrameInbetweenService,
);
