"use client";

import { Eraser } from "lucide-react";
import { CutoutCleanupPanel } from "../CutoutCleanupPanel";
import type { AssetClassDefinition } from "./assetClassDefinition";
import { createAssetClassGallery } from "./createAssetClassGallery";

const CutoutCleanupGallery = createAssetClassGallery({
  list: (callers) => callers.cutoutCleanup.list(),
  render: ({ error, isLoading, result }) => (
    <CutoutCleanupPanel error={error} isLoading={isLoading} result={result} />
  ),
});

/** Workshop definition for deterministic enclosed white-pocket and halo cleanup. */
export const CUTOUT_CLEANUP_ASSET_CLASS: AssetClassDefinition = {
  cancel: (callers, generationId) =>
    callers.cutoutCleanup.cancel({ generationId }),
  category: "Tools",
  customGeneration: true,
  dialogDescription:
    "Upload a character sprite, prop, halo, or horizontal sprite strip to punch out enclosed white pockets and un-matte white halos.",
  dialogTitle: "Clean Cutout Transparency",
  form: {
    placeholder: "Optional notes on what was cleaned",
    promptLabel: "Notes (optional)",
    submitLabel: "Clean cutout",
  },
  Gallery: CutoutCleanupGallery,
  gameId: "shared",
  generate: () =>
    Promise.resolve({
      code: "BAD_REQUEST",
      message: "Use the Cutout cleanup panel to upload an image or strip.",
      statusCode: 400,
    }),
  generateButtonLabel: "+ Clean cutout",
  Icon: Eraser,
  id: "cutout-cleanups",
  medium: "2d",
  subtitle: "remove trapped white pockets and edge halos from sprites & strips",
  tabLabel: "Cutout cleanup",
};
