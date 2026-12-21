import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BadRequestException, Injectable } from "@nestjs/common";
import type {
  WeaponAttackProvider,
  WeaponAttackStyle,
  WeaponAttackVariantKey,
} from "@resync-game-framework/api";
import { cutoutExteriorWhite } from "src/asset-classes/character-animation/characterAnimationComposer";
import { writeAssetDirectoryAtomically } from "src/asset-classes/shared/writeAssetDirectoryAtomically";
import type { StoredWeaponAttackManifest } from "src/asset-classes/weapon-attack/readWeaponAttacks";
import {
  buildWeaponAttackOutputs,
  buildWeaponAttackPrompt,
  getWeaponAttackStyleDefaults,
  prepareWeaponReferenceCanvas,
  WEAPON_ATTACK_CELL_HEIGHT,
  WEAPON_ATTACK_CELL_WIDTH,
  WEAPON_ATTACK_STRIP_FRAME_COUNT,
  WEAPON_ATTACK_VARIANT_SPECS,
  type WeaponAttackVariantSpec,
} from "src/asset-classes/weapon-attack/weaponAttackComposer";
import { WEAPON_ATTACK_STORAGE } from "src/asset-classes/weapon-attack/weaponAttackStorage";
import {
  deleteImageFiles,
  GenerateImageToolService,
} from "src/mastra/tools/generateImageTool.service";
import { GenerationAbortCoordinator } from "../generationAbort.coordinator";
import { throwIfAborted } from "../generationCancelled";
import type { QueryableAgent } from "../queryableAgent";

const DATA_URL_PATTERN = /^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i;

/** Input for one weapon attack conversion run. */
export interface WeaponAttackInput {
  generationId: string;
  prompt: string;
  provider: WeaponAttackProvider;
  sourceImageDataUrl: string;
  title: string;
  weaponStyle: WeaponAttackStyle;
}

/** Result of one weapon attack conversion run. */
export interface WeaponAttackResult {
  id: string;
  title: string;
}

/**
 * Converts a single static weapon drawing into active in-game attack art:
 * preserves the untouched original as `source.png` + `icon.png`, generates
 * three style-matched horizontal right-facing variants (`held`, `attack`, and
 * isolated `effect` VFX/projectile) in parallel, and assembles a normalized
 * 3-frame `attack-strip.png` ready for live preview and game playback.
 */
@Injectable()
export class WeaponAttackAgent
  implements QueryableAgent<WeaponAttackInput, WeaponAttackResult>
{
  public constructor(
    private readonly generateImageTool: GenerateImageToolService,
    private readonly generationAbort: GenerationAbortCoordinator,
  ) {}

  /**
   * Stops an in-flight weapon attack generation across processes.
   * @param generationId - Id passed to {@link WeaponAttackAgent.query}
   * @returns Whether the stop was recorded
   */
  public abort(generationId: string): Promise<boolean> {
    return this.generationAbort.stop(generationId);
  }

  /**
   * Generates `held`, `attack`, and `effect` sprites from one weapon drawing,
   * composes the icon and 3-frame attack strip, and publishes atomically.
   * @param input - Source data URL, weapon style, optional notes/title, and provider
   * @returns Stored folder id and display title
   */
  public async query(input: WeaponAttackInput): Promise<WeaponAttackResult> {
    return this.generationAbort.run(input.generationId, async (abortSignal) => {
      const workDir = await mkdtemp(join(tmpdir(), "weapon-attack-"));
      const generatedFiles: string[] = [];

      try {
        throwIfAborted(abortSignal);
        const sourceBuffer = decodeImageDataUrl(input.sourceImageDataUrl);
        const neutralCutout = await cutoutExteriorWhite(sourceBuffer);
        const referenceCanvas =
          await prepareWeaponReferenceCanvas(neutralCutout);
        const referencePath = join(workDir, "reference.png");
        await writeFile(referencePath, referenceCanvas);

        const settled = await Promise.all(
          WEAPON_ATTACK_VARIANT_SPECS.map((spec) =>
            this.generateVariant(
              spec,
              input,
              referencePath,
              generatedFiles,
              abortSignal,
            ),
          ),
        );

        const variantCutouts = {} as Record<WeaponAttackVariantKey, Buffer>;
        for (const entry of settled) {
          variantCutouts[entry.key] = entry.cutout;
        }

        throwIfAborted(abortSignal);
        const outputs = await buildWeaponAttackOutputs(
          neutralCutout,
          variantCutouts,
        );
        const defaults = getWeaponAttackStyleDefaults(input.weaponStyle);
        const title =
          input.title.trim() === "" ? "Weapon Attack Set" : input.title.trim();

        const manifest: StoredWeaponAttackManifest = {
          attackFile: "attack.png",
          attackStripFile: "attack-strip.png",
          createdAt: new Date().toISOString(),
          effectFile: "effect.png",
          gripPivot: defaults.gripPivot,
          heldFile: "held.png",
          iconFile: "icon.png",
          id: input.generationId,
          muzzlePoint: defaults.muzzlePoint,
          prompt: input.prompt,
          provider: input.provider,
          sourceFile: "source.png",
          stripDurationsMs: defaults.stripDurationsMs,
          stripFrameCount: WEAPON_ATTACK_STRIP_FRAME_COUNT,
          stripFrameHeight: WEAPON_ATTACK_CELL_HEIGHT,
          stripFrameWidth: WEAPON_ATTACK_CELL_WIDTH,
          title,
          variants: WEAPON_ATTACK_VARIANT_SPECS.map((spec) => ({
            file: `variants/${spec.key}.png`,
            key: spec.key,
            label: spec.label,
          })),
          weaponStyle: input.weaponStyle,
        };

        await writeAssetDirectoryAtomically(
          WEAPON_ATTACK_STORAGE.filePath(input.generationId),
          async (stagingDir) => {
            await mkdir(join(stagingDir, "variants"), { recursive: true });
            await writeFile(join(stagingDir, "source.png"), sourceBuffer);
            await writeFile(join(stagingDir, "icon.png"), outputs.icon);
            await writeFile(join(stagingDir, "held.png"), outputs.held);
            await writeFile(join(stagingDir, "attack.png"), outputs.attack);
            await writeFile(join(stagingDir, "effect.png"), outputs.effect);
            await writeFile(
              join(stagingDir, "attack-strip.png"),
              outputs.attackStrip,
            );
            for (const spec of WEAPON_ATTACK_VARIANT_SPECS) {
              await writeFile(
                join(stagingDir, "variants", `${spec.key}.png`),
                variantCutouts[spec.key],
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

  /** Paints one style-matched active variant from the staged reference drawing and trims it. */
  private async generateVariant(
    spec: WeaponAttackVariantSpec,
    input: WeaponAttackInput,
    referencePath: string,
    generatedFiles: string[],
    abortSignal: AbortSignal,
  ): Promise<{ cutout: Buffer; key: WeaponAttackVariantKey }> {
    const result = await this.generateImageTool.generate(
      {
        aspectRatio: "16:9",
        imageSize: "1K",
        images: [
          {
            name: spec.label,
            prompt: buildWeaponAttackPrompt(
              input.weaponStyle,
              spec.key,
              input.prompt,
            ),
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
      throw new Error(`Weapon variant "${spec.key}" did not return an image.`);
    }
    generatedFiles.push(filePath);
    const rawVariant = await readFile(filePath);
    const cutout = await cutoutExteriorWhite(rawVariant);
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
