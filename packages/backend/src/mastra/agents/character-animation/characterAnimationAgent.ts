import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BadRequestException, Injectable } from "@nestjs/common";
import type {
  CharacterAnimationPoseKey,
  CharacterAnimationProvider,
} from "@resync-game-framework/api";
import {
  buildCharacterAnimationStrips,
  buildCharacterPosePrompt,
  CHARACTER_ANIMATION_CELL_HEIGHT,
  CHARACTER_ANIMATION_CELL_WIDTH,
  CHARACTER_ANIMATION_CLIP_SPECS,
  CHARACTER_ANIMATION_PIVOT,
  CHARACTER_ANIMATION_POSE_SPECS,
  type CharacterAnimationPoseSpec,
  cutoutExteriorWhite,
  prepareReferenceCanvas,
} from "src/asset-classes/character-animation/characterAnimationComposer";
import { CHARACTER_ANIMATION_STORAGE } from "src/asset-classes/character-animation/characterAnimationStorage";
import type { StoredCharacterAnimationManifest } from "src/asset-classes/character-animation/readCharacterAnimations";
import { writeAssetDirectoryAtomically } from "src/asset-classes/shared/writeAssetDirectoryAtomically";
import {
  deleteImageFiles,
  GenerateImageToolService,
} from "src/mastra/tools/generateImageTool.service";
import { GenerationAbortCoordinator } from "../generationAbort.coordinator";
import { throwIfAborted } from "../generationCancelled";
import type { QueryableAgent } from "../queryableAgent";

const DATA_URL_PATTERN = /^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i;
const MAX_PARALLEL_POSES = 4;

/** Input for one character animation generation run. */
export interface CharacterAnimationInput {
  generationId: string;
  prompt: string;
  provider: CharacterAnimationProvider;
  sourceImageDataUrl: string;
  title: string;
}

/** Result of one character animation generation run. */
export interface CharacterAnimationResult {
  id: string;
  title: string;
}

/**
 * Turns a single character drawing into a full animated sprite package:
 * cuts out exterior white while preserving the original drawing untouched as
 * Frame 0, paints 7 style-matched poses in bounded parallel batches, and
 * assembles portrait plus idle/walk/dodge/hit transparent horizontal strips.
 */
