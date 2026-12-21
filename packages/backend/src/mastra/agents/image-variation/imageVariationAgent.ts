import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
} from "@nestjs/common";
import {
  IMAGE_VARIATION_EXAMPLE_BOUNDS,
  type ImageVariationAspectRatio,
  type ImageVariationBackgroundMode,
  type ImageVariationProvider,
} from "@resync-game-framework/api";
import sharp from "sharp";
import { buildImageVariationPrompt } from "src/asset-classes/image-variation/buildImageVariationPrompts";
import { IMAGE_VARIATION_STORAGE } from "src/asset-classes/image-variation/imageVariationStorage";
import type { StoredImageVariationManifest } from "src/asset-classes/image-variation/readImageVariations";
import { writeAssetDirectoryAtomically } from "src/asset-classes/shared/writeAssetDirectoryAtomically";
import { MIN_VISIBLE_ALPHA } from "src/asset-classes/sprite-sheet/spriteEdgeMatte";
import {
  type RgbaImage,
  removeBackground,
} from "src/asset-classes/sprite-sheet/spriteFrameGeometry";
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
const MAX_PARALLEL_GENERATIONS = 4;
const ENCLOSED_BACKGROUND_FRACTION = 0.01;

/** Input for one image-variation generation run. */
export interface ImageVariationInput {
  aspectRatio: ImageVariationAspectRatio;
  backgroundMode: ImageVariationBackgroundMode;
  exampleImageDataUrls: string[];
  generationId: string;
  prompt: string;
  provider: ImageVariationProvider;
  variationCount: number;
}

/** Result of one image-variation generation run. */
export interface ImageVariationResult {
  id: string;
  title: string;
}

interface PlannedVariation {
  description: string;
  name: string;
}

interface VariationPlan {
  artStyleNotes: string;
  sharedConstraints: string;
  subjectSummary: string;
  title: string;
  variations: PlannedVariation[];
}

/**
 * Studies 1–6 user-supplied example images of the same subject, locks their
 * shared visual identity and drawing style, plans distinct variations, paints
 * them with all examples as multi-image references, and stores the set.
 */
