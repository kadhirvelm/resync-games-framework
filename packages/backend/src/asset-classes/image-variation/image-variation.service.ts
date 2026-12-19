import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  OnModuleInit,
  Optional,
} from "@nestjs/common";
import {
  IMAGE_VARIATION_ASPECT_RATIOS,
  IMAGE_VARIATION_BACKGROUND_MODES,
  IMAGE_VARIATION_COUNT_BOUNDS,
  IMAGE_VARIATION_EXAMPLE_BOUNDS,
  IMAGE_VARIATION_PROVIDERS,
  type ImageVariationAspectRatio,
  type ImageVariationBackgroundMode,
  type ImageVariationProvider,
  type ImageVariationServiceApi,
} from "@resync-game-framework/api";
import { ConfigurationService } from "src/configuration/configuration.service";
import {
  ASSET_GENERATION_JOB_TIMEOUT_MS,
  GenerationQueueService,
} from "src/generation-queue/generationQueue.service";
import { ImageVariationAgent } from "src/mastra/agents/image-variation/imageVariationAgent";
import { requireGenerationId } from "../shared/requireGenerationId";
import { IMAGE_VARIATION_STORAGE } from "./imageVariationStorage";
import { readImageVariation, readImageVariations } from "./readImageVariations";

const MAX_PROMPT_LENGTH = 2000;

interface QueuedImageVariation {
  aspectRatio: ImageVariationAspectRatio;
  backgroundMode: ImageVariationBackgroundMode;
  exampleImageDataUrls: string[];
  generationId: string;
  prompt: string;
  provider: ImageVariationProvider;
  variationCount: number;
}

/** Generates and lists image variation sets built from drawn or uploaded examples. */
@Injectable()
export class ImageVariationService implements OnModuleInit {
  public constructor(
    private readonly agent: ImageVariationAgent,
    private readonly configurationService: ConfigurationService,
    @Optional()
    private readonly generationQueue?: GenerationQueueService,
  ) {}

  /** Registers this asset class on worker-enabled processes. */
  public onModuleInit(): void {
    this.generationQueue?.register(
      "image-variation",
      (input: QueuedImageVariation) => this.executeGeneration(input),
      {
        onTimeout: (input) => this.agent.abort(input.generationId),
        timeoutMs: ASSET_GENERATION_JOB_TIMEOUT_MS,
      },
    );
  }

  /**
   * Stops an in-flight image-variation generation.
   * @param payload - Client generation id
   * @returns Whether the stop was recorded
   */
  public async cancel(
    payload: ImageVariationServiceApi["cancel"]["payload"],
  ): Promise<ImageVariationServiceApi["cancel"]["response"]> {
    const generationId = requireGenerationId(payload.generationId);
    const [queued, active] = await Promise.all([
      this.generationQueue?.cancel(generationId) ?? false,
      this.agent.abort(generationId),
    ]);
    return { stopped: queued || active };
  }

  /**
   * Durably queues one image-variation generation without waiting for completion.
   * @param payload - Example data URLs, optional guidance, count, background mode, and provider
   * @returns Resolves after the job is recorded in the queue
   */
  public async enqueue(
    payload: ImageVariationServiceApi["generate"]["payload"],
  ): Promise<void> {
    const input = this.prepareGeneration(payload);
    if (!this.generationQueue) {
      throw new InternalServerErrorException(
        "Asset generation queue is unavailable.",
      );
    }
    await this.generationQueue.enqueue(
      "image-variation",
      input.generationId,
      input,
    );
  }

  /**
   * Generates a batch of variations from example images and returns the stored set.
   * @param payload - Example data URLs, optional guidance, count, background mode, and provider
   * @returns Newly stored image-variation set
   */
  public async generate(
    payload: ImageVariationServiceApi["generate"]["payload"],
  ): Promise<ImageVariationServiceApi["generate"]["response"]> {
    const input = this.prepareGeneration(payload);
    if (this.generationQueue) {
      return this.generationQueue.enqueueAndWait(
        "image-variation",
        input.generationId,
        input,
      );
    }
    return this.executeGeneration(input);
  }

  /**
   * Lists stored image-variation sets, newest first.
   * @returns Stored image-variation sets
   */
  public async list(): Promise<ImageVariationServiceApi["list"]["response"]> {
    return {
      imageVariations: await readImageVariations(
        IMAGE_VARIATION_STORAGE.rootPath(),
        this.getPublicBaseUrl(),
      ),
    };
  }

  private prepareGeneration(
    payload: ImageVariationServiceApi["generate"]["payload"],
  ): QueuedImageVariation {
    return {
      aspectRatio: resolveAspectRatio(payload.aspectRatio),
      backgroundMode: resolveBackgroundMode(payload.backgroundMode),
      exampleImageDataUrls: requireExampleDataUrls(
        payload.exampleImageDataUrls,
      ),
      generationId: requireGenerationId(payload.generationId),
      prompt: normalizePrompt(payload.prompt),
      provider: resolveProvider(payload.provider),
      variationCount: resolveVariationCount(payload.variationCount),
    };
  }

