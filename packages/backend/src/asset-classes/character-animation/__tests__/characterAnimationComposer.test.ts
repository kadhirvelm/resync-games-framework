import { describe, expect, test } from "bun:test";
import type { CharacterAnimationPoseKey } from "@resync-game-framework/api";
import sharp from "sharp";
import {
  buildCharacterAnimationStrips,
  CHARACTER_ANIMATION_CELL_HEIGHT,
  CHARACTER_ANIMATION_CELL_WIDTH,
  CHARACTER_ANIMATION_PORTRAIT_SIZE,
  CHARACTER_ANIMATION_POSE_SPECS,
  cutoutExteriorWhite,
  prepareReferenceCanvas,
} from "../characterAnimationComposer";

/** Builds a white-backed test drawing with a dark bordered white square inside. */
async function makeWhiteBackedDrawing(): Promise<Buffer> {
  const width = 120;
  const height = 140;
  const data = Buffer.alloc(width * height * 4, 255);
  for (let y = 30; y < 110; y++) {
    for (let x = 30; x < 90; x++) {
      const onBorder = x < 34 || x >= 86 || y < 34 || y >= 106;
      if (!onBorder) continue;
      const idx = (y * width + x) * 4;
      data[idx] = 20;
      data[idx + 1] = 20;
      data[idx + 2] = 20;
      data[idx + 3] = 255;
    }
  }
  return sharp(data, { raw: { channels: 4, height, width } })
    .png()
    .toBuffer();
}

describe("characterAnimationComposer", () => {
  test("removes exterior white while preserving interior white fill", async () => {
    const raw = await makeWhiteBackedDrawing();
    const cutout = await cutoutExteriorWhite(raw);
    const { data, info } = await sharp(cutout)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    expect(info.width).toBe(60);
    expect(info.height).toBe(80);

    const centerIdx =
      (Math.floor(info.height / 2) * info.width + Math.floor(info.width / 2)) *
      4;
    expect(data[centerIdx]).toBe(255);
    expect(data[centerIdx + 3]).toBe(255);
  });

  test("preserves existing transparency without re-flooding", async () => {
    const transparent = await sharp({
      create: {
        background: { alpha: 0, b: 0, g: 0, r: 0 },
        channels: 4,
        height: 100,
        width: 100,
      },
    })
      .composite([
        {
          input: await sharp({
            create: {
              background: { alpha: 1, b: 255, g: 255, r: 255 },
              channels: 4,
              height: 40,
              width: 30,
            },
          })
            .png()
            .toBuffer(),
          left: 35,
          top: 30,
        },
      ])
      .png()
      .toBuffer();

    const cutout = await cutoutExteriorWhite(transparent);
    const meta = await sharp(cutout).metadata();
    expect(meta.width).toBe(30);
    expect(meta.height).toBe(40);
  });

  test("builds reference canvas, portrait, and all four normalized sprite strips", async () => {
    const neutral = await cutoutExteriorWhite(await makeWhiteBackedDrawing());
    const refMeta = await sharp(
      await prepareReferenceCanvas(neutral),
    ).metadata();
    expect(refMeta.width).toBe(1024);
    expect(refMeta.height).toBe(1024);

    const poseCutouts = {} as Record<CharacterAnimationPoseKey, Buffer>;
    for (const spec of CHARACTER_ANIMATION_POSE_SPECS) {
      poseCutouts[spec.key] = neutral;
    }

    const { portrait, strips } = await buildCharacterAnimationStrips(
      neutral,
      poseCutouts,
    );
    const portMeta = await sharp(portrait).metadata();
    expect(portMeta.width).toBe(CHARACTER_ANIMATION_PORTRAIT_SIZE);
    expect(portMeta.height).toBe(CHARACTER_ANIMATION_PORTRAIT_SIZE);

    expect((await sharp(strips.idle).metadata()).width).toBe(
      4 * CHARACTER_ANIMATION_CELL_WIDTH,
    );
    expect((await sharp(strips.walk).metadata()).width).toBe(
      6 * CHARACTER_ANIMATION_CELL_WIDTH,
    );
    expect((await sharp(strips.dodge).metadata()).width).toBe(
      3 * CHARACTER_ANIMATION_CELL_WIDTH,
    );
    expect((await sharp(strips.hit).metadata()).width).toBe(
      3 * CHARACTER_ANIMATION_CELL_WIDTH,
    );
    expect((await sharp(strips.walk).metadata()).height).toBe(
      CHARACTER_ANIMATION_CELL_HEIGHT,
    );
  });
});
