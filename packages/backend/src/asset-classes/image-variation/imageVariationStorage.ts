import { createAssetClassStorage } from "../shared/assetClassStorage";

/**
 * Each image-variation set is a folder `public/image-variations/<id>/`
 * holding the input example PNGs, generated variation PNGs, and a manifest.
 */
export const IMAGE_VARIATION_STORAGE =
  createAssetClassStorage("image-variations");
