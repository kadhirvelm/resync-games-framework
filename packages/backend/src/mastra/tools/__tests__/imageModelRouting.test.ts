import { describe, expect, test } from "bun:test";
import {
  BACKEND_IMAGE_MODELS,
  inferImageTaskProfile,
  routeImageModel,
} from "../imageModelRouting";

describe("imageModelRouting", () => {
  test("preserves legacy defaults when a concrete provider is supplied without taskProfile", () => {
    const gemini = routeImageModel({ provider: "gemini" });
    expect(gemini.provider).toBe("gemini");
    expect(gemini.model).toBe(BACKEND_IMAGE_MODELS.geminiNanoBanana3);
    expect(gemini.profile).toBe("provider-default");

    const openAi = routeImageModel({ provider: "open-ai" });
    expect(openAi.provider).toBe("open-ai");
    expect(openAi.model).toBe(BACKEND_IMAGE_MODELS.openAiSunburst);
    expect(openAi.profile).toBe("provider-default");
  });

  test("selects task-optimal models within an explicitly chosen provider", () => {
    expect(
      routeImageModel({ provider: "gemini", taskProfile: "fast-draft" }).model,
    ).toBe(BACKEND_IMAGE_MODELS.geminiFlashLite);
    expect(
      routeImageModel({ provider: "gemini", taskProfile: "workhorse" }).model,
    ).toBe(BACKEND_IMAGE_MODELS.geminiNanoBanana21);
    expect(
      routeImageModel({ provider: "gemini", taskProfile: "complex-reasoning" })
        .model,
    ).toBe(BACKEND_IMAGE_MODELS.geminiPro);
    expect(
      routeImageModel({ provider: "open-ai", taskProfile: "fast-draft" }).model,
    ).toBe(BACKEND_IMAGE_MODELS.openAiFlare);
    expect(
      routeImageModel({ provider: "open-ai", taskProfile: "workhorse" }).model,
    ).toBe(BACKEND_IMAGE_MODELS.openAiFlare);
    expect(
      routeImageModel({ provider: "open-ai", taskProfile: "illustration-hero" })
        .model,
    ).toBe(BACKEND_IMAGE_MODELS.openAiSunburst);
  });

  test("auto-routes transparency, sprites, and cutouts to Nano Banana 3", () => {
    const decision = routeImageModel({
      prompt: "A glowing potion icon on a transparent background",
      provider: "auto",
    });
    expect(decision.provider).toBe("gemini");
    expect(decision.model).toBe(BACKEND_IMAGE_MODELS.geminiNanoBanana3);
    expect(decision.profile).toBe("precision-edit");
  });

  test("auto-routes anchor/multi-reference batches to Nano Banana 3", () => {
    const decision = routeImageModel({
      prompt: "A bronze sentinel standing in four stages",
      provider: "auto",
      usesFirstImageAsReference: true,
    });
    expect(decision.provider).toBe("gemini");
    expect(decision.model).toBe(BACKEND_IMAGE_MODELS.geminiNanoBanana3);
    expect(decision.profile).toBe("multi-ref-consistency");
  });

  test("auto-routes painterly backdrops and typography to GPT Image 2.6 Sunburst", () => {
    const backdrop = routeImageModel({
      prompt: "A wide soft watercolor battle room backdrop with lanterns",
      provider: "auto",
    });
    expect(backdrop.provider).toBe("open-ai");
    expect(backdrop.model).toBe(BACKEND_IMAGE_MODELS.openAiSunburst);
    expect(backdrop.profile).toBe("illustration-hero");

    const poster = routeImageModel({
      prompt: "A vintage travel poster with bold typography",
      provider: "auto",
    });
    expect(poster.provider).toBe("open-ai");
    expect(poster.model).toBe(BACKEND_IMAGE_MODELS.openAiSunburst);
    expect(poster.profile).toBe("typography-layout");
  });

  test("auto-routes quick 1K drafts without refs to Flash-Lite", () => {
    const draft = routeImageModel({
      imageSize: "1K",
      prompt: "Quick thumbnail draft of a lantern",
      provider: "auto",
    });
    expect(draft.provider).toBe("gemini");
    expect(draft.model).toBe(BACKEND_IMAGE_MODELS.geminiFlashLite);
    expect(draft.profile).toBe("fast-draft");

    expect(
      inferImageTaskProfile({
        imageSize: "2K",
        prompt: "Quick thumbnail draft of a lantern",
      }),
    ).toBe("workhorse");
  });

  test("defaults generic requests to Nano Banana 2.1 workhorse", () => {
    const generic = routeImageModel({
      prompt: "A brass lantern hanging from an oak beam",
    });
    expect(generic.provider).toBe("gemini");
    expect(generic.model).toBe(BACKEND_IMAGE_MODELS.geminiNanoBanana21);
    expect(generic.profile).toBe("workhorse");
  });
});
