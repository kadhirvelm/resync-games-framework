import { describe, expect, test } from "bun:test";
import type { NpcCharacterPoseKey } from "@resync-game-framework/api";
import sharp from "sharp";
import {
  buildNpcCharacterAssets,
  buildNpcPosePrompt,
  NPC_CHARACTER_CLIP_SPECS,
  NPC_CHARACTER_POSE_SPECS,
  NPC_PORTRAIT_CELL_SIZE,
  NPC_REFERENCE_SIZE,
  NPC_SOURCE_POSE_SPECS,
  NPC_WORLD_CELL_HEIGHT,
  NPC_WORLD_CELL_WIDTH,
  NPC_WORLD_FOLLOWUP_SPECS,
  prepareNpcReferenceCanvas,
  renderPortraitCell,
  renderWorldNpcCell,
} from "../npcCharacterComposer";

async function makeTestCutout(
  width: number,
  height: number,
  color: { a: number; b: number; g: number; r: number },
): Promise<Buffer> {
  return sharp({
    create: {
      background: { alpha: color.a, b: color.b, g: color.g, r: color.r },
      channels: 4,
      height,
      width,
    },
  })
    .png()
    .toBuffer();
}

describe("npcCharacterComposer", () => {
  test("splits pose specs into source-driven batch and world-consistency follow-up batch", () => {
    expect(NPC_SOURCE_POSE_SPECS.map((spec) => spec.key)).toEqual([
      "portraitBlink",
      "portraitTalk",
      "worldIdle",
    ]);
    expect(NPC_WORLD_FOLLOWUP_SPECS.map((spec) => spec.key)).toEqual([
      "worldBlink",
      "worldWave",
    ]);
  });

  test("includes user notes and strict white-background instructions in pose prompts", () => {
    const worldSpec = NPC_CHARACTER_POSE_SPECS.find(
      (spec) => spec.key === "worldIdle",
    );
    expect(worldSpec).toBeDefined();
    if (!worldSpec) return;

    const prompt = buildNpcPosePrompt(
      worldSpec,
      "Friendly mossy herbalist wearing a woven satchel",
    );
    expect(prompt).toContain("Friendly mossy herbalist");
    expect(prompt).toContain("#FFFFFF");
    expect(prompt).toContain("full-body standing");
  });

  test("prepares 1024x1024 white reference canvases for both portrait and world modes", async () => {
    const cutout = await makeTestCutout(300, 320, {
      a: 1,
      b: 90,
      g: 120,
      r: 180,
    });
    const portraitRef = await prepareNpcReferenceCanvas(cutout, "portrait");
    const worldRef = await prepareNpcReferenceCanvas(cutout, "world");

    const portraitMeta = await sharp(portraitRef).metadata();
    const worldMeta = await sharp(worldRef).metadata();
    expect(portraitMeta.width).toBe(NPC_REFERENCE_SIZE);
    expect(portraitMeta.height).toBe(NPC_REFERENCE_SIZE);
    expect(worldMeta.width).toBe(NPC_REFERENCE_SIZE);
    expect(worldMeta.height).toBe(NPC_REFERENCE_SIZE);
  });

  test("renders bottom-anchored portrait cell and foot-baseline world cell without overflowing", async () => {
    const wideCutout = await makeTestCutout(800, 500, {
      a: 1,
      b: 100,
      g: 140,
      r: 200,
    });
    const portraitCell = await renderPortraitCell(wideCutout, {
      dy: -2,
      scaleX: 1.04,
      scaleY: 0.98,
    });
    const worldCell = await renderWorldNpcCell(wideCutout, {
      angle: 6,
      dx: 12,
      dy: -4,
      scaleX: 1.05,
      scaleY: 1.05,
    });

    const portraitMeta = await sharp(portraitCell).metadata();
    const worldMeta = await sharp(worldCell).metadata();
    expect(portraitMeta.width).toBe(NPC_PORTRAIT_CELL_SIZE);
    expect(portraitMeta.height).toBe(NPC_PORTRAIT_CELL_SIZE);
    expect(worldMeta.width).toBe(NPC_WORLD_CELL_WIDTH);
    expect(worldMeta.height).toBe(NPC_WORLD_CELL_HEIGHT);
  });

  test("assembles portrait, static world sprite, and all three strips with exact frame dimensions", async () => {
    const sourceCutout = await makeTestCutout(260, 260, {
      a: 1,
      b: 80,
      g: 110,
      r: 170,
    });
    const poseCutouts: Record<NpcCharacterPoseKey, Buffer> = {
      portraitBlink: await makeTestCutout(260, 260, {
        a: 1,
        b: 85,
        g: 115,
        r: 175,
      }),
      portraitTalk: await makeTestCutout(260, 260, {
        a: 1,
        b: 90,
        g: 120,
        r: 180,
      }),
      worldBlink: await makeTestCutout(180, 240, {
        a: 1,
        b: 75,
        g: 130,
        r: 150,
      }),
      worldIdle: await makeTestCutout(180, 240, {
        a: 1,
        b: 70,
        g: 125,
        r: 145,
      }),
      worldWave: await makeTestCutout(210, 240, {
        a: 1,
        b: 80,
        g: 135,
        r: 155,
      }),
    };

    const { portrait, strips, worldSprite } = await buildNpcCharacterAssets(
      sourceCutout,
      poseCutouts,
    );

    const portraitMeta = await sharp(portrait).metadata();
    expect(portraitMeta.width).toBe(NPC_PORTRAIT_CELL_SIZE);
    expect(portraitMeta.height).toBe(NPC_PORTRAIT_CELL_SIZE);

    const worldSpriteMeta = await sharp(worldSprite).metadata();
    expect(worldSpriteMeta.width).toBe(NPC_WORLD_CELL_WIDTH);
    expect(worldSpriteMeta.height).toBe(NPC_WORLD_CELL_HEIGHT);

    for (const clip of NPC_CHARACTER_CLIP_SPECS) {
      const stripMeta = await sharp(strips[clip.clipKey]).metadata();
      expect(stripMeta.width).toBe(clip.frameWidth * clip.frames.length);
      expect(stripMeta.height).toBe(clip.frameHeight);
    }
  });
});