@Injectable()
export class CharacterAnimationAgent
  implements QueryableAgent<CharacterAnimationInput, CharacterAnimationResult>
{
  public constructor(
    private readonly generateImageTool: GenerateImageToolService,
    private readonly generationAbort: GenerationAbortCoordinator,
  ) {}

  /**
   * Stops an in-flight character animation generation across processes.
   * @param generationId - Id passed to {@link CharacterAnimationAgent.query}
   * @returns Whether the stop was recorded
   */
  public abort(generationId: string): Promise<boolean> {
    return this.generationAbort.stop(generationId);
  }

  /**
   * Generates all 7 poses from the uploaded drawing, composes the portrait and
   * four animation strips, and publishes the package atomically.
   * @param input - Source data URL, optional notes/title, provider, and generation id
   * @returns Stored folder id and display title
   */
  public async query(
    input: CharacterAnimationInput,
  ): Promise<CharacterAnimationResult> {
    return this.generationAbort.run(input.generationId, async (abortSignal) => {
      const workDir = await mkdtemp(join(tmpdir(), "char-anim-"));
      const generatedFiles: string[] = [];

      try {
        throwIfAborted(abortSignal);
        const sourceBuffer = decodeImageDataUrl(input.sourceImageDataUrl);
        const neutralCutout = await cutoutExteriorWhite(sourceBuffer, {
          refineEnclosedPockets: true,
        });
        const referenceCanvas = await prepareReferenceCanvas(neutralCutout);
        const referencePath = join(workDir, "reference.png");
        await writeFile(referencePath, referenceCanvas);

        const poseCutouts = {} as Record<CharacterAnimationPoseKey, Buffer>;
        for (
          let index = 0;
          index < CHARACTER_ANIMATION_POSE_SPECS.length;
          index += MAX_PARALLEL_POSES
        ) {
          throwIfAborted(abortSignal);
          const batch = CHARACTER_ANIMATION_POSE_SPECS.slice(
            index,
            index + MAX_PARALLEL_POSES,
          );
          const settled = await Promise.all(
            batch.map((spec) =>
              this.generatePose(
                spec,
                input,
                referencePath,
                generatedFiles,
                abortSignal,
              ),
            ),
          );
          for (const entry of settled) {
            poseCutouts[entry.key] = entry.cutout;
          }
        }

        throwIfAborted(abortSignal);
        const { portrait, strips } = await buildCharacterAnimationStrips(
          neutralCutout,
          poseCutouts,
        );

        const title =
          input.title.trim() === "" ? "Animated Character" : input.title.trim();
        const manifest: StoredCharacterAnimationManifest = {
          clips: CHARACTER_ANIMATION_CLIP_SPECS.map((clip) => ({
            clipKey: clip.clipKey,
            durationsMs: clip.durationsMs,
            file: `${clip.clipKey}-strip.png`,
            frameCount: clip.frames.length,
            frameHeight: CHARACTER_ANIMATION_CELL_HEIGHT,
            frameWidth: CHARACTER_ANIMATION_CELL_WIDTH,
            loop: clip.loop,
          })),
          createdAt: new Date().toISOString(),
          frameHeight: CHARACTER_ANIMATION_CELL_HEIGHT,
          frameWidth: CHARACTER_ANIMATION_CELL_WIDTH,
          id: input.generationId,
          pivot: CHARACTER_ANIMATION_PIVOT,
          portraitFile: "portrait.png",
          poses: CHARACTER_ANIMATION_POSE_SPECS.map((spec) => ({
            file: `poses/${spec.key}.png`,
            key: spec.key,
            label: spec.label,
          })),
          prompt: input.prompt,
          provider: input.provider,
          sourceFile: "source.png",
          title,
        };

        await writeAssetDirectoryAtomically(
          CHARACTER_ANIMATION_STORAGE.filePath(input.generationId),
          async (stagingDir) => {
            await mkdir(join(stagingDir, "poses"), { recursive: true });
            await writeFile(join(stagingDir, "source.png"), sourceBuffer);
            await writeFile(join(stagingDir, "portrait.png"), portrait);
            for (const clip of CHARACTER_ANIMATION_CLIP_SPECS) {
              await writeFile(
                join(stagingDir, `${clip.clipKey}-strip.png`),
                strips[clip.clipKey],
              );
            }
            for (const spec of CHARACTER_ANIMATION_POSE_SPECS) {
              await writeFile(
                join(stagingDir, "poses", `${spec.key}.png`),
                poseCutouts[spec.key],
              );
            }
            await writeFile(
              join(stagingDir, "manifest.json"),
              JSON.stringify(manifest, null, 2),
            );
          },
        );

        return { id: input.generationId, title };
      } finally {
        await deleteImageFiles(generatedFiles).catch(() => undefined);
        await rm(workDir, { force: true, recursive: true }).catch(
          () => undefined,
        );
      }
    });
  }

  /** Paints one style-matched pose from the staged reference drawing and trims it. */
  private async generatePose(
    spec: CharacterAnimationPoseSpec,
    input: CharacterAnimationInput,
    referencePath: string,
    generatedFiles: string[],
    abortSignal: AbortSignal,
  ): Promise<{ cutout: Buffer; key: CharacterAnimationPoseKey }> {
    const result = await this.generateImageTool.generate(
      {
        aspectRatio: "1:1",
        imageSize: "1K",
        images: [
          {
            name: spec.label,
            prompt: buildCharacterPosePrompt(spec, input.prompt),
          },
        ],
        provider: input.provider,
        referenceFilePaths: [referencePath],
        taskProfile: "precision-edit",
        useFirstImageAsReference: false,
      },
      abortSignal,
    );
    const filePath = result.images[0]?.filePath;
    if (!filePath) {
      throw new Error(`Pose "${spec.key}" did not return an image.`);
    }
    generatedFiles.push(filePath);
    const rawPose = await readFile(filePath);
    const cutout = await cutoutExteriorWhite(rawPose, {
      refineEnclosedPockets: true,
    });
    return { cutout, key: spec.key };
  }
}

/** Decodes a PNG, JPEG, or WebP base64 data URL into a raw image buffer. */
function decodeImageDataUrl(dataUrl: string): Buffer {
  const match = DATA_URL_PATTERN.exec(dataUrl.trim());
  const base64 = match?.[2];
  if (!base64) {
    throw new BadRequestException(
      "Source image must be a base64 PNG, JPEG, or WebP data URL.",
    );
  }
  return Buffer.from(base64, "base64");
}
