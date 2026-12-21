import { createAssetClassStorage } from "../shared/assetClassStorage";

/** Each character animation set is stored under `public/character-animations/<id>/`. */
export const CHARACTER_ANIMATION_STORAGE = createAssetClassStorage(
  "character-animations",
);
