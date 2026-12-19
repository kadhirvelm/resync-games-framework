"use client";

import { Film } from "lucide-react";
import { FrameInbetweenPanel } from "../FrameInbetweenPanel";
import type { AssetClassDefinition } from "./assetClassDefinition";
import { createAssetClassGallery } from "./createAssetClassGallery";

const FrameInbetweenGallery = createAssetClassGallery({
  list: (callers) => callers.frameInbetween.list(),
  render: ({ error, isLoading, result }) => (
    <FrameInbetweenPanel error={error} isLoading={isLoading} result={result} />
  ),
});

export const FRAME_INBETWEEN_ASSET_CLASS: AssetClassDefinition = {
  cancel: (callers, generationId) =>
    callers.frameInbetween.cancel({ generationId }),
  category: "Sprites",
  customGeneration: true,
  dialogDescription:
    "Upload a start and end keyframe and describe the motion between them.",
  dialogTitle: "Fill Frame Gaps",
  form: {
    placeholder: "e.g. smooth walk step forward",
    promptLabel: "Motion description",
    submitLabel: "Generate in-betweens",
  },
  Gallery: FrameInbetweenGallery,
  generate: () =>
    Promise.resolve({
      code: "BAD_REQUEST",
      message: "Use the Frame Inbetweener panel to upload keyframes.",
      statusCode: 400,
    }),
  generateButtonLabel: "+ Fill frame gaps",
  Icon: Film,
  id: "frame-inbetweens",
  medium: "2d",
  subtitle: "keyframe in-betweening & strip normalization",
  tabLabel: "Frame in-betweener",
};