@Injectable()
export class ImageVariationAgent
  implements QueryableAgent<ImageVariationInput, ImageVariationResult>
{
  public constructor(
    private readonly modelService: ModelService,
    private readonly generateImageTool: GenerateImageToolService,
    private readonly generationAbort: GenerationAbortCoordinator,
  ) {}

  /**
   * Stops an in-flight image-variation generation across processes.
   * @param generationId - Id passed to {@link ImageVariationAgent.query}
   * @returns Whether the stop was recorded
   */
  public abort(generationId: string): Promise<boolean> {
    return this.generationAbort.stop(generationId);
  }

  /**
   * Generates a batch of distinct, style-matched image variations from the
   * provided examples and persists both examples and variations atomically.
   * @param input - Examples, optional guidance, count, background mode, and provider
   * @returns Stored asset id and title
   */
  public async query(
    input: ImageVariationInput,
  ): Promise<ImageVariationResult> {
    validateExampleCount(input.exampleImageDataUrls);
    const exampleBuffers = await Promise.all(
      input.exampleImageDataUrls.map((dataUrl, index) =>
        decodeDataUrlToPng(dataUrl, `exampleImageDataUrls[${index}]`),
      ),
    );

    return this.generationAbort.run(input.generationId, async (signal) => {
      const workDir = await mkdtemp(join(tmpdir(), "resync-image-variation-"));
      const generatedPaths: string[] = [];

      try {
        const examplePaths = await Promise.all(
          exampleBuffers.map(async (buffer, index) => {
            const path = join(workDir, `example-${padIndex(index + 1)}.png`);
            await writeFile(path, buffer);
            return path;
          }),
        );

        throwIfAborted(signal);
        const plan = await this.planVariations(input, exampleBuffers, signal);

        throwIfAborted(signal);
        const variationPaths = await this.generateVariationsInBatches(
          input,
          plan,
          examplePaths,
          generatedPaths,
          signal,
        );

        throwIfAborted(signal);
        const processedVariations = await Promise.all(
          variationPaths.map((filePath) =>
            prepareVariationBuffer(filePath, input.backgroundMode),
          ),
        );

        const manifest = await this.saveVariationSet(
          input,
          plan,
          exampleBuffers,
          processedVariations,
        );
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
   * Uses a vision-capable model to extract the shared style, subject identity,
   * and variation axes from the examples, then emits one distinct plan per output.
   */
  private async planVariations(
    input: ImageVariationInput,
    exampleBuffers: readonly Buffer[],
    abortSignal: AbortSignal,
  ): Promise<VariationPlan> {
    const schema = {
      additionalProperties: false,
      properties: {
        artStyleNotes: {
          description:
            "Detailed description of the exact visual style shared across the examples: medium (ink sketch, pencil, watercolor, gouache, pixel art, etc.), line weight, texture, shading, palette harmony, and proportions.",
          type: "string",
        },
        sharedConstraints: {
          description:
            "What must remain consistent across every generated variation so all outputs feel like one cohesive game asset family (perspective, scale, stroke style, lighting, silhouette grammar).",
          type: "string",
        },
        subjectSummary: {
          description:
            "Concise summary of the type of thing shown across the examples (e.g. 'hand-drawn mossy meadow boulders' or 'whimsical sketchbook wildflowers').",
          type: "string",
        },
        title: {
          description: "Short 2-5 word title for this variation set.",
          type: "string",
        },
        variations: {
          description: `Exactly ${input.variationCount} distinct variation specs belonging to the same family as the examples, each noticeably different from the others and from exact copies of the examples.`,
          items: {
            additionalProperties: false,
            properties: {
              description: {
                description:
                  "Concrete visual description of this specific variation's shape, proportions, details, arrangement, and subtle color/texture accents.",
                type: "string",
              },
              name: {
                description: "Short 2-4 word label for this variation.",
                type: "string",
              },
            },
            required: ["name", "description"],
            type: "object",
          },
          maxItems: input.variationCount,
          minItems: input.variationCount,
          type: "array",
        },
      },
      required: [
        "title",
        "subjectSummary",
        "artStyleNotes",
        "sharedConstraints",
        "variations",
      ],
      type: "object",
    };

    const userNotes =
      input.prompt.trim() === ""
        ? "No extra constraints; infer the shared style and natural axes of variety directly from the examples."
        : input.prompt.trim();

    const raw = await this.modelService.requestTextCompletion({
      abortSignal,
      inputFiles: exampleBuffers.map((buffer, index) => ({
        base64: buffer.toString("base64"),
        description: `Example ${index + 1} of ${exampleBuffers.length}`,
        mimeType: "image/png",
      })),
      instructions:
        "You are an expert 2D game art director specializing in asset families and visual variety. Study the user's drawn or uploaded examples carefully. Identify what makes them the same kind of thing, lock their exact artistic medium and line/palette style, note the natural axes of variation shown across the examples, and plan distinct new variations that feel hand-crafted by the exact same artist for the same 2D game.",
      model: STYLE_PLANNER_MODEL,
      prompt: `Number of variations to plan: ${input.variationCount}\nUser direction: ${userNotes}`,
      schema: {
        format: {
          name: "image_variation_plan",
          schema,
          strict: true,
          type: "json_schema",
        },
      },
      type: "open-ai",
    });

    return normalizePlan(raw, input.variationCount, input.prompt);
  }

  /**
   * Generates variations in bounded concurrent batches so larger requests stay
   * fast without overwhelming image provider rate limits.
   */
  private async generateVariationsInBatches(
    input: ImageVariationInput,
    plan: VariationPlan,
    examplePaths: string[],
    generatedPaths: string[],
    abortSignal: AbortSignal,
  ): Promise<string[]> {
    const outputPaths: string[] = [];

    for (
      let start = 0;
      start < plan.variations.length;
      start += MAX_PARALLEL_GENERATIONS
    ) {
      throwIfAborted(abortSignal);
      const batch = plan.variations.slice(
        start,
        start + MAX_PARALLEL_GENERATIONS,
      );
      const batchPaths = await Promise.all(
        batch.map(async (variation, offset) => {
          const variationIndex = start + offset + 1;
          const prompt = buildImageVariationPrompt({
            artStyleNotes: plan.artStyleNotes,
            backgroundMode: input.backgroundMode,
            exampleCount: examplePaths.length,
            sharedConstraints: plan.sharedConstraints,
            subjectSummary: plan.subjectSummary,
            userPrompt: input.prompt,
            variationCount: input.variationCount,
            variationDescription: variation.description,
            variationIndex,
            variationName: variation.name,
          });

          const toolResult = await this.generateImageTool.generate(
            {
              aspectRatio: input.aspectRatio,
              imageSize: "1K",
              images: [
                {
                  name: `variation-${padIndex(variationIndex)}`,
                  notes: variation.description.slice(0, 800),
                  prompt,
                },
              ],
              provider: input.provider,
              referenceFilePaths: examplePaths,
              taskProfile: "multi-ref-consistency",
              theme: plan.artStyleNotes.slice(0, 600),
              useFirstImageAsReference: false,
            },
            abortSignal,
          );

          const first = toolResult.images[0];
          if (first === undefined) {
            throw new InternalServerErrorException(
              `Image tool returned no image for variation ${variationIndex}.`,
            );
          }
          generatedPaths.push(first.filePath);
          return first.filePath;
        }),
      );
      outputPaths.push(...batchPaths);
    }

    return outputPaths;
  }

  private async saveVariationSet(
    input: ImageVariationInput,
    plan: VariationPlan,
    exampleBuffers: readonly Buffer[],
    variationBuffers: readonly Buffer[],
  ): Promise<StoredImageVariationManifest> {
    const exampleFiles = exampleBuffers.map(
      (_, index) => `example-${padIndex(index + 1)}.png`,
    );
    const variationEntries = plan.variations.map((variation, index) => {
      const id = `variation-${padIndex(index + 1)}`;
      return {
        description: variation.description,
        file: `${id}.png`,
        id,
        name: variation.name,
      };
    });

    const manifest: StoredImageVariationManifest = {
      aspectRatio: input.aspectRatio,
      backgroundMode: input.backgroundMode,
      createdAt: new Date().toISOString(),
      exampleFiles,
      id: input.generationId,
      prompt: input.prompt,
      provider: input.provider,
      styleNotes: plan.artStyleNotes,
      title: plan.title,
      variations: variationEntries,
    };

    const files = [
      ...exampleBuffers.map((contents, index) => ({
        contents,
        name: exampleFiles[index] ?? `example-${padIndex(index + 1)}.png`,
      })),
      ...variationBuffers.map((contents, index) => ({
        contents,
        name:
          variationEntries[index]?.file ??
          `variation-${padIndex(index + 1)}.png`,
      })),
      { contents: JSON.stringify(manifest, null, 2), name: "manifest.json" },
    ];

    await writeAssetDirectoryAtomically(
      IMAGE_VARIATION_STORAGE.filePath(input.generationId),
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
 * Validates that the caller provided between min and max example images.
 * @param urls - Raw data URLs from the request
 * @throws BadRequestException when the array is empty or exceeds the limit
 */
function validateExampleCount(urls: readonly string[]): void {
  if (
    urls.length < IMAGE_VARIATION_EXAMPLE_BOUNDS.min ||
    urls.length > IMAGE_VARIATION_EXAMPLE_BOUNDS.max
  ) {
    throw new BadRequestException(
      `Provide between ${IMAGE_VARIATION_EXAMPLE_BOUNDS.min} and ${IMAGE_VARIATION_EXAMPLE_BOUNDS.max} example images.`,
    );
  }
}

/**
 * Validates and pads a planner response so the exact requested variation count is returned.
 * @param raw - Untrusted structured output from the planner model
 * @param variationCount - Exact number of variations requested
 * @param prompt - Optional user guidance for fallback entries
 * @returns Normalized variation plan
 */
function normalizePlan(
  raw: unknown,
  variationCount: number,
  prompt: string,
): VariationPlan {
  if (
    typeof raw !== "object" ||
    raw === null ||
    !Array.isArray((raw as VariationPlan).variations)
  ) {
    throw new InternalServerErrorException(
      "Image variation planner returned an invalid plan.",
    );
  }

  const candidate = raw as VariationPlan;
  const variations: PlannedVariation[] = candidate.variations
    .slice(0, variationCount)
    .map((item, index) => ({
      description:
        item.description?.trim() ||
        `Distinct variation ${index + 1} matching the provided examples.`,
      name: item.name?.trim() || `Variation ${index + 1}`,
    }));

  while (variations.length < variationCount) {
    const number = variations.length + 1;
    const suffix = prompt.trim() === "" ? "" : ` (${prompt.trim()})`;
    variations.push({
      description: `A distinct new member of the same visual family as the examples, with fresh silhouette and surface detail${suffix}.`,
      name: `Variation ${number}`,
    });
  }

  return {
    artStyleNotes:
      candidate.artStyleNotes?.trim() ||
      "Match the drawing medium, line weight, shading, and color palette of the examples.",
    sharedConstraints:
      candidate.sharedConstraints?.trim() ||
      "Keep perspective, scale, line quality, and palette family consistent across every variation.",
    subjectSummary:
      candidate.subjectSummary?.trim() ||
      "Related variations of the same illustrated game asset.",
    title: candidate.title?.trim() || "Image Variations",
    variations,
  };
}

/**
 * Decodes one generated variation image and keys out solid white backgrounds
 * when `backgroundMode` is `"transparent"`.
 * @param filePath - Path written by `generate-image`
 * @param backgroundMode - Desired output background handling
 * @returns Final PNG bytes ready for storage
 */
async function prepareVariationBuffer(
  filePath: string,
  backgroundMode: ImageVariationBackgroundMode,
): Promise<Buffer> {
  if (backgroundMode === "opaque") {
    return sharp(filePath).ensureAlpha().png().toBuffer();
  }

  const { data, info } = await sharp(filePath)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const image: RgbaImage = {
    data: new Uint8Array(data),
    height: info.height,
    width: info.width,
  };

  if (hasMeaningfulTransparency(image.data)) {
    stripFaintAlphaDust(image.data);
  } else {
    removeBackground(
      image,
      Math.round(image.width * image.height * ENCLOSED_BACKGROUND_FRACTION),
    );
  }

  return sharp(image.data, {
    raw: { channels: 4, height: image.height, width: image.width },
  })
    .png()
    .toBuffer();
}

function hasMeaningfulTransparency(data: Uint8Array): boolean {
  for (let i = 3; i < data.length; i += 4) {
    if ((data[i] ?? 255) < MIN_VISIBLE_ALPHA) {
      return true;
    }
  }
  return false;
}

function stripFaintAlphaDust(data: Uint8Array): void {
  for (let i = 3; i < data.length; i += 4) {
    if ((data[i] ?? 0) < MIN_VISIBLE_ALPHA) {
      data[i] = 0;
    }
  }
}

/**
 * Decodes a `data:image/...;base64,...` string and normalizes it to PNG bytes.
 * @param dataUrl - Drawn or uploaded example data URL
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

function padIndex(index: number): string {
  return String(index).padStart(2, "0");
}
