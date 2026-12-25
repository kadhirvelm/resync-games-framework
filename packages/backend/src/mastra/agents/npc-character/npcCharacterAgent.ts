import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BadRequestException, Injectable } from "@nestjs/common";
import type {
  NpcCharacterPoseKey,
  NpcCharacterProvider,
} from "@resync-game-framework/api";
import {
  buildNpcCharacterAssets,
  buildNpcPosePrompt,
  cutoutExteriorWhite,
  NPC_CHARACTER_CLIP_SPECS,
  NPC_CHARACTER_POSE_SPECS,
  NPC_PORTRAIT_CELL_SIZE,
  NPC_SOURCE_POSE_SPECS,
  NPC_WORLD_CELL_HEIGHT,
  NPC_WORLD_CELL_WIDTH,
  NPC_WORLD_FOLLOWUP_SPECS,
  NPC_WORLD_PIVOT,
  type NpcCharacterPoseSpec,
  prepareNpcReferenceCanvas,
} from "src/asset-classes/npc-character/npcCharacterComposer";
import { NPC_CHARACTER_STORAGE } from "src/asset-classes/npc-character/npcCharacterStorage";
import type { StoredNpcCharacterManifest } from "src/asset-classes/npc-character/readNpcCharacters";
import { writeAssetDirectoryAtomically } from "src/asset-classes/shared/writeAssetDirectoryAtomically";
import {
  deleteImageFiles,
  GenerateImageToolService,
} from "src/mastra/tools/generateImageTool.service";
import { GenerationAbortCoordinator } from "../generationAbort.coordinator";
import { throwIfAborted } from "../generationCancelled";
import type { QueryableAgent } from "../queryableAgent";

const DATA_URL_PATTERN = /^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i;

/** Input for one NPC character generation run. */
export interface NpcCharacterInput {
  generationId: string;
  prompt: string;
  provider: NpcCharacterProvider;
  sourceImageDataUrl: string;
  title: string;
}

/** Result of one NPC character generation run. */
export interface NpcCharacterResult {
  id: string;
  title: string;
}

/**
 * Converts a single shoulders-up NPC drawing into a complete dialog + world package:
 * 1. Keeps the exact uploaded drawing untouched as Frame 0 of the dialog portrait.
 * 2. Paints blink & talk shoulders-up edits + a matching full-body standing figure
 *    in parallel from the source bust reference.
 * 3. Paints full-body blink & welcoming greeting edits from the generated full-body
 *    pose so in-world animation frames stay visually locked together.
 * 4. Composes normalized transparent portrait strips (512×512 cells) and world NPC
 *    sprite/idle strip (240×272 cells, hero foot pivot) and publishes atomically.
 */
