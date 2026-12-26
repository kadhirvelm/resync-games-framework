import { createAssetClassStorage } from "../shared/assetClassStorage";

/** Each cleaned cutout asset is stored under `public/cutout-cleanups/<id>/`. */
export const CUTOUT_CLEANUP_STORAGE =
  createAssetClassStorage("cutout-cleanups");
