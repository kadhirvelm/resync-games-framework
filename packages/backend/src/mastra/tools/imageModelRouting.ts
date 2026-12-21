/** Supported backend image generation providers. */
export type ConcreteImageProvider = "gemini" | "open-ai";

/** Provider selector accepted by the generate-image tool. */
export type ImageProviderChoice = ConcreteImageProvider | "auto";

/** Task profiles used to route image requests to the strongest fitting model. */
export const IMAGE_TASK_PROFILES = [
  "precision-edit",
  "multi-ref-consistency",
  "illustration-hero",
  "typography-layout",
  "fast-draft",
  "workhorse",
  "complex-reasoning",
] as const;

/** One image task profile for automatic or explicit model selection. */
export type ImageTaskProfile = (typeof IMAGE_TASK_PROFILES)[number];

/** Backend image model ids currently wired in ModelService. */
export const BACKEND_IMAGE_MODELS = {
  geminiFlashLite: "gemini-3.1-flash-lite-image",
  geminiNanoBanana3: "gemini-nano-banana-3",
  geminiNanoBanana21: "gemini-nano-banana-2.1",
  geminiPro: "gemini-3-pro-image",
  openAiFlare: "gpt-image-2.6-flare",
  openAiSunburst: "gpt-image-2.6-sunburst",
} as const;

/** Default model when a concrete provider is passed with no taskProfile. */
export const DEFAULT_PROVIDER_MODELS: Record<ConcreteImageProvider, string> = {
  gemini: BACKEND_IMAGE_MODELS.geminiNanoBanana3,
  "open-ai": BACKEND_IMAGE_MODELS.openAiSunburst,
};

/** Input signals evaluated by {@link routeImageModel}. */
export interface ImageModelRouteInput {
  imageSize?: "1K" | "2K";
  prompt?: string;
  provider?: ImageProviderChoice;
  referenceCount?: number;
  taskProfile?: ImageTaskProfile;
  usesFirstImageAsReference?: boolean;
}

/** Resolved provider, model id, and short rationale. */
export interface ImageModelRouteDecision {
  model: string;
  profile: ImageTaskProfile | "provider-default";
  provider: ConcreteImageProvider;
  reason: string;
}

const PRECISION_PATTERN =
  /\b(transparent|transparency|alpha|rgba|cutout|isolated|sprite|icon|sticker|mask|inpaint|layered svg|svg layer|background[- ]free|no background)\b/i;
const TYPOGRAPHY_PATTERN =
  /\b(typography|poster|infographic|diagram|menu|headline|billboard|signage|dense text|label|logo|ui mockup|card layout)\b/i;
const FAST_DRAFT_PATTERN =
  /\b(draft|thumbnail|quick|rough|sketch|prototype|brainstorm|placeholder|fast preview)\b/i;
const ILLUSTRATION_PATTERN =
  /\b(watercolor|painterly|illustration|backdrop|background|battle room|landscape|environment|scene|portrait|oil painting|concept art)\b/i;

const AUTO_PROFILE_ROUTES: Record<
  ImageTaskProfile,
  Omit<ImageModelRouteDecision, "profile">
> = {
  "complex-reasoning": {
    model: BACKEND_IMAGE_MODELS.geminiPro,
    provider: "gemini",
    reason: "Complex multi-turn reasoning and style+character consistency.",
  },
  "fast-draft": {
    model: BACKEND_IMAGE_MODELS.geminiFlashLite,
    provider: "gemini",
    reason: "Lowest latency and cost for rapid 1K drafts.",
  },
  "illustration-hero": {
    model: BACKEND_IMAGE_MODELS.openAiSunburst,
    provider: "open-ai",
    reason: "Rich painterly detail, lighting, and layout fidelity.",
  },
  "multi-ref-consistency": {
    model: BACKEND_IMAGE_MODELS.geminiNanoBanana3,
    provider: "gemini",
    reason: "Up to 14 reference images with high edit consistency (0.824).",
  },
  "precision-edit": {
    model: BACKEND_IMAGE_MODELS.geminiNanoBanana3,
    provider: "gemini",
    reason: "Native RGBA transparency (0.93), masks, and precise local edits.",
  },
  "typography-layout": {
    model: BACKEND_IMAGE_MODELS.openAiSunburst,
    provider: "open-ai",
    reason: "High-detail layout and dense typography rendering.",
  },
  workhorse: {
    model: BACKEND_IMAGE_MODELS.geminiNanoBanana21,
    provider: "gemini",
    reason: "High-efficiency default for 1K-4K multi-reference generation.",
  },
};

