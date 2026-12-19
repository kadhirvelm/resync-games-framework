import { createAssetClassStorage } from "../shared/assetClassStorage";

/**
 * Each frame-inbetween asset is a folder `public/frame-inbetweens/<id>/`
 * holding the normalized horizontal strip PNG, individual frame PNGs, and a manifest.
 */
export const FRAME_INBETWEEN_STORAGE =
  createAssetClassStorage("frame-inbetweens");
