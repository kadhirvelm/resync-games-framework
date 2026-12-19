/** Inputs used to construct one intermediate frame generation prompt. */
export interface BuildFrameInbetweenPromptInput {
  /** Art style, medium, stroke weight, and palette observed in the keyframes. */
  artStyleNotes: string;
  /** Specific pose/motion description for this intermediate frame. */
  frameDescription: string;
  /** 1-based index of this intermediate frame (1..inbetweenCount). */
  frameIndex: number;
  /** Total number of intermediate frames being generated. */
  inbetweenCount: number;
  /** User's overall motion description. */
  userPrompt: string;
}

/**
 * Builds an explicit multi-reference prompt for generating one intermediate
 * animation frame between Image 1 (start keyframe) and Image 2 (end keyframe).
 * @param input - Style notes, frame index, and motion description
 * @returns Prompt string tailored for multi-reference image models
 */
export function buildFrameInbetweenPrompt(
  input: BuildFrameInbetweenPromptInput,
): string {
  const progressPercent = Math.round(
    (input.frameIndex / (input.inbetweenCount + 1)) * 100,
  );

  return [
    `Generate intermediate animation frame ${input.frameIndex} of ${input.inbetweenCount} (${progressPercent}% progress from Image 1 to Image 2).`,
    "Image 1 is the starting keyframe (0% progress). Image 2 is the ending keyframe (100% progress).",
    `Motion goal: ${input.userPrompt}`,
    `Exact pose for this frame (${progressPercent}%): ${input.frameDescription}`,
    `Art style lock (must match Image 1 and Image 2 identically): ${input.artStyleNotes}`,
    "Strict requirements:",
    "- Preserve the exact hand-drawn medium, brush/pen texture, line weight, shading, color palette, character proportions, and facing direction of Image 1 and Image 2.",
    "- Keep the character centered at the exact same scale and foot/ground baseline as Image 1 and Image 2.",
    "- Paint only ONE single character frame, isolated on a clean, solid pure white background with no grid lines, no text, no borders, no drop shadows, and no checkerboard.",
  ].join("\n");
}
