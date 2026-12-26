"use client";

import { Lightbulb } from "lucide-react";
import {
  ASSET_GAME_TAGS_BY_ID,
  type AssetGameId,
  ensureGamePromptTag,
  INSPIRATION_PROMPT_PREFIX,
} from "../assetGameTags";
import { InspirationList } from "../InspirationList";
import type { AssetClassDefinition } from "./assetClassDefinition";
import { createAssetClassGallery } from "./createAssetClassGallery";

/**
 * Prefixes prompts created from an Inspiration tab so generated sketches stay
 * routed into Inspiration (and into the chosen game when scoped).
 * @param prompt - Raw prompt entered by the user
 * @param gameId - Optional game scope to tag the sketch for
 * @returns Prompt starting with {@link INSPIRATION_PROMPT_PREFIX}
 */
function ensureInspirationPrompt(prompt: string, gameId?: AssetGameId): string {
  const tagged =
    gameId === undefined ? prompt.trim() : ensureGamePromptTag(prompt, gameId);
  if (tagged.toLowerCase().startsWith(INSPIRATION_PROMPT_PREFIX)) {
    return tagged;
  }
  return `${INSPIRATION_PROMPT_PREFIX} ${tagged}`;
}

/**
 * Builds an Inspiration workshop tab, either for one specific game or as the
 * shared cross-game inspiration gallery.
 * @param gameId - Optional game scope; omit for the shared all-games gallery
 * @returns An {@link AssetClassDefinition} for the workshop registry
 */
export function createInspirationAssetClass(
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
      <InspirationList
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
    category: "Inspiration",
    dialogDescription:
      gameLabel === null
        ? "Rough concept sketches and reference explorations kept separate from finished game assets. Click any card to flip through them with arrow keys or thumbnails."
        : `Rough concept sketches and reference explorations for ${gameLabel}. Click any card to flip through them with arrow keys or thumbnails.`,
    dialogTitle:
      gameLabel === null
        ? "Generate Inspiration Sketch"
        : `Generate ${gameLabel} Inspiration`,
    form: {
      hint: "Describe a loose sketch, silhouette study, or pose exploration. Saved images stay in Inspiration so they don't clutter Static images.",
      placeholder:
        "e.g. The Wanderers rough pencil sketch sheet showing a basic egg character in 4 playful poses",
      promptLabel: "Describe the inspiration sketch",
      submitLabel: "Generate sketch",
    },
    Gallery,
    gameId: gameId ?? "shared",
    generate: (callers, prompt, generationId) =>
      callers.staticImage.generate({
        generationId,
        prompt: ensureInspirationPrompt(prompt, gameId),
      }),
    generateButtonLabel: "+ Add inspiration",
    Icon: Lightbulb,
    id: gameId === undefined ? "inspiration" : `${gameId}:inspiration`,
    medium: "2d",
    refreshClassIds:
      gameId === undefined
        ? ["static-images"]
        : ["inspiration", "static-images"],
    subtitle: "sketches, silhouettes, and drawing references",
    tabLabel: "Inspiration",
  };
}

/** Workshop definition for rough drawing-inspiration sketches and references. */
export const INSPIRATION_ASSET_CLASS: AssetClassDefinition =
  createInspirationAssetClass();
