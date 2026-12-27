"use client";

import { ImageIcon } from "lucide-react";
import {
  ASSET_GAME_TAGS_BY_ID,
  type AssetGameId,
  ensureGamePromptTag,
} from "../assetGameTags";
import { StaticImageList } from "../StaticImageList";
import type { AssetClassDefinition } from "./assetClassDefinition";
import { createAssetClassGallery } from "./createAssetClassGallery";

/**
 * Builds a Static Images workshop tab, either for one specific game (showing
 * and tagging only that game's images) or as the shared cross-game library.
 * @param gameId - Optional game scope; omit for the shared all-games library
 * @returns An {@link AssetClassDefinition} for the workshop registry
 */
export function createStaticImageAssetClass(
  gameId?: AssetGameId,
): AssetClassDefinition {
  const gameLabel =
    gameId === undefined ? null : ASSET_GAME_TAGS_BY_ID[gameId].label;

  const Gallery = createAssetClassGallery({
    list: (callers) => callers.staticImage.list(),
    render: ({
      error,
      isLoading,
      onDismissJob,
      onStopJob,
      pendingJobs,
      result,
    }) => (
      <StaticImageList
        error={error}
        isLoading={isLoading}
        lockedGameId={gameId}
        onDismissJob={onDismissJob}
        onStopJob={onStopJob}
        pendingJobs={pendingJobs}
        result={result}
      />
    ),
  });

  return {
    cancel: (callers, generationId) =>
      callers.staticImage.cancel({ generationId }),
    category: "Images",
    dialogDescription:
      gameLabel === null
        ? "Describe a standalone 2D game asset. The generator chooses an appropriate canvas and stores the finished image in the Workshop."
        : `Standalone 2D icons, cutouts, textures, and illustrations for ${gameLabel}. New images generated here are automatically tagged for ${gameLabel}.`,
    dialogTitle:
      gameLabel === null ? "Generate 2D Image" : `Generate ${gameLabel} Image`,
    form: {
      hint: "For UI icons and cutouts, ask for a transparent background and a clear silhouette. You can also request illustrations, textures, or backdrops.",
      placeholder:
        "e.g. a hand-painted bundle of golden wheat, isolated on a transparent background, no text or frame",
      promptLabel: "Describe the image",
      submitLabel: "Generate image",
    },
    Gallery,
    gameId: gameId ?? "shared",
    generate: (callers, prompt, generationId) =>
      callers.staticImage.generate({
        generationId,
        prompt:
          gameId === undefined ? prompt : ensureGamePromptTag(prompt, gameId),
      }),
    generateButtonLabel: "+ Generate image",
    Icon: ImageIcon,
    id: gameId === undefined ? "static-images" : `${gameId}:static-images`,
    medium: "2d",
    refreshClassIds: gameId === undefined ? undefined : ["static-images"],
    subtitle: "icons, cutouts, textures, and illustrations",
    tabLabel: "Static images",
  };
}

/** Workshop definition for generic standalone 2D image generation. */
export const STATIC_IMAGE_ASSET_CLASS: AssetClassDefinition =
  createStaticImageAssetClass();
