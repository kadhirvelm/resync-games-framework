import { CutoutCleanupServiceDefinition } from "@resync-game-framework/api";
import { createAssetClassController } from "../shared/createAssetClassController";
import { CutoutCleanupService } from "./cutout-cleanup.service";

/** `generate`, `cancel`, and `list` endpoints for deterministic cutout cleanup. */
export const CutoutCleanupController = createAssetClassController(
  CutoutCleanupServiceDefinition,
  CutoutCleanupService,
);
