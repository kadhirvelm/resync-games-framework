"use client";

import { Lightbulb } from "lucide-react";
import { INSPIRATION_PROMPT_PREFIX } from "../assetGameTags";
import { InspirationList } from "../InspirationList";
import type { AssetClassDefinition } from "./assetClassDefinition";
import { createAssetClassGallery } from "./createAssetClassGallery";

const InspirationGallery = createAssetClassGallery({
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
      onDismissJob={onDismissJob}
      onStopJob={onStopJob}
      pendingJobs={pendingJobs}
      result={result}
    />
  ),
});

/**
 * Prefixes prompts created from the Inspiration tab so generated sketches stay
 * routed into Inspiration instead of the main Static Images library.
 * @param prompt - Raw prompt entered by the user
 * @returns Prompt starting with {@link INSPIRATION_PROMPT_PREFIX}
 */
function ensureInspirationPrompt(prompt: string): string {
  const trimmed = prompt.trim();
  if (trimmed.toLowerCase().startsWith(INSPIRATION_PROMPT_PREFIX)) {
    return trimmed;
  }
  return `${INSPIRATION_PROMPT_PREFIX} ${trimmed}`;
}

/** Workshop definition for rough drawing-inspiration sketches and references. */
export const INSPIRATION_ASSET_CLASS: AssetClassDefinition = {
  cancel: (callers, generationId) =>
    callers.staticImage.cancel({ generationId }),
  category: "Inspiration",
  dialogDescription:
    "Rough concept sketches and reference explorations kept separate from finished game assets. Click any card to flip through them with arrow keys or thumbnails.",
  dialogTitle: "Generate Inspiration Sketch",
  form: {
    hint: "Describe a loose sketch, silhouette study, or pose exploration. Saved images stay in Inspiration so they don't clutter Static images.",
    placeholder:
      "e.g. The Wanderers rough pencil sketch sheet showing a basic egg character in 4 playful poses",
    promptLabel: "Describe the inspiration sketch",
    submitLabel: "Generate sketch",
  },
  Gallery: InspirationGallery,
  generate: (callers, prompt, generationId) =>
    callers.staticImage.generate({
      generationId,
      prompt: ensureInspirationPrompt(prompt),
    }),
  generateButtonLabel: "+ Add inspiration",
  Icon: Lightbulb,
  id: "inspiration",
  medium: "2d",
  refreshClassIds: ["static-images"],
  subtitle: "sketches, silhouettes, and drawing references",
  tabLabel: "Inspiration",
};
