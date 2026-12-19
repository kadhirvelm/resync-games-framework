import { afterEach, describe, expect, it, mock } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { IMAGE_VARIATION_STORAGE } from "src/asset-classes/image-variation/imageVariationStorage";
import { readImageVariation } from "src/asset-classes/image-variation/readImageVariations";
import type { GenerateImageToolService } from "src/mastra/tools/generateImageTool.service";
import type { ModelService } from "src/model/model.service";
import type { GenerationAbortCoordinator } from "../../generationAbort.coordinator";
import { ImageVariationAgent } from "../imageVariationAgent";

async function makeTestPngDataUrl(color: {
  r: number;
  g: number;
  b: number;
}): Promise<string> {
  const data = new Uint8Array(64 * 64 * 4);
  for (let y = 16; y < 48; y += 1) {
    for (let x = 20; x < 44; x += 1) {
      const idx = (y * 64 + x) * 4;
      data[idx] = color.r;
      data[idx + 1] = color.g;
      data[idx + 2] = color.b;
      data[idx + 3] = 255;
    }
  }
  const buffer = await sharp(data, {
    raw: { channels: 4, height: 64, width: 64 },
  })
    .png()
    .toBuffer();
  return `data:image/png;base64,${buffer.toString("base64")}`;
}

async function writeWhiteBackedShape(outPath: string): Promise<void> {
  const data = new Uint8Array(64 * 64 * 4);
  for (let y = 0; y < 64; y += 1) {
    for (let x = 0; x < 64; x += 1) {
      const idx = (y * 64 + x) * 4;
      const isShape = x >= 18 && x < 46 && y >= 18 && y < 46;
      data[idx] = isShape ? 72 : 255;
      data[idx + 1] = isShape ? 130 : 255;
      data[idx + 2] = isShape ? 96 : 255;
      data[idx + 3] = 255;
    }
  }
  await writeFile(
    outPath,
    await sharp(data, { raw: { channels: 4, height: 64, width: 64 } })
      .png()
      .toBuffer(),
  );
}

describe("ImageVariationAgent", () => {
  const createdDirs: string[] = [];

  afterEach(async () => {
    await Promise.all(
      createdDirs.map((dir) => rm(dir, { force: true, recursive: true })),
    );
    createdDirs.length = 0;
  });

  it("plans style-matched variations from multiple examples, generates them with all references, and saves transparent PNGs", async () => {
    const exampleA = await makeTestPngDataUrl({ b: 60, g: 130, r: 90 });
    const exampleB = await makeTestPngDataUrl({ b: 70, g: 150, r: 100 });
    const generationId = `test-variation-${crypto.randomUUID()}`;
    createdDirs.push(IMAGE_VARIATION_STORAGE.filePath(generationId));

    const tempOutDir = await mkdtemp(join(tmpdir(), "image-variation-test-"));
    createdDirs.push(tempOutDir);

    const requestTextCompletion = mock(async () => ({
      artStyleNotes: "Hand-drawn ink outlines with soft watercolor shading",
      sharedConstraints: "Top-down sketchbook view, centered single prop",
      subjectSummary: "Little mossy meadow shrubs",
      title: "Meadow Shrubs",
      variations: [
        {
          description: "Round twin-lobed shrub with tiny white buds",
          name: "Twin-Lobed Shrub",
        },
        {
          description: "Leaning low bush with broad fern-like edge leaves",
          name: "Leaning Bush",
        },
        {
          description: "Compact tuft with dark berries along the crown",
          name: "Berry Tuft",
        },
      ],
    }));

    let callCounter = 0;
    const generate = mock(async (input: { referenceFilePaths?: string[] }) => {
      expect(input.referenceFilePaths).toHaveLength(2);
      callCounter += 1;
      const outPath = join(tempOutDir, `var-${callCounter}.png`);
      await writeWhiteBackedShape(outPath);
      return {
        aspectRatio: "1:1",
        imageSize: "1K",
        images: [{ filePath: outPath, name: "variation", notes: "variant" }],
        model: "gemini-nano-banana-3",
        provider: "gemini",
        theme: "",
        usedFirstImageAsReference: false,
      };
    });

    const abortCoordinator = {
      run: (_id: string, fn: (signal: AbortSignal) => Promise<unknown>) =>
        fn(new AbortController().signal),
      stop: async () => true,
    } as unknown as GenerationAbortCoordinator;

    const agent = new ImageVariationAgent(
      { requestTextCompletion } as unknown as ModelService,
      { generate } as unknown as GenerateImageToolService,
      abortCoordinator,
    );

    const result = await agent.query({
      aspectRatio: "1:1",
      backgroundMode: "transparent",
      exampleImageDataUrls: [exampleA, exampleB],
      generationId,
      prompt: "Match the Wanderers sketchbook style",
      provider: "gemini",
      variationCount: 3,
    });

    expect(result.id).toBe(generationId);
    expect(result.title).toBe("Meadow Shrubs");
    expect(requestTextCompletion).toHaveBeenCalledTimes(1);
    expect(generate).toHaveBeenCalledTimes(3);

    const stored = await readImageVariation(
      IMAGE_VARIATION_STORAGE.rootPath(),
      generationId,
      "https://localhost:8080/static/image-variations",
    );
    expect(stored).toBeDefined();
    expect(stored?.exampleCount).toBe(2);
    expect(stored?.variationCount).toBe(3);
    expect(stored?.variations.map((item) => item.name)).toEqual([
      "Twin-Lobed Shrub",
      "Leaning Bush",
      "Berry Tuft",
    ]);

    const cornerAlpha = await sharp(
      IMAGE_VARIATION_STORAGE.filePath(generationId, "variation-01.png"),
    )
      .ensureAlpha()
      .raw()
      .toBuffer();
    expect(cornerAlpha[3]).toBe(0);
  });
});
