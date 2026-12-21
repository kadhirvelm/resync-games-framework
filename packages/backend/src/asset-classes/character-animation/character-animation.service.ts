import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  OnModuleInit,
  Optional,
} from "@nestjs/common";
import {
  CHARACTER_ANIMATION_PROVIDERS,
  type CharacterAnimationProvider,
  type CharacterAnimationServiceApi,
} from "@resync-game-framework/api";
import { ConfigurationService } from "src/configuration/configuration.service";
import {
  ASSET_GENERATION_JOB_TIMEOUT_MS,
  GenerationQueueService,
} from "src/generation-queue/generationQueue.service";
import { CharacterAnimationAgent } from "src/mastra/agents/character-animation/characterAnimationAgent";
import { requireGenerationId } from "../shared/requireGenerationId";
import { CHARACTER_ANIMATION_STORAGE } from "./characterAnimationStorage";
import {
  readCharacterAnimation,
  readCharacterAnimations,
} from "./readCharacterAnimations";

const DATA_URL_PREFIX = /^data:image\/(png|jpeg|jpg|webp);base64,/i;
const MAX_PROMPT_LENGTH = 2000;
const MAX_TITLE_LENGTH = 100;

interface QueuedCharacterAnimation {
  generationId: string;
  prompt: string;
  provider: CharacterAnimationProvider;
  sourceImageDataUrl: string;
  title: string;
}

/** Generates and lists animated character sets built from a single drawing. */
@Injectable()
export class CharacterAnimationService implements OnModuleInit {
  public constructor(
    private readonly agent: CharacterAnimationAgent,
    private readonly configurationService: ConfigurationService,
    @Optional()
    private readonly generationQueue?: GenerationQueueService,
  ) {}

  /** Registers this asset class on worker-enabled processes. */
  public onModuleInit(): void {
    this.generationQueue?.register(
      "character-animation",
      (input: QueuedCharacterAnimation) => this.executeGeneration(input),
      {
        onTimeout: (input) => this.agent.abort(input.generationId),
        timeoutMs: ASSET_GENERATION_JOB_TIMEOUT_MS,
      },
    );
  }

  /**
   * Stops an in-flight character animation generation.
   * @param payload - Client generation id
   * @returns Whether a queued or active run was stopped
   */
  public async cancel(
    payload: CharacterAnimationServiceApi["cancel"]["payload"],
  ): Promise<CharacterAnimationServiceApi["cancel"]["response"]> {
    const generationId = requireGenerationId(payload.generationId);
    const [queued, active] = await Promise.all([
      this.generationQueue?.cancel(generationId) ?? false,
      this.agent.abort(generationId),
    ]);
    return { stopped: queued || active };
  }

  /**
   * Durably queues one character animation generation without blocking HTTP.
   * @param payload - Source drawing data URL, optional title/notes, and provider
   * @returns Resolves after BullMQ records the job
   */
  public async enqueue(
    payload: CharacterAnimationServiceApi["generate"]["payload"],
  ): Promise<void> {
    const input = this.prepareGeneration(payload);
    if (!this.generationQueue) {
      throw new InternalServerErrorException(
        "Asset generation queue is unavailable.",
      );
    }
    await this.generationQueue.enqueue(
      "character-animation",
      input.generationId,
      input,
    );
  }

  /**
   * Generates a portrait plus idle/walk/dodge/hit animation strips from one drawing.
   * @param payload - Source drawing data URL, optional title/notes, and provider
   * @returns Stored character animation asset
   */
  public async generate(
    payload: CharacterAnimationServiceApi["generate"]["payload"],
  ): Promise<CharacterAnimationServiceApi["generate"]["response"]> {
    const input = this.prepareGeneration(payload);
    if (this.generationQueue) {
      return this.generationQueue.enqueueAndWait(
        "character-animation",
        input.generationId,
        input,
      );
    }
    return this.executeGeneration(input);
  }

  /**
   * Lists stored character animation sets, newest first.
   * @returns Hydrated list response
   */
  public async list(): Promise<
    CharacterAnimationServiceApi["list"]["response"]
  > {
    return {
      characterAnimations: await readCharacterAnimations(
        CHARACTER_ANIMATION_STORAGE.rootPath(),
        this.getPublicBaseUrl(),
      ),
    };
  }

  /** Validates caller input into a serializable queue payload. */
  private prepareGeneration(
    payload: CharacterAnimationServiceApi["generate"]["payload"],
  ): QueuedCharacterAnimation {
    const generationId = requireGenerationId(payload.generationId);
    const sourceImageDataUrl = requireSourceImageDataUrl(
      payload.sourceImageDataUrl,
    );
    const prompt = normalizeOptionalText(
      payload.prompt,
      MAX_PROMPT_LENGTH,
      "Notes",
    );
    const title = normalizeOptionalText(
      payload.title,
      MAX_TITLE_LENGTH,
      "Title",
    );
    const provider = requireProvider(payload.provider);
    return {
      generationId,
      prompt,
      provider,
      sourceImageDataUrl,
      title,
    };
  }

  /** Executes one idempotent character animation generation. */
  private async executeGeneration(
    input: QueuedCharacterAnimation,
  ): Promise<CharacterAnimationServiceApi["generate"]["response"]> {
    const existing = await readCharacterAnimation(
      CHARACTER_ANIMATION_STORAGE.rootPath(),
      input.generationId,
      this.getPublicBaseUrl(),
    );
    if (existing) return existing;

    const { id } = await this.agent.query(input);
    const asset = await readCharacterAnimation(
      CHARACTER_ANIMATION_STORAGE.rootPath(),
      id,
      this.getPublicBaseUrl(),
    );
    if (asset === undefined) {
      throw new InternalServerErrorException(
        `Character animation ${id} was generated but could not be read back.`,
      );
    }
    return asset;
  }

  /** @returns Absolute public URL of the character-animations folder */
  private getPublicBaseUrl(): string {
    return CHARACTER_ANIMATION_STORAGE.publicUrl(
      this.configurationService.get("BACKEND_API_URL"),
    );
  }
}

function requireSourceImageDataUrl(value: unknown): string {
  if (typeof value !== "string" || !DATA_URL_PREFIX.test(value.trim())) {
    throw new BadRequestException(
      "sourceImageDataUrl must be a base64 PNG, JPEG, or WebP data URL.",
    );
  }
  return value.trim();
}

function normalizeOptionalText(
  value: unknown,
  maxLength: number,
  label: string,
): string {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") {
    throw new BadRequestException(`${label} must be a string.`);
  }
  const trimmed = value.trim();
  if (trimmed.length > maxLength) {
    throw new BadRequestException(
      `${label} must be at most ${maxLength} characters.`,
    );
  }
  return trimmed;
}

function requireProvider(value: unknown): CharacterAnimationProvider {
  if (value === undefined || value === null) return "gemini";
  if (
    typeof value === "string" &&
    CHARACTER_ANIMATION_PROVIDERS.some((candidate) => candidate === value)
  ) {
    return value as CharacterAnimationProvider;
  }
  throw new BadRequestException(
    `Provider must be one of: ${CHARACTER_ANIMATION_PROVIDERS.join(", ")}.`,
  );
}
