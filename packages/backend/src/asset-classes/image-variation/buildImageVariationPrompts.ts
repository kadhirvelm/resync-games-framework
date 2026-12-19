import type { ImageVariationBackgroundMode } from "@resync-game-framework/api";

/** Inputs used to construct one image-variation generation prompt. */
export interface BuildImageVariationPromptInput {
  /** Art style, medium, line weight, shading, and palette observed in the examples. */
  artStyleNotes: string;
  /** Whether the generated image should be isolated on pure white for background keying. */
  backgroundMode: ImageVariationBackgroundMode;
  /** Total number of reference example images attached to this request. */
  exampleCount: number;
  /** Specific variation guidance produced by the planner. */
  variationDescription: string;
  /** 1-based index of this variation (1..variationCount). */
  variationIndex: number;
  /** Total number of variations being generated in this batch. */
  variationCount: number;
  /** Short label for this variation. */
  variationName: string;
  /** Rules that must stay identical across every variation in the set. */
  sharedConstraints: string;
  /** What the example images depict as a shared subject/category. */
  subjectSummary: string;
  /** Optional guidance from the user. */
  userPrompt: string;
}

/**
 * Builds an explicit multi-reference prompt for generating one distinct,
 * style-matched variation from the user's example images.
 * @param input - Planner analysis, variation target, and output settings
 * @returns Prompt string tailored for multi-reference image models
 */
export function buildImageVariationPrompt(
  input: BuildImageVariationPromptInput,
): string {
  const referenceNoun =
    input.exampleCount === 1
      ? "the attached example image (Image 1)"
      : `the ${input.exampleCount} attached example images (Images 1–${input.exampleCount})`;

  const backgroundRule =
    input.backgroundMode === "transparent"
      ? "- Paint only ONE single subject centered on a clean, solid pure white (#FFFFFF) background with generous padding, zero grid lines, zero text, zero borders, zero drop shadows, and zero checkerboard."
      : "- Keep the framing, background treatment, and atmosphere consistent with the attached examples. Do not include text, labels, borders, or multi-panel contact sheets.";

  const lines = [
    `Generate variation ${input.variationIndex} of ${input.variationCount}: "${input.variationName}".`,
    `Study ${referenceNoun}. Every example shows a different instance of the same kind of thing: ${input.subjectSummary}`,
    `Create ONE brand-new, distinct variation that unmistakably belongs in the exact same family and art style as the examples, without copying any single example verbatim.`,
    `Target variation: ${input.variationDescription}`,
  ];

  if (input.userPrompt.trim() !== "") {
    lines.push(`Additional user direction: ${input.userPrompt.trim()}`);
  }

  lines.push(
    `Art style lock (match the examples closely): ${input.artStyleNotes}`,
    `Keep consistent across every variation: ${input.sharedConstraints}`,
    "Strict requirements:",
    "- Match the exact drawing medium, brush/pen texture, stroke weight, shading, color palette harmony, perspective angle, and proportions of the example images.",
    "- Make this variation clearly distinguishable in silhouette, arrangement, or surface detail from every example and from sibling variations.",
    backgroundRule,
  );

  return lines.join("\n");
}