@Injectable()
export class NpcCharacterAgent
  implements QueryableAgent<NpcCharacterInput, NpcCharacterResult>
{
  public constructor(
    private readonly generateImageTool: GenerateImageToolService,
    private readonly generationAbort: GenerationAbortCoordinator,
  ) {}

  /**
   * Stops an in-flight NPC character generation across processes.
   * @param generationId - Id passed to {@link NpcCharacterAgent.query}
   * @returns Whether the stop was recorded
   */
  public abort(generationId: string): Promise<boolean> {
    return this.generationAbort.stop(generationId);
  }

  /**
   * Generates all 5 poses from the uploaded shoulders-up NPC drawing, composes
   * animated dialog portrait strips and full-body world sprites, and publishes
   * the package atomically.
   * @param input - Source data URL, optional role/outfit notes, title, provider, and generation id
   * @returns Stored folder id and display title
   */
  public async query(input: NpcCharacterInput): Promise<NpcCharacterResult> {
    return this.generationAbort.run(input.generationId, async (abortSignal) => {
      const workDir = await mkdtemp(join(tmpdir(), "npc-char-"));
      const generatedFiles: string[] = [];

      try {
        throwIfAborted(abortSignal);
        const sourceBuffer = decodeImageDataUrl(input.sourceImageDataUrl);
        const sourceCutout = await cutoutExteriorWhite(sourceBuffer);
        const portraitRefCanvas = await prepareNpcReferenceCanvas(
          sourceCutout,
          "portrait",
        );
        const portraitRefPath = join(workDir, "portrait-reference.png");
        await writeFile(portraitRefPath, portraitRefCanvas);

        // Batch 1: generate dialog blink, dialog talk, and full-body standing pose from the user's bust.
        const poseCutouts = {} as Record<NpcCharacterPoseKey, Buffer>;
        const batchOne = await Promise.all(
          NPC_SOURCE_POSE_SPECS.map((spec) =>
            this.generatePose(
              spec,
              input,
              portraitRefPath,
              generatedFiles,
              abortSignal,
            ),
          ),
        );
        for (const entry of batchOne) {
          poseCutouts[entry.key] = entry.cutout;
        }

        // Batch 2: derive world blink & greeting directly from `worldIdle` for rock-solid consistency.
        throwIfAborted(abortSignal);
        const worldRefCanvas = await prepareNpcReferenceCanvas(
          poseCutouts.worldIdle,
          "world",
        );
        const worldRefPath = join(workDir, "world-reference.png");
        await writeFile(worldRefPath, worldRefCanvas);

        const batchTwo = await Promise.all(
          NPC_WORLD_FOLLOWUP_SPECS.map((spec) =>
            this.generatePose(
              spec,
              input,
              worldRefPath,
              generatedFiles,
              abortSignal,
            ),
          ),
        );
        for (const entry of batchTwo) {
          poseCutouts[entry.key] = entry.cutout;
        }

        throwIfAborted(abortSignal);
        const { portrait, strips, worldSprite } = await buildNpcCharacterAssets(
          sourceCutout,
          poseCutouts,
        );

        const title =
          input.title.trim() === "" ? "NPC Character" : input.title.trim();
        const manifest: StoredNpcCharacterManifest = {
          clips: NPC_CHARACTER_CLIP_SPECS.map((clip) => ({
            clipKey: clip.clipKey,
            durationsMs: clip.durationsMs,
            file: clipFileName(clip.clipKey),
            frameCount: clip.frames.length,
            frameHeight: clip.frameHeight,
            frameWidth: clip.frameWidth,
            loop: clip.loop,
          })),
          createdAt: new Date().toISOString(),
          id: input.generationId,
          portraitFile: "portrait.png",
          portraitFrameHeight: NPC_PORTRAIT_CELL_SIZE,
          portraitFrameWidth: NPC_PORTRAIT_CELL_SIZE,
          portraitIdleStripFile: clipFileName("portraitIdle"),
          portraitTalkStripFile: clipFileName("portraitTalk"),
          poses: NPC_CHARACTER_POSE_SPECS.map((spec) => ({
            file: `poses/${spec.key}.png`,
            key: spec.key,
            label: spec.label,
          })),
          prompt: input.prompt,
          provider: input.provider,
          sourceFile: "source.png",
          title,
          worldFrameHeight: NPC_WORLD_CELL_HEIGHT,
          worldFrameWidth: NPC_WORLD_CELL_WIDTH,
          worldIdleStripFile: clipFileName("worldIdle"),
          worldPivot: NPC_WORLD_PIVOT,
          worldSpriteFile: "world-sprite.png",
        };

        await writeAssetDirectoryAtomically(
          NPC_CHARACTER_STORAGE.filePath(input.generationId),
          async (stagingDir) => {
            await mkdir(join(stagingDir, "poses"), { recursive: true });
            await writeFile(join(stagingDir, "source.png"), sourceBuffer);
            await writeFile(join(stagingDir, "portrait.png"), portrait);
            await writeFile(join(stagingDir, "world-sprite.png"), worldSprite);
            for (const clip of NPC_CHARACTER_CLIP_SPECS) {
              await writeFile(
                join(stagingDir, clipFileName(clip.clipKey)),
                strips[clip.clipKey],
              );
            }
            for (const spec of NPC_CHARACTER_POSE_SPECS) {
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

  /** Paints one reference-conditioned NPC pose and removes its flat white background. */
  private async generatePose(
    spec: NpcCharacterPoseSpec,
    input: NpcCharacterInput,
    referencePath: string,
    generatedFiles: string[],
    abortSignal: AbortSignal,
  ): Promise<{ cutout: Buffer; key: NpcCharacterPoseKey }> {
    const result = await this.generateImageTool.generate(
      {
        aspectRatio: "1:1",
        imageSize: "1K",
        images: [
          {
            name: spec.label,
            prompt: buildNpcPosePrompt(spec, input.prompt),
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
      throw new Error(`NPC pose "${spec.key}" did not return an image.`);
    }
    generatedFiles.push(filePath);
    const rawPose = await readFile(filePath);
    const cutout = await cutoutExteriorWhite(rawPose);
    return { cutout, key: spec.key };
  }
}

function clipFileName(
  clipKey: "portraitIdle" | "portraitTalk" | "worldIdle",
): string {
  switch (clipKey) {
    case "portraitIdle":
      return "portrait-idle-strip.png";
    case "portraitTalk":
      return "portrait-talk-strip.png";
    case "worldIdle":
      return "world-idle-strip.png";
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
