import { describe, expect, it } from "bun:test";
import sharp from "sharp";
import { normalizeFrameSequence } from "../normalizeFrameSequence";

async function makeSolidCharacterPng(
  width: number,
  height: number,
  box: { left: number; top: number; w: number; h: number },
  color: { r: number; g: number; b: number; alpha: number },
): Promise<Buffer> {
  const data = new Uint8Array(width * height * 4);
  for (let y = box.top; y < box.top + box.h; y += 1) {
    for (let x = box.left; x < box.left + box.w; x += 1) {
      const offset = (y * width + x) * 4;
      data[offset] = color.r;
      data[offset + 1] = color.g;
      data[offset + 2] = color.b;
      data[offset + 3] = color.alpha;
    }
  }
  return sharp(data, {
    raw: { channels: 4, height, width },
  })
    .png()
    .toBuffer();
}

describe("normalizeFrameSequence", () => {
  it("normalizes frames onto a shared transparent canvas and builds a horizontal strip", async () => {
    const start = await makeSolidCharacterPng(
      64,
      64,
      { h: 30, left: 20, top: 20, w: 16 },
      { alpha: 255, b: 80, g: 40, r: 200 },
    );
    const mid = await makeSolidCharacterPng(
      80,
      80,
      { h: 32, left: 30, top: 24, w: 20 },
      { alpha: 255, b: 90, g: 50, r: 210 },
    );
    const end = await makeSolidCharacterPng(
      64,
      64,
      { h: 30, left: 24, top: 20, w: 18 },
      { alpha: 255, b: 100, g: 60, r: 220 },
    );

    const normalized = await normalizeFrameSequence([start, mid, end]);

    expect(normalized.frames).toHaveLength(3);
    expect(normalized.frameWidth > 0).toBe(true);
    expect(normalized.frameHeight > 0).toBe(true);

    const stripMeta = await sharp(normalized.strip).metadata();
    expect(stripMeta.width).toBe(normalized.frameWidth * 3);
    expect(stripMeta.height).toBe(normalized.frameHeight);
    expect(stripMeta.channels).toBe(4);
  });

  it("rejects sequences with fewer than two frames", async () => {
    const start = await makeSolidCharacterPng(
      32,
      32,
      { h: 16, left: 8, top: 8, w: 16 },
      { alpha: 255, b: 0, g: 0, r: 255 },
    );

    await expect(normalizeFrameSequence([start])).rejects.toThrow(
      "At least two frames are required",
    );
  });
});
