import { describe, expect, test } from "bun:test";
import { access } from "node:fs/promises";
import sharp from "sharp";
import {
  MAX_REFERENCE_DRAWINGS,
  requireOptionalReferenceImageDataUrls,
  stageReferenceDrawings,
} from "../referenceDrawingFiles";

async function makeTinyPngDataUrl(): Promise<string> {
  const buffer = await sharp({
    create: {
      background: { alpha: 1, b: 80, g: 120, r: 200 },
      channels: 4,
      height: 16,
      width: 16,
    },
  })
    .png()
    .toBuffer();
  return `data:image/png;base64,${buffer.toString("base64")}`;
}

describe("referenceDrawingFiles", () => {
  test("accepts omitted or empty arrays as undefined", () => {
    expect(requireOptionalReferenceImageDataUrls(undefined)).toBeUndefined();
    expect(requireOptionalReferenceImageDataUrls([])).toBeUndefined();
  });

  test("rejects invalid entries, non-arrays, and arrays over the limit", async () => {
    const valid = await makeTinyPngDataUrl();
    expect(() =>
      requireOptionalReferenceImageDataUrls("not-an-array"),
    ).toThrow();
    expect(() =>
      requireOptionalReferenceImageDataUrls(["https://example.com/a.png"]),
    ).toThrow();
    expect(() =>
      requireOptionalReferenceImageDataUrls(
        Array.from({ length: MAX_REFERENCE_DRAWINGS + 1 }, () => valid),
      ),
    ).toThrow();
  });

  test("stages decoded drawings as PNG files and removes them on cleanup", async () => {
    const url = await makeTinyPngDataUrl();
    const validated = requireOptionalReferenceImageDataUrls([url]);
    expect(validated).toHaveLength(1);

    const staged = await stageReferenceDrawings(validated ?? []);
    expect(staged.filePaths).toHaveLength(1);
    const firstPath = staged.filePaths[0];
    if (firstPath === undefined) {
      throw new Error("Expected a staged reference file path.");
    }
    await access(firstPath);

    await staged.cleanup();
    let exists = true;
    try {
      await access(firstPath);
    } catch {
      exists = false;
    }
    expect(exists).toBe(false);
  });
});
