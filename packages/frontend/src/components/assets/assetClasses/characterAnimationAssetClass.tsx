"use client";

import { Clapperboard } from "lucide-react";
import { CharacterAnimationPanel } from "../CharacterAnimationPanel";
import type { AssetClassDefinition } from "./assetClassDefinition";
import { createAssetClassGallery } from "./createAssetClassGallery";

const CharacterAnimationGallery = createAssetClassGallery({
  list: (callers) => callers.characterAnimation.list(),
  render: ({ error, isLoading, result }) => (
    <CharacterAnimationPanel
      error={error}
      isLoading={isLoading}
      result={result}
    />
  ),
});

/** Workshop definition for turning one drawing into a full animated character set. */
export const CHARACTER_ANIMATION_ASSET_CLASS: AssetClassDefinition = {
  cancel: (callers, generationId) =>
    callers.characterAnimation.cancel({ generationId }),
  category: "Characters",
  customGeneration: true,
  dialogDescription:
    "Upload one character drawing to generate 7 style-matched poses and assemble portrait, idle, walk, dodge, and hit sprite strips with live preview.",
  dialogTitle: "Generate Character Animation Set",
  form: {
    placeholder: "Optional notes on style, line texture, or expressions",
    promptLabel: "Notes (optional)",
    submitLabel: "Generate animated set",
  },
  Gallery: CharacterAnimationGallery,
  gameId: "the-wanderers",
  generate: () =>
    Promise.resolve({
      code: "BAD_REQUEST",
      message: "Use the Character animations panel to upload a drawing.",
      statusCode: 400,
    }),
  generateButtonLabel: "+ Animate character",
  Icon: Clapperboard,
  id: "character-animations",
  medium: "2d",
  subtitle: "turn one drawing into idle, walk, dodge, and hit strips",
  tabLabel: "Character animations",
};