const GEMINI_PROFILE_MODELS: Record<ImageTaskProfile, string> = {
  "complex-reasoning": BACKEND_IMAGE_MODELS.geminiPro,
  "fast-draft": BACKEND_IMAGE_MODELS.geminiFlashLite,
  "illustration-hero": BACKEND_IMAGE_MODELS.geminiNanoBanana21,
  "multi-ref-consistency": BACKEND_IMAGE_MODELS.geminiNanoBanana3,
  "precision-edit": BACKEND_IMAGE_MODELS.geminiNanoBanana3,
  "typography-layout": BACKEND_IMAGE_MODELS.geminiNanoBanana3,
  workhorse: BACKEND_IMAGE_MODELS.geminiNanoBanana21,
};

const OPENAI_PROFILE_MODELS: Record<ImageTaskProfile, string> = {
  "complex-reasoning": BACKEND_IMAGE_MODELS.openAiSunburst,
  "fast-draft": BACKEND_IMAGE_MODELS.openAiFlare,
  "illustration-hero": BACKEND_IMAGE_MODELS.openAiSunburst,
  "multi-ref-consistency": BACKEND_IMAGE_MODELS.openAiSunburst,
  "precision-edit": BACKEND_IMAGE_MODELS.openAiSunburst,
  "typography-layout": BACKEND_IMAGE_MODELS.openAiSunburst,
  workhorse: BACKEND_IMAGE_MODELS.openAiFlare,
};

/**
 * Infers the best {@link ImageTaskProfile} from prompt text and reference counts.
 * @param input - Request signals to inspect
 * @returns Inferred task profile
 */
export function inferImageTaskProfile(
  input: Pick<
    ImageModelRouteInput,
    "imageSize" | "prompt" | "referenceCount" | "usesFirstImageAsReference"
  >,
): ImageTaskProfile {
  const prompt = input.prompt ?? "";
  const refCount = input.referenceCount ?? 0;

  if (PRECISION_PATTERN.test(prompt)) {
    return "precision-edit";
  }
  if (input.usesFirstImageAsReference || refCount >= 2) {
    return "multi-ref-consistency";
  }
  if (TYPOGRAPHY_PATTERN.test(prompt)) {
    return "typography-layout";
  }
  if (
    FAST_DRAFT_PATTERN.test(prompt) &&
    refCount === 0 &&
    input.imageSize !== "2K"
  ) {
    return "fast-draft";
  }
  if (ILLUSTRATION_PATTERN.test(prompt)) {
    return "illustration-hero";
  }
  return "workhorse";
}

/**
 * Selects the concrete backend provider and image model id for one generation call.
 * Preserves legacy default models when a concrete provider is given without a taskProfile.
 * @param input - Provider preference, optional taskProfile, prompt, and reference metadata
 * @returns Concrete provider, model id, selected profile, and short rationale
 */
export function routeImageModel(
  input: ImageModelRouteInput,
): ImageModelRouteDecision {
  const requestedProvider = input.provider ?? "auto";

  if (requestedProvider !== "auto" && input.taskProfile === undefined) {
    return {
      model: DEFAULT_PROVIDER_MODELS[requestedProvider],
      profile: "provider-default",
      provider: requestedProvider,
      reason: `Explicit ${requestedProvider} provider default.`,
    };
  }

  if (requestedProvider === "gemini" && input.taskProfile !== undefined) {
    return {
      model: GEMINI_PROFILE_MODELS[input.taskProfile],
      profile: input.taskProfile,
      provider: "gemini",
      reason: `Explicit gemini provider for ${input.taskProfile}.`,
    };
  }

  if (requestedProvider === "open-ai" && input.taskProfile !== undefined) {
    return {
      model: OPENAI_PROFILE_MODELS[input.taskProfile],
      profile: input.taskProfile,
      provider: "open-ai",
      reason: `Explicit open-ai provider for ${input.taskProfile}.`,
    };
  }

  const profile = input.taskProfile ?? inferImageTaskProfile(input);
  return {
    profile,
    ...AUTO_PROFILE_ROUTES[profile],
  };
}
