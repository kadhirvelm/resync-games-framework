import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
} from "@nestjs/common";
import type { FrameInbetweenProvider } from "@resync-game-framework/api";
import sharp from "sharp";
import { buildFrameInbetweenPrompt } from "src/asset-classes/frame-inbetween/buildFrameInbetweenPrompts";
import { FRAME_INBETWEEN_STORAGE } from "src/asset-classes/frame-inbetween/frameInbetweenStorage";
import { normalizeFrameSequence } from "src/asset-classes/frame-inbetween/normalizeFrameSequence";
import type { StoredFrameInbetweenManifest } from "src/asset-classes/frame-inbetween/readFrameInbetweens";
import { writeAssetDirectoryAtomically } from "src/asset-classes/shared/writeAssetDirectoryAtomically";
import {
  deleteImageFiles,
  GenerateImageToolService,
} from "src/mastra/tools/generateImageTool.service";
import { ModelService } from "src/model/model.service";
import { GenerationAbortCoordinator } from "../generationAbort.coordinator";
import { throwIfAborted } from "../generationCancelled";
import type { QueryableAgent } from "../queryableAgent";

const STYLE_PLANNER_MODEL = "gpt-6.3-astra";

const DATA_URL_PATTERN = /^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i;

/** Input for one keyframe in-betweening run. */
export interface FrameInbetweenInput {
  endFrameDataUrl: string;
  fps: number;
  generationId: string;
  inbetweenCount: number;
  loop: boolean;
  prompt: string;
  provider: FrameInbetweenProvider;
  startFrameDataUrl: string;
}

/** Result of one keyframe in-betweening run. */
export interface FrameInbetweenResult {
  id: string;
  title: string;
}

interface InbetweenPlan {
  artStyleNotes: string;
  frameDescriptions: string[];
  title: string;
}

/**
 * Inspects two user-supplied keyframes, locks their art style, generates
 * intermediate frames in parallel via Nano Banana 3 (or GPT-Image-2.6), and
 * normalizes the full sequence onto a transparent horizontal strip.
 */
