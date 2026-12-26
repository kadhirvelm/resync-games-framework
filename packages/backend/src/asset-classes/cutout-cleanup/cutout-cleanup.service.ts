import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  OnModuleInit,
  Optional,
} from "@nestjs/common";
import {
  CUTOUT_CLEANUP_PRESETS,
  type CutoutCleanupOptions,
  type CutoutCleanupPreset,
  type CutoutCleanupServiceApi,
} from "@resync-game-framework/api";
import sharp from "sharp";
import { ConfigurationService } from "src/configuration/configuration.service";
import {
  ASSET_GENERATION_JOB_TIMEOUT_MS,
  GenerationQueueService,
} from "src/generation-queue/generationQueue.service";
import {
  cleanupWhiteCutoutImage,
  resolveCutoutCleanupOptions,
} from "../shared/cleanupWhiteCutout";
import { requireGenerationId } from "../shared/requireGenerationId";
import { writeAssetDirectoryAtomically } from "../shared/writeAssetDirectoryAtomically";
import { CUTOUT_CLEANUP_STORAGE } from "./cutoutCleanupStorage";
import {
  readCutoutCleanup,
  readCutoutCleanups,
  type StoredCutoutCleanupManifest,
} from "./readCutoutCleanups";

const DATA_URL_PREFIX = /^data:image\/(png|jpeg|jpg|webp);base64,/i;
const MAX_PROMPT_LENGTH = 2000;
const MAX_TITLE_LENGTH = 100;
const MAX_FRAME_WIDTH = 4096;

interface QueuedCutoutCleanup {
  generationId: string;
  options: CutoutCleanupOptions;
  prompt: string;
  sourceImageDataUrl: string;
  title: string;
}

/** Deterministically removes trapped white pockets and halos on sprites and strips. */
@Injectable()
export class CutoutCleanupService implements OnModuleInit {
  public constructor(
    private readonly configurationService: ConfigurationService,
    @Optional()
    private readonly generationQueue?: GenerationQueueService,
  ) {}

  /** Registers this asset class on worker-enabled processes. */
  public onModuleInit(): void {
    this.generationQueue?.register(
      "cutout-cleanup",
      (input: QueuedCutoutCleanup) => this.executeCleanup(input),
      {
        timeoutMs: ASSET_GENERATION_JOB_TIMEOUT_MS,
      },
    );
  }

  /**
   * Cancels a queued cutout cleanup job when still pending.
   * @param payload - Client generation id
   * @returns Whether a queued job was stopped
   */
  public async cancel(
    payload: CutoutCleanupServiceApi["cancel"]["payload"],
  ): Promise<CutoutCleanupServiceApi["cancel"]["response"]> {
    const generationId = requireGenerationId(payload.generationId);
    const queued = (await this.generationQueue?.cancel(generationId)) ?? false;
    return { stopped: queued };
  }

  /**
   * Durably queues one cutout cleanup without blocking HTTP.
   * @param payload - Source image/strip data URL and optional cleanup settings
   * @returns Resolves after BullMQ records the job
   */
  public async enqueue(
    payload: CutoutCleanupServiceApi["generate"]["payload"],
  ): Promise<void> {
    const input = this.prepareCleanup(payload);
    if (!this.generationQueue) {
      throw new InternalServerErrorException(
        "Asset generation queue is unavailable.",
      );
    }
    await this.generationQueue.enqueue(
      "cutout-cleanup",
      input.generationId,
      input,
    );
  }

  /**
   * Cleans enclosed white background pockets and matte halos on an image or strip.
   * @param payload - Source image/strip data URL and optional cleanup settings
   * @returns Stored before/after cutout asset and metrics
   */
  public async generate(
    payload: CutoutCleanupServiceApi["generate"]["payload"],
  ): Promise<CutoutCleanupServiceApi["generate"]["response"]> {
    const input = this.prepareCleanup(payload);
    if (this.generationQueue) {
      return this.generationQueue.enqueueAndWait(
        "cutout-cleanup",
        input.generationId,
        input,
      );
    }
    return this.executeCleanup(input);
  }

  /**
   * Lists stored cutout cleanup results, newest first.
   * @returns Hydrated list response
   */
  public async list(): Promise<CutoutCleanupServiceApi["list"]["response"]> {
    return {
      cutoutCleanups: await readCutoutCleanups(
        CUTOUT_CLEANUP_STORAGE.rootPath(),
        this.getPublicBaseUrl(),
      ),
    };
  }

