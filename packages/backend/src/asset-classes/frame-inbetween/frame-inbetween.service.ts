import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  OnModuleInit,
  Optional,
} from "@nestjs/common";
import {
  FRAME_INBETWEEN_COUNT_BOUNDS,
  FRAME_INBETWEEN_PROVIDERS,
  type FrameInbetweenProvider,
  type FrameInbetweenServiceApi,
} from "@resync-game-framework/api";
import { ConfigurationService } from "src/configuration/configuration.service";
import {
  ASSET_GENERATION_JOB_TIMEOUT_MS,
  GenerationQueueService,
} from "src/generation-queue/generationQueue.service";
import { FrameInbetweenAgent } from "src/mastra/agents/frame-inbetween/frameInbetweenAgent";
import { requireGenerationId } from "../shared/requireGenerationId";
import { requireGenerationPrompt } from "../shared/requireGenerationPrompt";
import { FRAME_INBETWEEN_STORAGE } from "./frameInbetweenStorage";
import { readFrameInbetween, readFrameInbetweens } from "./readFrameInbetweens";

const DEFAULT_FPS = 8;

/** Generates and lists keyframe-interpolated animation strips. */
@Injectable()
export class FrameInbetweenService implements OnModuleInit {
  public constructor(
    private readonly agent: FrameInbetweenAgent,
    private readonly configurationService: ConfigurationService,
    @Optional()
    private readonly generationQueue?: GenerationQueueService,
  ) {}

  /** Registers this asset class on worker-enabled processes. */
  public onModuleInit(): void {
    this.generationQueue?.register(
      "frame-inbetween",
      (input: QueuedFrameInbetween) => this.executeGeneration(input),
      {
        onTimeout: (input) => this.agent.abort(input.generationId),
        timeoutMs: ASSET_GENERATION_JOB_TIMEOUT_MS,
      },
    );
  }

  /**
   * Stops an in-flight frame-inbetween generation.
   * @param payload - Client generation id
   * @returns Whether the stop was recorded
   */
  public async cancel(
    payload: FrameInbetweenServiceApi["cancel"]["payload"],
  ): Promise<FrameInbetweenServiceApi["cancel"]["response"]> {
    const generationId = requireGenerationId(payload.generationId);
    const [queued, active] = await Promise.all([
      this.generationQueue?.cancel(generationId) ?? false,
      this.agent.abort(generationId),
    ]);
    return { stopped: queued || active };
  }

  /**
   * Durably queues one frame-inbetween generation without waiting for completion.
   * @param payload - Keyframes, motion prompt, and optional frame count/provider
   * @returns Resolves after the job is recorded in the queue
   */
  public async enqueue(
    payload: FrameInbetweenServiceApi["generate"]["payload"],
  ): Promise<void> {
    const input = this.prepareGeneration(payload);
    if (!this.generationQueue) {
      throw new InternalServerErrorException(
        "Asset generation queue is unavailable.",
      );
    }
    await this.generationQueue.enqueue(
      "frame-inbetween",
      input.generationId,
      input,
    );
  }

  /**
   * Generates intermediate frames between two keyframes, normalizes the strip,
   * and returns the stored asset.
   * @param payload - Keyframes, motion prompt, and optional frame count/provider
   * @returns Newly stored frame-inbetween asset
   */
  public async generate(
    payload: FrameInbetweenServiceApi["generate"]["payload"],
  ): Promise<FrameInbetweenServiceApi["generate"]["response"]> {
    const input = this.prepareGeneration(payload);
    if (this.generationQueue) {
      return this.generationQueue.enqueueAndWait(
        "frame-inbetween",
        input.generationId,
        input,
      );
    }
    return this.executeGeneration(input);
  }

  /**
   * Lists stored frame-inbetween assets, newest first.
   * @returns Stored frame-inbetween assets
   */
  public async list(): Promise<FrameInbetweenServiceApi["list"]["response"]> {
    return {
      frameInbetweens: await readFrameInbetweens(
        FRAME_INBETWEEN_STORAGE.rootPath(),
        this.getPublicBaseUrl(),
      ),
    };
  }

