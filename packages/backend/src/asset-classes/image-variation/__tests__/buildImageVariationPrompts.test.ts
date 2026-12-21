import { describe, expect, test } from "bun:test";
import { buildImageVariationPrompt } from "../buildImageVariationPrompts";

describe("buildImageVariationPrompt", () => {
  test("includes multi-reference guidance, style lock, and transparent isolation rules", () => {
    const prompt = buildImageVariationPrompt({
      artStyleNotes: "Hand-drawn ink linework with soft watercolor washes",
      backgroundMode: "transparent",
      exampleCount: 3,
      sharedConstraints: "Top-down three-quarter angle, warm sunlit palette",
      subjectSummary: "Meadow boulders with moss tufts",
      userPrompt: "Keep them cute and organic for The Wanderers",
      variationCount: 6,
      variationDescription: "Low split boulder with clover tucked into a crack",
      variationIndex: 2,
      variationName: "Split Moss Boulder",
    });

    expect(prompt).toContain("variation 2 of 6");
    expect(prompt).toContain("3 attached example images (Images 1–3)");
    expect(prompt).toContain("Split Moss Boulder");
    expect(prompt).toContain("Keep them cute and organic for The Wanderers");
    expect(prompt).toContain("solid pure white (#FFFFFF) background");
  });

  test("omits empty user prompt and preserves background for opaque mode", () => {
    const prompt = buildImageVariationPrompt({
      artStyleNotes: "Flat gouache illustration",
      backgroundMode: "opaque",
      exampleCount: 1,
      sharedConstraints: "Consistent framing and lighting",
      subjectSummary: "Paper texture swatches",
      userPrompt: "   ",
      variationCount: 2,
      variationDescription: "Deeper grain with warm deckled corner",
      variationIndex: 1,
      variationName: "Warm Grain",
    });

    expect(prompt).toContain("attached example image (Image 1)");
    expect(prompt).not.toContain("Additional user direction:");
    expect(prompt).toContain("background treatment");
    expect(prompt).not.toContain("solid pure white (#FFFFFF) background");
  });
});
