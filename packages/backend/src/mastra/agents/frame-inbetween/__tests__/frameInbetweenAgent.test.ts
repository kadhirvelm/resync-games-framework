import { afterEach, describe, expect, it, mock } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { FRAME_INBETWEEN_STORAGE } from "src/asset-classes/frame-inbetween/frameInbetweenStorage";
import { readFrameInbetween } from "src/asset-classes/frame-inbetween/readFrameInbetweens";
import type { GenerateImageToolService } from "src/mastra/tools/generateImageTool.service";
import type { ModelService } from "src/model/model.service";
import type { GenerationAbortCoordinator } from "../../generationAbort.coordinator";
import { FrameInbetweenAgent } from "../frameInbetweenAgent";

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

describe("FrameInbetweenAgent", () => {
  const createdDirs: string[] = [];

  afterEach(async () => {
    await Promise.all(
      createdDirs.map((dir) => rm(dir, { force: true, recursive: true })),
    );
    createdDirs.length = 0;
  });

  it("plans style-locked poses, generates in-betweens in parallel with both keyframes, and saves a normalized strip", async () => {
    const startDataUrl = await makeTestPngDataUrl({ b: 40, g: 80, r: 200 });
    const endDataUrl = await makeTestPngDataUrl({ b: 120, g: 160, r: 220 });
    const generationId = `test-inbetween-${crypto.randomUUID()}`;
    createdDirs.push(FRAME_INBETWEEN_STORAGE.filePath(generationId));

    const tempOutDir = await mkdtemp(join(tmpdir(), "frame-inbetween-test-"));
    createdDirs.push(tempOutDir);

    const requestTextCompletion = mock(async () => ({
      artStyleNotes: "Hand-drawn ink outlines with flat warm gouache fills",
      frameDescriptions: ["Mid-stride lift", "Forward reach"],
      title: "Walk Step",
    }));

    let callCounter = 0;
    const generate = mock(async (input: { referenceFilePaths?: string[] }) => {
      expect(input.referenceFilePaths).toHaveLength(2);
      callCounter += 1;
      const outPath = join(tempOutDir, `gen-${callCounter}.png`);
      const data = new Uint8Array(64 * 64 * 4);
      for (let y = 16; y < 48; y += 1) {
        for (let x = 22; x < 42; x += 1) {
          const idx = (y * 64 + x) * 4;
          data[idx] = 210;
          data[idx + 1] = 120;
          data[idx + 2] = 80;
          data[idx + 3] = 255;
        }
      }
      await writeFile(
        outPath,
        await sharp(data, { raw: { channels: 4, height: 64, width: 64 } })
          .png()
          .toBuffer(),
      );
      return {
        aspectRatio: "1:1",
        imageSize: "1K",
        images: [{ filePath: outPath, name: "frame", notes: "inbetween" }],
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

    const agent = new FrameInbetweenAgent(
      { requestTextCompletion } as unknown as ModelService,
      { generate } as unknown as GenerateImageToolService,
      abortCoordinator,
    );

    const result = await agent.query({
      endFrameDataUrl: endDataUrl,
      fps: 10,
      generationId,
      inbetweenCount: 2,
      loop: true,
      prompt: "smooth walk step forward",
      provider: "gemini",
      startFrameDataUrl: startDataUrl,
    });

    expect(result.id).toBe(generationId);
    expect(result.title).toBe("Walk Step");
    expect(requestTextCompletion).toHaveBeenCalledTimes(1);
    expect(generate).toHaveBeenCalledTimes(2);

    const stored = await readFrameInbetween(
      FRAME_INBETWEEN_STORAGE.rootPath(),
      generationId,
      "https://localhost:8080/static/frame-inbetweens",
    );
    expect(stored).toBeDefined();
    expect(stored?.frameCount).toBe(4);
    expect(stored?.inbetweenCount).toBe(2);
    expect(stored?.frameUrls).toHaveLength(4);
  });
});
