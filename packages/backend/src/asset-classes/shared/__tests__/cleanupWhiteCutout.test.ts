import { describe, expect, test } from "bun:test";
import sharp from "sharp";
import {
  cleanupWhiteCutoutImage,
  cleanupWhiteCutoutRgba,
} from "../cleanupWhiteCutout";

/** Draws a filled rectangle into a raw RGBA buffer. */
function fillRect(
  rgba: Uint8Array,
  width: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  color: readonly [number, number, number, number],
): void {
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const offset = (y * width + x) * 4;
      rgba[offset] = color[0];
      rgba[offset + 1] = color[1];
      rgba[offset + 2] = color[2];
      rgba[offset + 3] = color[3];
    }
  }
}

/** Draws a hollow dark-ink bordered rectangle around a filled interior. */
function drawBox(
  rgba: Uint8Array,
  width: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  fill: readonly [number, number, number, number],
  border: readonly [number, number, number, number] = [30, 35, 30, 255],
): void {
  fillRect(rgba, width, x0, y0, x1, y1, border);
  fillRect(rgba, width, x0 + 2, y0 + 2, x1 - 2, y1 - 2, fill);
}

/** Builds a synthetic character with head, belly, warm root gap, branch pocket, and sparkle. */
function buildSyntheticCharacter(width = 120, height = 120): Uint8Array {
  const rgba = new Uint8Array(width * height * 4);
  // Head (largest white body component)
  drawBox(rgba, width, 36, 30, 84, 68, [252, 252, 250, 255]);
  // Belly (second largest white body component)
  drawBox(rgba, width, 38, 72, 82, 106, [250, 248, 242, 255]);
  // Trapped neutral-white pocket between tree branches above head
  drawBox(rgba, width, 12, 16, 28, 30, [253, 253, 253, 255]);
  // Warm cream pocket near golden roots (should stay opaque)
  drawBox(rgba, width, 90, 74, 104, 88, [242, 232, 212, 255]);
  // Floating white sparkle in open air (should stay opaque)
  fillRect(rgba, width, 10, 60, 12, 62, [255, 255, 255, 255]);
  return rgba;
}

function alphaAt(
  rgba: Uint8Array,
  width: number,
  x: number,
  y: number,
): number {
  return rgba[(y * width + x) * 4 + 3] ?? 0;
}

