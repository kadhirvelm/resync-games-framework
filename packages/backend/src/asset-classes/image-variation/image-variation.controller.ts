import { ImageVariationServiceDefinition } from "@resync-game-framework/api";
import { createAssetClassController } from "../shared/createAssetClassController";
import { ImageVariationService } from "./image-variation.service";

/** `generate`, `cancel`, and `list` endpoints for image variations. */
export const ImageVariationController = createAssetClassController(
  ImageVariationServiceDefinition,
  ImageVariationService,
);
