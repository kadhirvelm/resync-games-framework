import { CharacterAnimationServiceDefinition } from "@resync-game-framework/api";
import { createAssetClassController } from "../shared/createAssetClassController";
import { CharacterAnimationService } from "./character-animation.service";

/** `generate`, `cancel`, and `list` endpoints for animated character sets. */
export const CharacterAnimationController = createAssetClassController(
  CharacterAnimationServiceDefinition,
  CharacterAnimationService,
);
