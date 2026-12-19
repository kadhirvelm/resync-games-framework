"use client";

import { CopyPlus } from "lucide-react";
import { ImageVariationPanel } from "../ImageVariationPanel";
import type { AssetClassDefinition } from "./assetClassDefinition";
import { createAssetClassGallery } from "./createAssetClassGallery";

const ImageVariationGallery = createAssetClassGallery({
  list: (callers) => callers.imageVariation.list(),
  render: ({ error, isLoading, result }) => (
    <ImageVariationPanel error={error} isLoading={isLoading} result={result} />
  ),
});

export const IMAGE_VARIATION_ASSET_CLASS: AssetClassDefinition = {
  cancel: (callers, generationId) =>
    callers.imageVariation.cancel({ generationId }),
  category: "Images",
  customGeneration: true,
  dialogDescription:
    "Draw or upload a few examples of a thing and generate a matching batch of variations.",
  dialogTitle: "Generate Image Variations",
  form: {
    placeholder: "Optional notes on what to keep constant or vary",
    promptLabel: "Direction (optional)",
    submitLabel: "Generate variations",
  },
  Gallery: ImageVariationGallery,
  generate: () =>
    Promise.resolve({
      code: "BAD_REQUEST",
      message: "Use the Image Variations panel to draw or upload examples.",
      statusCode: 400,
    }),
  generateButtonLabel: "+ New variations",
  Icon: CopyPlus,
  id: "image-variations",
  medium: "2d",
  subtitle: "draw examples to generate style-matched variations",
  tabLabel: "Image variations",
};