  /** Validates caller input into a serializable queue payload. */
  private prepareCleanup(
    payload: CutoutCleanupServiceApi["generate"]["payload"],
  ): QueuedCutoutCleanup {
    const generationId = requireGenerationId(payload.generationId);
    const sourceImageDataUrl = requireSourceImageDataUrl(
      payload.sourceImageDataUrl,
    );
    const preset = requirePreset(payload.preset);
    const defringePasses = requireDefringePasses(payload.defringePasses);
    const frameWidth = requireOptionalFrameWidth(payload.frameWidth);
    const preserveSparkles = requireOptionalBoolean(
      payload.preserveSparkles,
      "preserveSparkles",
      true,
    );
    const stripExteriorWhite = requireOptionalBoolean(
      payload.stripExteriorWhite,
      "stripExteriorWhite",
      false,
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

    return {
      generationId,
      options: resolveCutoutCleanupOptions({
        defringePasses,
        frameWidth,
        preserveSparkles,
        preset,
        stripExteriorWhite,
      }),
      prompt,
      sourceImageDataUrl,
      title: title || "Cleaned cutout",
    };
  }

  /** Executes one idempotent cutout cleanup and publishes it atomically. */
  private async executeCleanup(
    input: QueuedCutoutCleanup,
  ): Promise<CutoutCleanupServiceApi["generate"]["response"]> {
    const existing = await readCutoutCleanup(
      CUTOUT_CLEANUP_STORAGE.rootPath(),
      input.generationId,
      this.getPublicBaseUrl(),
    );
    if (existing) return existing;

    const sourceBytes = decodeDataUrl(input.sourceImageDataUrl);
    const beforePng = await sharp(sourceBytes).ensureAlpha().png().toBuffer();
    const cleaned = await cleanupWhiteCutoutImage(beforePng, input.options);
    const manifest: StoredCutoutCleanupManifest = {
      afterFile: "after.png",
      beforeFile: "before.png",
      createdAt: new Date().toISOString(),
      frameHeight: cleaned.frameHeight,
      frameWidth: cleaned.frameWidth,
      id: input.generationId,
      options: input.options,
      prompt: input.prompt,
      stats: cleaned.stats,
      title: input.title,
    };

    const outputDir = CUTOUT_CLEANUP_STORAGE.filePath(input.generationId);
    await writeAssetDirectoryAtomically(outputDir, async (pendingDir) => {
      await Promise.all([
        writeFile(join(pendingDir, manifest.beforeFile), beforePng),
        writeFile(join(pendingDir, manifest.afterFile), cleaned.buffer),
        writeFile(
          join(pendingDir, "manifest.json"),
          JSON.stringify(manifest, null, 2),
        ),
      ]);
    });

    const asset = await readCutoutCleanup(
      CUTOUT_CLEANUP_STORAGE.rootPath(),
      input.generationId,
      this.getPublicBaseUrl(),
    );
    if (asset === undefined) {
      throw new InternalServerErrorException(
        `Cutout cleanup ${input.generationId} was saved but could not be read back.`,
      );
    }
    return asset;
  }

  /** @returns Absolute public URL of the cutout-cleanups folder */
  private getPublicBaseUrl(): string {
    return CUTOUT_CLEANUP_STORAGE.publicUrl(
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

function decodeDataUrl(dataUrl: string): Buffer {
  const match = DATA_URL_PREFIX.exec(dataUrl);
  if (!match) {
    throw new BadRequestException(
      "sourceImageDataUrl must be a base64 PNG, JPEG, or WebP data URL.",
    );
  }
  return Buffer.from(dataUrl.slice(match[0].length), "base64");
}

function requirePreset(value: unknown): CutoutCleanupPreset {
  if (value === undefined || value === null) return "white-body-character";
  if (
    typeof value === "string" &&
    CUTOUT_CLEANUP_PRESETS.some((candidate) => candidate === value)
  ) {
    return value as CutoutCleanupPreset;
  }
  throw new BadRequestException(
    `Preset must be one of: ${CUTOUT_CLEANUP_PRESETS.join(", ")}.`,
  );
}

function requireDefringePasses(value: unknown): number {
  if (value === undefined || value === null) return 2;
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < 0 ||
    value > 3
  ) {
    throw new BadRequestException(
      "defringePasses must be an integer between 0 and 3.",
    );
  }
  return value;
}

function requireOptionalFrameWidth(value: unknown): number | undefined {
  if (value === undefined || value === null) return undefined;
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value <= 0 ||
    value > MAX_FRAME_WIDTH
  ) {
    throw new BadRequestException(
      `frameWidth must be a positive integer up to ${MAX_FRAME_WIDTH}.`,
    );
  }
  return value;
}

function requireOptionalBoolean(
  value: unknown,
  label: string,
  fallback: boolean,
): boolean {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== "boolean") {
    throw new BadRequestException(`${label} must be a boolean.`);
  }
  return value;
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
