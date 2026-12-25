import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  OnModuleInit,
  Optional,
} from "@nestjs/common";
import {
  NPC_CHARACTER_PROVIDERS,
  type NpcCharacterProvider,
  type NpcCharacterServiceApi,
} from "@resync-game-framework/api";
import { ConfigurationService } from "src/configuration/configuration.service";
import {
  ASSET_GENERATION_JOB_TIMEOUT_MS,
  GenerationQueueService,
} from "src/generation-queue/generationQueue.service";
import { NpcCharacterAgent } from "src/mastra/agents/npc-character/npcCharacterAgent";
import { requireGenerationId } from "../shared/requireGenerationId";
import { NPC_CHARACTER_STORAGE } from "./npcCharacterStorage";
import { readNpcCharacter, readNpcCharacters } from "./readNpcCharacters";

const DATA_URL_PREFIX = /^data:image\/(png|jpeg|jpg|webp);base64,/i;
const MAX_PROMPT_LENGTH = 2000;
const MAX_TITLE_LENGTH = 100;

interface QueuedNpcCharacter {
  generationId: string;
  prompt: string;
  provider: NpcCharacterProvider;
  sourceImageDataUrl: string;
  title: string;
}

/** Generates and lists NPC dialog portrait + full-body world character kits. */
@Injectable()
export class NpcCharacterService implements OnModuleInit {
  public constructor(
    private readonly agent: NpcCharacterAgent,
    private readonly configurationService: ConfigurationService,
    @Optional()
    private readonly generationQueue?: GenerationQueueService,
  ) {}

  /** Registers this asset class on worker-enabled processes. */
  public onModuleInit(): void {
    this.generationQueue?.register(
      "npc-character",
      (input: QueuedNpcCharacter) => this.executeGeneration(input),
      {
        onTimeout: (input) => this.agent.abort(input.generationId),
        timeoutMs: ASSET_GENERATION_JOB_TIMEOUT_MS,
      },
    );
  }

  /**
   * Stops an in-flight NPC character generation.
   * @param payload - Client generation id
   * @returns Whether a queued or active run was stopped
   */
  public async cancel(
    payload: NpcCharacterServiceApi["cancel"]["payload"],
  ): Promise<NpcCharacterServiceApi["cancel"]["response"]> {
    const generationId = requireGenerationId(payload.generationId);
    const [queued, active] = await Promise.all([
      this.generationQueue?.cancel(generationId) ?? false,
      this.agent.abort(generationId),
    ]);
    return { stopped: queued || active };
  }

  /**
   * Durably queues one NPC character generation without blocking HTTP.
   * @param payload - Shoulders-up drawing data URL, optional title/notes, and provider
   * @returns Resolves after BullMQ records the job
   */
  public async enqueue(
    payload: NpcCharacterServiceApi["generate"]["payload"],
  ): Promise<void> {
    const input = this.prepareGeneration(payload);
    if (!this.generationQueue) {
      throw new InternalServerErrorException(
        "Asset generation queue is unavailable.",
      );
    }
    await this.generationQueue.enqueue(
      "npc-character",
      input.generationId,
      input,
    );
  }

  /**
   * Generates animated dialog portrait strips and a matching full-body world sprite kit.
   * @param payload - Shoulders-up drawing data URL, optional title/notes, and provider
   * @returns Stored NPC character asset
   */
  public async generate(
    payload: NpcCharacterServiceApi["generate"]["payload"],
  ): Promise<NpcCharacterServiceApi["generate"]["response"]> {
    const input = this.prepareGeneration(payload);
    if (this.generationQueue) {
      return this.generationQueue.enqueueAndWait(
        "npc-character",
        input.generationId,
        input,
      );
    }
    return this.executeGeneration(input);
  }

  /**
   * Lists stored NPC character packages, newest first.
   * @returns Hydrated list response
   */
  public async list(): Promise<NpcCharacterServiceApi["list"]["response"]> {
    return {
      npcCharacters: await readNpcCharacters(
        NPC_CHARACTER_STORAGE.rootPath(),
        this.getPublicBaseUrl(),
      ),
    };
  }

  /** Validates caller input into a serializable queue payload. */
  private prepareGeneration(
    payload: NpcCharacterServiceApi["generate"]["payload"],
  ): QueuedNpcCharacter {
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

  /** Executes one idempotent NPC character generation. */
  private async executeGeneration(
    input: QueuedNpcCharacter,
  ): Promise<NpcCharacterServiceApi["generate"]["response"]> {
    const existing = await readNpcCharacter(
      NPC_CHARACTER_STORAGE.rootPath(),
      input.generationId,
      this.getPublicBaseUrl(),
    );
    if (existing) return existing;

    const { id } = await this.agent.query(input);
    const asset = await readNpcCharacter(
      NPC_CHARACTER_STORAGE.rootPath(),
      id,
      this.getPublicBaseUrl(),
    );
    if (asset === undefined) {
      throw new InternalServerErrorException(
        `NPC character ${id} was generated but could not be read back.`,
      );
    }
    return asset;
  }

  /** @returns Absolute public URL of the npc-characters folder */
  private getPublicBaseUrl(): string {
    return NPC_CHARACTER_STORAGE.publicUrl(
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

function requireProvider(value: unknown): NpcCharacterProvider {
  if (value === undefined || value === null) return "gemini";
  if (
    typeof value === "string" &&
    NPC_CHARACTER_PROVIDERS.some((candidate) => candidate === value)
  ) {
    return value as NpcCharacterProvider;
  }
  throw new BadRequestException(
    `Provider must be one of: ${NPC_CHARACTER_PROVIDERS.join(", ")}.`,
  );
}