@Injectable()
export class FrameInbetweenAgent
  implements QueryableAgent<FrameInbetweenInput, FrameInbetweenResult>
{
  public constructor(
    private readonly modelService: ModelService,
    private readonly generateImageTool: GenerateImageToolService,
    private readonly generationAbort: GenerationAbortCoordinator,
  ) {}

  /**
   * Stops an in-flight frame-inbetween generation across processes.
   * @param generationId - Id passed to {@link FrameInbetweenAgent.query}
   * @returns Whether the stop was recorded
   */
  public abort(generationId: string): Promise<boolean> {
    return this.generationAbort.stop(generationId);
  }

  /**
   * Generates intermediate frames between `startFrameDataUrl` and `endFrameDataUrl`
   * and stores the normalized sequence.
   * @param input - Keyframes, motion prompt, frame count, and provider
   * @returns Stored asset id and title
   */
  public async query(
    input: FrameInbetweenInput,
  ): Promise<FrameInbetweenResult> {
    const startBuffer = await decodeDataUrlToPng(
      input.startFrameDataUrl,
      "startFrameDataUrl",
    );
    const endBuffer = await decodeDataUrlToPng(
      input.endFrameDataUrl,
      "endFrameDataUrl",
    );

    return this.generationAbort.run(input.generationId, async (signal) => {
      const workDir = await mkdtemp(join(tmpdir(), "resync-frame-inbetween-"));
      const generatedPaths: string[] = [];

      try {
        const startPath = join(workDir, "start.png");
        const endPath = join(workDir, "end.png");
        await Promise.all([
          writeFile(startPath, startBuffer),
          writeFile(endPath, endBuffer),
        ]);

        throwIfAborted(signal);
        const plan = await this.planInbetweenSequence(
          input,
          startBuffer,
          endBuffer,
          signal,
        );

        throwIfAborted(signal);
        const inbetweenPaths = await this.generateFramesInParallel(
          input,
          plan,
          [startPath, endPath],
          generatedPaths,
          signal,
        );

        throwIfAborted(signal);
        const normalized = await normalizeFrameSequence([
          startBuffer,
          ...inbetweenPaths,
          endBuffer,
        ]);

        const manifest = await this.saveSequence(input, plan, normalized);
        return { id: manifest.id, title: manifest.title };
      } finally {
        await deleteImageFiles(generatedPaths);
        await rm(workDir, { force: true, recursive: true }).catch(
          () => undefined,
        );
      }
    });
  }

  /**
   * Uses a vision-capable coordinator model to analyze the exact art style of
   * both keyframes and write explicit per-frame pose descriptions.
   */
  private async planInbetweenSequence(
    input: FrameInbetweenInput,
    startBuffer: Buffer,
    endBuffer: Buffer,
    abortSignal: AbortSignal,
  ): Promise<InbetweenPlan> {
    const schema = {
      additionalProperties: false,
      properties: {
        artStyleNotes: {
          description:
            "Detailed description of the exact art style in Image 1 and Image 2: medium (e.g. hand-drawn ink, pencil, watercolor, pixel art), brush texture, line weight, shading style, color palette, and proportions.",
          type: "string",
        },
        frameDescriptions: {
          description: `Exactly ${input.inbetweenCount} sequential intermediate pose descriptions progressing smoothly from Image 1 (0%) to Image 2 (100%).`,
          items: { type: "string" },
          maxItems: input.inbetweenCount,
          minItems: input.inbetweenCount,
          type: "array",
        },
        title: {
          description: "Short 2-5 word title for this animation.",
          type: "string",
        },
      },
      required: ["title", "artStyleNotes", "frameDescriptions"],
      type: "object",
    };

    const raw = await this.modelService.requestTextCompletion({
      abortSignal,
      inputFiles: [
        {
          base64: startBuffer.toString("base64"),
          description: "Image 1: Starting keyframe (0% progress)",
          mimeType: "image/png",
        },
        {
          base64: endBuffer.toString("base64"),
          description: "Image 2: Ending keyframe (100% progress)",
          mimeType: "image/png",
        },
      ],
      instructions:
        "You are an expert 2D animation director and keyframe in-betweener. Inspect Image 1 (start keyframe) and Image 2 (end keyframe). Capture their exact hand-drawn medium, stroke weight, texture, shading, proportions, and palette in artStyleNotes, then break the motion into evenly spaced intermediate poses.",
      model: STYLE_PLANNER_MODEL,
      prompt: `Motion prompt: ${input.prompt}\nGenerate a plan for ${input.inbetweenCount} intermediate frame(s) between Image 1 and Image 2.`,
      schema: {
        format: {
          name: "inbetween_plan",
          schema,
          strict: true,
          type: "json_schema",
        },
      },
      type: "open-ai",
    });

    if (
      typeof raw !== "object" ||
      raw === null ||
      !Array.isArray((raw as InbetweenPlan).frameDescriptions)
    ) {
      throw new InternalServerErrorException(
        "Frame in-between planner returned an invalid plan.",
      );
    }

    const plan = raw as InbetweenPlan;
    const descriptions = plan.frameDescriptions.slice(0, input.inbetweenCount);
    while (descriptions.length < input.inbetweenCount) {
      descriptions.push(
        `Smooth intermediate transition between Image 1 and Image 2 for: ${input.prompt}`,
      );
    }

    return {
      artStyleNotes: plan.artStyleNotes,
      frameDescriptions: descriptions,
      title: plan.title.trim() || "In-betweened motion",
    };
  }

  /**
   * Generates all intermediate frames concurrently so each frame gets the full
   * resolution budget and both keyframes as references.
   */
  private async generateFramesInParallel(
    input: FrameInbetweenInput,
    plan: InbetweenPlan,
    referenceFilePaths: string[],
    generatedPaths: string[],
    abortSignal: AbortSignal,
  ): Promise<string[]> {
    const results = await Promise.all(
      plan.frameDescriptions.map(async (frameDescription, index) => {
        const frameIndex = index + 1;
        const prompt = buildFrameInbetweenPrompt({
          artStyleNotes: plan.artStyleNotes,
          frameDescription,
          frameIndex,
          inbetweenCount: input.inbetweenCount,
          userPrompt: input.prompt,
        });

        const toolResult = await this.generateImageTool.generate(
          {
            aspectRatio: "1:1",
            imageSize: "1K",
            images: [
              {
                name: `frame-${frameIndex}`,
                notes: frameDescription.slice(0, 800),
                prompt,
              },
            ],
            provider: input.provider,
            referenceFilePaths,
            taskProfile: "multi-ref-consistency",
            theme: plan.artStyleNotes.slice(0, 600),
            useFirstImageAsReference: false,
          },
          abortSignal,
        );

        const first = toolResult.images[0];
        if (first === undefined) {
          throw new InternalServerErrorException(
            `Image tool returned no image for frame ${frameIndex}.`,
          );
        }
        generatedPaths.push(first.filePath);
        return first.filePath;
      }),
    );

    return results;
  }

  private async saveSequence(
    input: FrameInbetweenInput,
    plan: InbetweenPlan,
    normalized: Awaited<ReturnType<typeof normalizeFrameSequence>>,
  ): Promise<StoredFrameInbetweenManifest> {
    const frameFiles = normalized.frames.map(
      (_, index) => `frame-${String(index + 1).padStart(2, "0")}.png`,
    );
    const stripFile = "strip.png";
    const manifest: StoredFrameInbetweenManifest = {
      createdAt: new Date().toISOString(),
      fps: input.fps,
      frameCount: normalized.frames.length,
      frameFiles,
      frameHeight: normalized.frameHeight,
      frameWidth: normalized.frameWidth,
      id: input.generationId,
      inbetweenCount: input.inbetweenCount,
      loop: input.loop,
      prompt: input.prompt,
      stripFile,
      title: plan.title,
    };

    const files = [
      { contents: normalized.strip, name: stripFile },
      ...normalized.frames.map((contents, index) => ({
        contents,
        name: frameFiles[index] ?? `frame-${index + 1}.png`,
      })),
      { contents: JSON.stringify(manifest, null, 2), name: "manifest.json" },
    ];

    await writeAssetDirectoryAtomically(
      FRAME_INBETWEEN_STORAGE.filePath(input.generationId),
      async (pendingDirectory) => {
        await Promise.all(
          files.map((file) =>
            writeFile(join(pendingDirectory, file.name), file.contents),
          ),
        );
      },
    );
    return manifest;
  }
}

/**
 * Decodes a `data:image/...;base64,...` string and normalizes it to PNG bytes.
 * @param dataUrl - Uploaded keyframe data URL
 * @param fieldName - Payload field name for error messages
 * @returns PNG bytes
 * @throws BadRequestException when the data URL is invalid or unreadable
 */
async function decodeDataUrlToPng(
  dataUrl: string,
  fieldName: string,
): Promise<Buffer> {
  const match = DATA_URL_PATTERN.exec(dataUrl.trim());
  if (match === null) {
    throw new BadRequestException(
      `${fieldName} must be a valid base64 image data URL (PNG, JPEG, or WebP).`,
    );
  }
  const base64 = match[2];
  if (base64 === undefined || base64.length === 0) {
    throw new BadRequestException(`${fieldName} is empty.`);
  }

  try {
    const raw = Buffer.from(base64, "base64");
    return await sharp(raw).ensureAlpha().png().toBuffer();
  } catch {
    throw new BadRequestException(`${fieldName} is not a valid image.`);
  }
}