  private prepareGeneration(
    payload: FrameInbetweenServiceApi["generate"]["payload"],
  ): QueuedFrameInbetween {
    const startFrameDataUrl = requireKeyframeDataUrl(
      payload.startFrameDataUrl,
      "Upload a starting keyframe image.",
    );
    const endFrameDataUrl = requireKeyframeDataUrl(
      payload.endFrameDataUrl,
      "Upload an ending keyframe image.",
    );
    const inbetweenCount = resolveInbetweenCount(payload.inbetweenCount);
    const fps = resolveFps(payload.fps);
    const provider = resolveProvider(payload.provider);

    return {
      endFrameDataUrl,
      fps,
      generationId: requireGenerationId(payload.generationId),
      inbetweenCount,
      loop: Boolean(payload.loop),
      prompt: requireGenerationPrompt(
        payload.prompt,
        "Describe the motion between the two keyframes.",
      ),
      provider,
      startFrameDataUrl,
    };
  }

  private async executeGeneration(
    input: QueuedFrameInbetween,
  ): Promise<FrameInbetweenServiceApi["generate"]["response"]> {
    const existing = await readFrameInbetween(
      FRAME_INBETWEEN_STORAGE.rootPath(),
      input.generationId,
      this.getPublicBaseUrl(),
    );
    if (existing !== undefined) {
      return existing;
    }

    const { id } = await this.agent.query({
      endFrameDataUrl: input.endFrameDataUrl,
      fps: input.fps,
      generationId: input.generationId,
      inbetweenCount: input.inbetweenCount,
      loop: input.loop,
      prompt: input.prompt,
      provider: input.provider,
      startFrameDataUrl: input.startFrameDataUrl,
    });

    const asset = await readFrameInbetween(
      FRAME_INBETWEEN_STORAGE.rootPath(),
      id,
      this.getPublicBaseUrl(),
    );
    if (asset === undefined) {
      throw new InternalServerErrorException(
        `Frame in-between ${id} was generated but could not be read back.`,
      );
    }
    return asset;
  }

  private getPublicBaseUrl(): string {
    return FRAME_INBETWEEN_STORAGE.publicUrl(
      this.configurationService.get("BACKEND_API_URL"),
    );
  }
}

function requireKeyframeDataUrl(value: unknown, message: string): string {
  if (typeof value !== "string" || !value.trim().startsWith("data:image/")) {
    throw new BadRequestException(message);
  }
  return value.trim();
}

function resolveInbetweenCount(raw: unknown): number {
  if (raw === undefined) {
    return FRAME_INBETWEEN_COUNT_BOUNDS.default;
  }
  if (
    typeof raw !== "number" ||
    !Number.isInteger(raw) ||
    raw < FRAME_INBETWEEN_COUNT_BOUNDS.min ||
    raw > FRAME_INBETWEEN_COUNT_BOUNDS.max
  ) {
    throw new BadRequestException(
      `inbetweenCount must be an integer between ${FRAME_INBETWEEN_COUNT_BOUNDS.min} and ${FRAME_INBETWEEN_COUNT_BOUNDS.max}.`,
    );
  }
  return raw;
}

function resolveFps(raw: unknown): number {
  if (raw === undefined) {
    return DEFAULT_FPS;
  }
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw < 1 || raw > 30) {
    throw new BadRequestException("fps must be a number between 1 and 30.");
  }
  return Math.round(raw);
}

function resolveProvider(raw: unknown): FrameInbetweenProvider {
  if (raw === undefined) {
    return "gemini";
  }
  if (
    typeof raw === "string" &&
    (FRAME_INBETWEEN_PROVIDERS as readonly string[]).includes(raw)
  ) {
    return raw as FrameInbetweenProvider;
  }
  throw new BadRequestException(
    `provider must be one of: ${FRAME_INBETWEEN_PROVIDERS.join(", ")}.`,
  );
}

interface QueuedFrameInbetween {
  endFrameDataUrl: string;
  fps: number;
  generationId: string;
  inbetweenCount: number;
  loop: boolean;
  prompt: string;
  provider: FrameInbetweenProvider;
  startFrameDataUrl: string;
}