describe("cleanupWhiteCutout", () => {
  test("removes enclosed branch pockets while preserving white body, warm cream gaps, and floating sparkles", () => {
    const width = 120;
    const height = 120;
    const src = buildSyntheticCharacter(width, height);

    const result = cleanupWhiteCutoutRgba(src, width, height, {
      defringePasses: 1,
      preserveSparkles: true,
      preset: "white-body-character",
    });

    expect(result.removedComponents).toBe(1);
    expect(result.removedPixels > 0).toBe(true);
    // Branch pocket is transparent
    expect(alphaAt(result.output, width, 20, 23)).toBe(0);
    // Head and belly remain fully opaque
    expect(alphaAt(result.output, width, 60, 48)).toBe(255);
    expect(alphaAt(result.output, width, 60, 88)).toBe(255);
    // Warm cream root gap remains opaque
    expect(alphaAt(result.output, width, 97, 81)).toBe(255);
    // Floating sparkle remains opaque
    expect(alphaAt(result.output, width, 11, 61)).toBe(255);
  });

  test("prop-or-halo preset punches out all neutral white interiors", () => {
    const width = 64;
    const height = 64;
    const src = new Uint8Array(width * height * 4);
    drawBox(src, width, 12, 12, 52, 52, [255, 255, 255, 255]);

    const result = cleanupWhiteCutoutRgba(src, width, height, {
      defringePasses: 0,
      preset: "prop-or-halo",
    });

    expect(alphaAt(result.output, width, 32, 32)).toBe(0);
    expect(alphaAt(result.output, width, 12, 12)).toBe(255);
  });

  test("stripExteriorWhite clears opaque white background before enclosed-pocket cleanup", () => {
    const width = 64;
    const height = 64;
    const src = new Uint8Array(width * height * 4).fill(255);
    drawBox(src, width, 16, 16, 48, 48, [255, 255, 255, 255]);

    const result = cleanupWhiteCutoutRgba(src, width, height, {
      defringePasses: 0,
      preset: "prop-or-halo",
      stripExteriorWhite: true,
    });

    expect(alphaAt(result.output, width, 2, 2)).toBe(0);
    expect(alphaAt(result.output, width, 32, 32)).toBe(0);
    expect(alphaAt(result.output, width, 16, 16)).toBe(255);
  });

  test("removes pure-white halo pocket even when warm ring anti-aliasing raises average R-B", () => {
    const width = 120;
    const height = 120;
    const src = new Uint8Array(width * height * 4);
    // Main white body (largest component)
    drawBox(src, width, 36, 48, 84, 108, [252, 250, 245, 255]);
    // Halo above head: pure white center ringed by warm cream anti-aliasing
    drawBox(
      src,
      width,
      34,
      14,
      86,
      36,
      [253, 248, 224, 255],
      [200, 178, 120, 255],
    );
    fillRect(src, width, 40, 20, 80, 30, [255, 255, 255, 255]);
    // Genuinely warm cream fill (no pure white core) must remain protected
    drawBox(src, width, 92, 68, 110, 86, [244, 236, 218, 255]);

    const result = cleanupWhiteCutoutRgba(src, width, height, {
      defringePasses: 1,
      preserveSparkles: true,
      preset: "single-body-character",
    });

    expect(alphaAt(result.output, width, 60, 25)).toBe(0);
    expect(alphaAt(result.output, width, 60, 78)).toBe(255);
    expect(alphaAt(result.output, width, 101, 77)).toBe(255);
  });

  test("removes oversized halo above head while keeping belted lower belly opaque", () => {
    const width = 120;
    const height = 140;
    const src = new Uint8Array(width * height * 4);
    // Main upper torso above belt (largest component)
    drawBox(src, width, 34, 42, 86, 94, [252, 250, 246, 255]);
    // Oversized pure-white halo pocket above head (second largest component)
    drawBox(
      src,
      width,
      30,
      10,
      90,
      34,
      [255, 255, 255, 255],
      [210, 178, 96, 255],
    );
    // Belt band separating torso from lower belly
    fillRect(src, width, 34, 95, 86, 101, [92, 62, 34, 255]);
    // Smaller lower belly directly under the belt (must remain opaque)
    drawBox(src, width, 38, 102, 82, 120, [253, 250, 245, 255]);

    const result = cleanupWhiteCutoutRgba(src, width, height, {
      defringePasses: 1,
      preserveSparkles: true,
      preset: "single-body-character",
    });

    expect(alphaAt(result.output, width, 60, 22)).toBe(0);
    expect(alphaAt(result.output, width, 60, 68)).toBe(255);
    expect(alphaAt(result.output, width, 60, 111)).toBe(255);
  });

  test("processes multi-frame horizontal sprite strips independently per frame", async () => {
    const cellW = 120;
    const height = 120;
    const sheet = new Uint8Array(cellW * 2 * height * 4);
    const frameA = buildSyntheticCharacter(cellW, height);
    const frameB = buildSyntheticCharacter(cellW, height);
    for (let y = 0; y < height; y++) {
      sheet.set(
        frameA.subarray(y * cellW * 4, (y + 1) * cellW * 4),
        y * cellW * 2 * 4,
      );
      sheet.set(
        frameB.subarray(y * cellW * 4, (y + 1) * cellW * 4),
        (y * cellW * 2 + cellW) * 4,
      );
    }
    const png = await sharp(Buffer.from(sheet), {
      raw: { channels: 4, height, width: cellW * 2 },
    })
      .png()
      .toBuffer();

    const cleaned = await cleanupWhiteCutoutImage(png, {
      defringePasses: 1,
      frameWidth: cellW,
      preset: "white-body-character",
    });

    expect(cleaned.stats.frameCount).toBe(2);
    expect(cleaned.stats.removedComponents).toBe(2);
    expect(cleaned.frameWidth).toBe(cellW);
    expect(cleaned.width).toBe(cellW * 2);

    const decoded = await sharp(cleaned.buffer).ensureAlpha().raw().toBuffer();
    expect(alphaAt(decoded, cellW * 2, 20, 23)).toBe(0);
    expect(alphaAt(decoded, cellW * 2, cellW + 20, 23)).toBe(0);
    expect(alphaAt(decoded, cellW * 2, 60, 48)).toBe(255);
    expect(alphaAt(decoded, cellW * 2, cellW + 60, 48)).toBe(255);
  });
});