  private async executeGeneration(
    input: QueuedImageVariation,
  ): Promise<ImageVariationServiceApi["generate"]["response"]> {
    const existing = await readImageVariation(
      IMAGE_VARIATION_STORAGE.rootPath(),
      input.generationId,
      this.getPublicBaseUrl(),
    );
    if (existing !== undefined) {
      return existing;
    }

    const { id } = await this.agent.query({
      aspectRatio: input.aspectRatio,
      backgroundMode: input.backgroundMode,
      exampleImageDataUrls: input.exampleImageDataUrls,
      generationId: input.generationId,
      prompt: input.prompt,
      provider: input.provider,
      variationCount: input.variationCount,
    });

    const asset = await readImageVariation(
      IMAGE_VARIATION_STORAGE.rootPath(),
      id,
      this.getPublicBaseUrl(),
    );
    if (asset === undefined) {
      throw new InternalServerErrorException(
        `Image variation set ${id} was generated but could not be read back.`,
      );
    }
    return asset;
  }

  private getPublicBaseUrl(): string {
    return IMAGE_VARIATION_STORAGE.publicUrl(
      this.configurationService.get("BACKEND_API_URL"),
    );
  }
}

function requireExampleDataUrls(raw: unknown): string[] {
  if (!Array.isArray(raw)) {
    throw new BadRequestException(
      "exampleImageDataUrls must be an array of image data URLs.",
    );
  }
  if (
    raw.length < IMAGE_VARIATION_EXAMPLE_BOUNDS.min ||
    raw.length > IMAGE_VARIATION_EXAMPLE_BOUNDS.max
  ) {
    throw new BadRequestException(
      `Provide between ${IMAGE_VARIATION_EXAMPLE_BOUNDS.min} and ${IMAGE_VARIATION_EXAMPLE_BOUNDS.max} example images.`,
    );
  }

  return raw.map((entry, index) => {
    if (typeof entry !== "string" || !entry.trim().startsWith("data:image/")) {
      throw new BadRequestException(
        `Example image ${index + 1} must be a valid base64 image data URL.`,
      );
    }
    return entry.trim();
  });
}

function normalizePrompt(raw: unknown): string {
  if (raw === undefined || raw === null) {
    return "";
  }
  if (typeof raw !== "string") {
    throw new BadRequestException("prompt must be a string.");
  }
  const trimmed = raw.trim();
  if (trimmed.length > MAX_PROMPT_LENGTH) {
    throw new BadRequestException(
      `prompt must be at most ${MAX_PROMPT_LENGTH} characters.`,
    );
  }
  return trimmed;
}

function resolveVariationCount(raw: unknown): number {
  if (raw === undefined) {
    return IMAGE_VARIATION_COUNT_BOUNDS.default;
  }
  if (
    typeof raw !== "number" ||
    !Number.isInteger(raw) ||
    raw < IMAGE_VARIATION_COUNT_BOUNDS.min ||
    raw > IMAGE_VARIATION_COUNT_BOUNDS.max
  ) {
    throw new BadRequestException(
      `variationCount must be an integer between ${IMAGE_VARIATION_COUNT_BOUNDS.min} and ${IMAGE_VARIATION_COUNT_BOUNDS.max}.`,
    );
  }
  return raw;
}

function resolveAspectRatio(raw: unknown): ImageVariationAspectRatio {
  if (raw === undefined) {
    return "1:1";
  }
  if (
    typeof raw === "string" &&
    (IMAGE_VARIATION_ASPECT_RATIOS as readonly string[]).includes(raw)
  ) {
    return raw as ImageVariationAspectRatio;
  }
  throw new BadRequestException(
    `aspectRatio must be one of: ${IMAGE_VARIATION_ASPECT_RATIOS.join(", ")}.`,
  );
}

function resolveBackgroundMode(raw: unknown): ImageVariationBackgroundMode {
  if (raw === undefined) {
    return "transparent";
  }
  if (
    typeof raw === "string" &&
    (IMAGE_VARIATION_BACKGROUND_MODES as readonly string[]).includes(raw)
  ) {
    return raw as ImageVariationBackgroundMode;
  }
  throw new BadRequestException(
    `backgroundMode must be one of: ${IMAGE_VARIATION_BACKGROUND_MODES.join(", ")}.`,
  );
}

function resolveProvider(raw: unknown): ImageVariationProvider {
  if (raw === undefined) {
    return "gemini";
  }
  if (
    typeof raw === "string" &&
    (IMAGE_VARIATION_PROVIDERS as readonly string[]).includes(raw)
  ) {
    return raw as ImageVariationProvider;
  }
  throw new BadRequestException(
    `provider must be one of: ${IMAGE_VARIATION_PROVIDERS.join(", ")}.`,
  );
}
