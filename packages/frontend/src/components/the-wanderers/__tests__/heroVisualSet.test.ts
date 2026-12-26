import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { inflateSync } from "node:zlib";
import {
  ensureHeroVisualSetRegistered,
  getBranchHeroPortraitSrc,
  getBranchHeroVisualSet,
  getHeroIdlePreviewForAffinity,
  getHeroIdlePreviewForEvolution,
  getHeroPortraitForAffinity,
  getHeroPortraitForEvolution,
  getHeroVisualSetForAffinity,
  THE_WANDERERS_EARTH_HERO_PORTRAIT_SRC,
  THE_WANDERERS_EARTH_HERO_VISUAL_SET,
  THE_WANDERERS_EMBER_HERO_PORTRAIT_SRC,
  THE_WANDERERS_EMBER_HERO_VISUAL_SET,
  THE_WANDERERS_FROST_HERO_PORTRAIT_SRC,
  THE_WANDERERS_FROST_HERO_VISUAL_SET,
  THE_WANDERERS_HERO_PORTRAIT_SRC,
  THE_WANDERERS_HERO_VISUAL_SET,
} from "../data/heroVisualSet";
import {
  selectVisualFrameIndex,
  type VisualMediaImageLike,
  VisualSetMediaCache,
} from "../views/canvas/visualSetResolver";

const PUBLIC_ROOT = join(
  import.meta.dir,
  "../../../../public/the-wanderers/hero",
);

const EMBER_PUBLIC_ROOT = join(
  import.meta.dir,
  "../../../../public/the-wanderers/hero-ember",
);

const FROST_PUBLIC_ROOT = join(
  import.meta.dir,
  "../../../../public/the-wanderers/hero-frost",
);

const EARTH_PUBLIC_ROOT = join(
  import.meta.dir,
  "../../../../public/the-wanderers/hero-earth",
);

/**
 * Computes the PNG Paeth predictor for scanline unfiltering.
 * @param left - Left neighbor byte
 * @param up - Upper neighbor byte
 * @param upLeft - Upper-left neighbor byte
 * @returns Predicted byte value
 */
function computePaethPredictor(
  left: number,
  up: number,
  upLeft: number,
): number {
  const estimate = left + up - upLeft;
  const distLeft = Math.abs(estimate - left);
  const distUp = Math.abs(estimate - up);
  const distUpLeft = Math.abs(estimate - upLeft);
  if (distLeft <= distUp && distLeft <= distUpLeft) {
    return left;
  }
  if (distUp <= distUpLeft) {
    return up;
  }
  return upLeft;
}

/**
 * Unfilters a single PNG scanline byte.
 * @param filter - PNG scanline filter type (0–4)
 * @param byte - Filtered byte
 * @param left - Reconstructed left byte
 * @param up - Reconstructed upper byte
 * @param upLeft - Reconstructed upper-left byte
 * @returns Reconstructed 8-bit channel value
 */
function unfilterPngByte(
  filter: number,
  byte: number,
  left: number,
  up: number,
  upLeft: number,
): number {
  if (filter === 1) {
    return (byte + left) & 0xff;
  }
  if (filter === 2) {
    return (byte + up) & 0xff;
  }
  if (filter === 3) {
    return (byte + ((left + up) >> 1)) & 0xff;
  }
  if (filter === 4) {
    return (byte + computePaethPredictor(left, up, upLeft)) & 0xff;
  }
  return byte;
}

/**
 * Decodes an 8-bit RGBA PNG into raw pixels for cutout alpha assertions.
 * @param filePath - Absolute path to an RGBA PNG file
 * @returns Decoded width, height, and raw RGBA buffer
 */
function decodePngRgba(filePath: string): {
  height: number;
  pixels: Uint8Array;
  width: number;
} {
  const bytes = readFileSync(filePath);
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  const idatChunks: Buffer[] = [];
  let offset = 8;
  while (offset < bytes.length) {
    const chunkLength = bytes.readUInt32BE(offset);
    const chunkType = bytes.subarray(offset + 4, offset + 8).toString("ascii");
    if (chunkType === "IDAT") {
      idatChunks.push(bytes.subarray(offset + 8, offset + 8 + chunkLength));
    }
    offset += 12 + chunkLength;
  }
  const inflated = inflateSync(Buffer.concat(idatChunks));
  const stride = width * 4;
  const pixels = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = inflated[y * (stride + 1)] ?? 0;
    const srcRow = y * (stride + 1) + 1;
    const dstRow = y * stride;
    for (let x = 0; x < stride; x++) {
      const byte = inflated[srcRow + x] ?? 0;
      const left = x >= 4 ? (pixels[dstRow + x - 4] ?? 0) : 0;
      const up = y > 0 ? (pixels[dstRow - stride + x] ?? 0) : 0;
      const upLeft =
        y > 0 && x >= 4 ? (pixels[dstRow - stride + x - 4] ?? 0) : 0;
      pixels[dstRow + x] = unfilterPngByte(filter, byte, left, up, upLeft);
    }
  }
  return { height, pixels, width };
}

/**
 * Reads width and height directly from a PNG IHDR chunk.
 * @param filePath - Absolute path to a PNG file
 * @returns PNG pixel dimensions
 */
function readPngDimensions(filePath: string): {
  height: number;
  width: number;
} {
  const bytes = readFileSync(filePath);
  return {
    height: bytes.readUInt32BE(20),
    width: bytes.readUInt32BE(16),
  };
}

describe("heroVisualSet", () => {
  it("exposes all four animation slots with frame rects inside the PNG strips", () => {
    const expectedFiles: Record<string, string> = {
      dodge: "dodge-strip.png",
      hit: "hit-strip.png",
      idle: "idle-strip.png",
      walk: "walk-strip.png",
    };

    const portrait = readPngDimensions(join(PUBLIC_ROOT, "portrait.png"));
    expect(portrait.width).toBeGreaterThan(0);
    expect(portrait.height).toBeGreaterThan(0);
    expect(THE_WANDERERS_HERO_PORTRAIT_SRC).toBe(
      "/the-wanderers/hero/portrait.png",
    );

    for (const [slotId, fileName] of Object.entries(expectedFiles)) {
      const slot = THE_WANDERERS_HERO_VISUAL_SET.slots.find(
        (candidate) => candidate.slotId === slotId,
      );
      expect(slot).toBeDefined();
      const dims = readPngDimensions(join(PUBLIC_ROOT, fileName));
      for (const frame of slot?.frames ?? []) {
        expect(frame.x).toBeGreaterThanOrEqual(0);
        expect(frame.y).toBeGreaterThanOrEqual(0);
        expect(frame.x + frame.width).toBeLessThanOrEqual(dims.width);
        expect(frame.y + frame.height).toBeLessThanOrEqual(dims.height);
        expect(frame.durationMs).toBeGreaterThanOrEqual(16);
      }
    }
  });

  it("registers and preloads every rendition on a VisualSetMediaCache", () => {
    const requestedUrls: string[] = [];
    const cache = new VisualSetMediaCache({
      createImage: () => {
        const fake: VisualMediaImageLike = {
          crossOrigin: null,
          naturalHeight: 0,
          naturalWidth: 0,
          onerror: null,
          onload: null,
          get src() {
            return requestedUrls[requestedUrls.length - 1] ?? "";
          },
          set src(value: string) {
            requestedUrls.push(value);
          },
        };
        return fake;
      },
      defaultBackendOrigin: "https://api.example.test",
    });

    const touched = ensureHeroVisualSetRegistered(cache);
    expect(touched).toBe(20);
    expect(requestedUrls.length).toBe(20);
    for (const url of requestedUrls) {
      expect(/\/the-wanderers\/hero(-ember|-frost|-earth)?\//.test(url)).toBe(
        true,
      );
    }
  });

  it("switches to the Level 5 Frost Procreate visual set and portrait for frost affinity", () => {
    const expectedFiles: Record<string, string> = {
      dodge: "dodge-strip.png",
      hit: "hit-strip.png",
      idle: "idle-strip.png",
      walk: "walk-strip.png",
    };

    expect(getHeroVisualSetForAffinity("frost")).toBe(
      THE_WANDERERS_FROST_HERO_VISUAL_SET,
    );
    expect(getHeroPortraitForAffinity("frost")).toBe(
      THE_WANDERERS_FROST_HERO_PORTRAIT_SRC,
    );

    const portrait = readPngDimensions(join(FROST_PUBLIC_ROOT, "portrait.png"));
    expect(portrait.width).toBe(272);
    expect(portrait.height).toBe(272);

    for (const [slotId, fileName] of Object.entries(expectedFiles)) {
      const slot = THE_WANDERERS_FROST_HERO_VISUAL_SET.slots.find(
        (candidate) => candidate.slotId === slotId,
      );
      expect(slot).toBeDefined();
      const dims = readPngDimensions(join(FROST_PUBLIC_ROOT, fileName));
      for (const frame of slot?.frames ?? []) {
        expect(frame.x + frame.width).toBeLessThanOrEqual(dims.width);
        expect(frame.y + frame.height).toBeLessThanOrEqual(dims.height);
      }
    }
  });

  it("switches to the Level 5 Ember Procreate visual set and portrait for ember affinity", () => {
    const expectedFiles: Record<string, string> = {
      dodge: "dodge-strip.png",
      hit: "hit-strip.png",
      idle: "idle-strip.png",
      walk: "walk-strip.png",
    };

    expect(getHeroVisualSetForAffinity("ember")).toBe(
      THE_WANDERERS_EMBER_HERO_VISUAL_SET,
    );
    expect(getHeroVisualSetForAffinity("verdant")).toBe(
      THE_WANDERERS_EARTH_HERO_VISUAL_SET,
    );
    expect(getHeroVisualSetForAffinity(null)).toBe(
      THE_WANDERERS_HERO_VISUAL_SET,
    );
    expect(getHeroPortraitForAffinity("ember")).toBe(
      THE_WANDERERS_EMBER_HERO_PORTRAIT_SRC,
    );
    expect(getHeroPortraitForAffinity("verdant")).toBe(
      THE_WANDERERS_EARTH_HERO_PORTRAIT_SRC,
    );

    const portrait = readPngDimensions(join(EMBER_PUBLIC_ROOT, "portrait.png"));
    expect(portrait.width).toBe(272);
    expect(portrait.height).toBe(272);

    for (const [slotId, fileName] of Object.entries(expectedFiles)) {
      const slot = THE_WANDERERS_EMBER_HERO_VISUAL_SET.slots.find(
        (candidate) => candidate.slotId === slotId,
      );
      expect(slot).toBeDefined();
      const dims = readPngDimensions(join(EMBER_PUBLIC_ROOT, fileName));
      for (const frame of slot?.frames ?? []) {
        expect(frame.x + frame.width).toBeLessThanOrEqual(dims.width);
        expect(frame.y + frame.height).toBeLessThanOrEqual(dims.height);
      }
    }
  });

  it("advances idle blink, walk loop, dodge launch, and hit recoil frames cleanly", () => {
    const idleSlot = THE_WANDERERS_HERO_VISUAL_SET.slots.find(
      (s) => s.slotId === "idle",
    );
    const walkSlot = THE_WANDERERS_HERO_VISUAL_SET.slots.find(
      (s) => s.slotId === "walk",
    );
    const dodgeSlot = THE_WANDERERS_HERO_VISUAL_SET.slots.find(
      (s) => s.slotId === "dodge",
    );
    const hitSlot = THE_WANDERERS_HERO_VISUAL_SET.slots.find(
      (s) => s.slotId === "hit",
    );

    expect(selectVisualFrameIndex(idleSlot?.frames ?? [], 0, "loop")).toBe(0);
    expect(selectVisualFrameIndex(idleSlot?.frames ?? [], 2200, "loop")).toBe(
      6,
    );
    expect(selectVisualFrameIndex(walkSlot?.frames ?? [], 200, "loop")).toBe(2);
    expect(selectVisualFrameIndex(dodgeSlot?.frames ?? [], 0, "once")).toBe(0);
    expect(selectVisualFrameIndex(dodgeSlot?.frames ?? [], 200, "once")).toBe(
      2,
    );
    expect(selectVisualFrameIndex(hitSlot?.frames ?? [], 0, "once")).toBe(0);
    expect(selectVisualFrameIndex(hitSlot?.frames ?? [], 200, "once")).toBe(2);

    const emberIdle = getHeroIdlePreviewForAffinity("ember");
    expect(emberIdle.frameCount).toBe(8);
    expect(emberIdle.durationsMs.length).toBe(8);
    expect(emberIdle.stripUrl).toContain(
      "/the-wanderers/hero-ember/idle-strip.png",
    );

    const frostIdle = getHeroIdlePreviewForAffinity("frost");
    expect(frostIdle.frameCount).toBe(8);
    expect(frostIdle.durationsMs.length).toBe(8);
    expect(frostIdle.stripUrl).toContain(
      "/the-wanderers/hero-frost/idle-strip.png",
    );

    const earthIdle = getHeroIdlePreviewForAffinity("verdant");
    expect(earthIdle.frameCount).toBe(8);
    expect(earthIdle.durationsMs.length).toBe(8);
    expect(earthIdle.stripUrl).toContain(
      "/the-wanderers/hero-earth/idle-strip.png",
    );

    expect(getHeroVisualSetForAffinity("verdant")).toBe(
      THE_WANDERERS_EARTH_HERO_VISUAL_SET,
    );
    expect(getHeroPortraitForAffinity("verdant")).toBe(
      THE_WANDERERS_EARTH_HERO_PORTRAIT_SRC,
    );
    for (const [slotId, file] of Object.entries({
      dodge: "dodge-strip.png",
      hit: "hit-strip.png",
      idle: "idle-strip.png",
      walk: "walk-strip.png",
    })) {
      const dims = readPngDimensions(join(EARTH_PUBLIC_ROOT, file));
      const slot = THE_WANDERERS_EARTH_HERO_VISUAL_SET.slots.find(
        (s) => s.slotId === slotId,
      );
      expect(dims.height).toBe(272);
      expect(dims.width).toBe((slot?.frames.length ?? 0) * 240);
    }

    const baseIdle = getHeroIdlePreviewForAffinity(null);
    expect(baseIdle.frameCount).toBe(8);
    expect(baseIdle.durationsMs.length).toBe(8);
    expect(baseIdle.stripUrl).toContain("/the-wanderers/hero/idle-strip.png");
  });

  it("ships all 36 branching Lv. 10 & Lv. 15 hero folders with 272×272 portraits and normalized strips", () => {
    const branchIds = [
      "ember-titan",
      "ember-pyro",
      "ember-comet",
      "ember-sovereign",
      "ember-inferno",
      "ember-phoenix",
      "ember-obsidian",
      "ember-caldera",
      "ember-archmage",
      "ember-hellfire",
      "ember-meteor",
      "ember-blitz",
      "frost-shade",
      "frost-bastion",
      "frost-oracle",
      "frost-monarch",
      "frost-wraith",
      "frost-valkyrie",
      "frost-reaper",
      "frost-mirage",
      "frost-juggernaut",
      "frost-paladin",
      "frost-tempest",
      "frost-astral",
      "verdant-elder",
      "verdant-cairn",
      "verdant-bloom",
      "verdant-worldtree",
      "verdant-titan",
      "verdant-myth",
      "verdant-stag",
      "verdant-briar",
      "verdant-bastion",
      "verdant-obsidian",
      "verdant-mycelium",
      "verdant-blossom",
    ] as const;

    const wanderersPublic = join(
      import.meta.dir,
      "../../../../public/the-wanderers",
    );
    for (const formId of branchIds) {
      expect(getBranchHeroPortraitSrc(formId)).toBe(
        `/the-wanderers/hero-${formId}/portrait.png`,
      );
      const set = getBranchHeroVisualSet(formId);
      const dir = join(wanderersPublic, `hero-${formId}`);
      const portrait = readPngDimensions(join(dir, "portrait.png"));
      expect(portrait.width).toBe(272);
      expect(portrait.height).toBe(272);

      for (const [slotId, file] of Object.entries({
        dodge: "dodge-strip.png",
        hit: "hit-strip.png",
        idle: "idle-strip.png",
        walk: "walk-strip.png",
      })) {
        const dims = readPngDimensions(join(dir, file));
        const slot = set.slots.find((s) => s.slotId === slotId);
        expect(dims.height).toBe(272);
        expect(dims.width).toBe((slot?.frames.length ?? 0) * 240);
      }
    }
  });

  it("cuts out enclosed white branch and root pockets on Worldtree Avatar while preserving egg body opacity", () => {
    const worldtreeDir = join(
      import.meta.dir,
      "../../../../public/the-wanderers/hero-verdant-worldtree",
    );
    const portrait = decodePngRgba(join(worldtreeDir, "portrait.png"));
    const alphaAt = (x: number, y: number) =>
      portrait.pixels[(y * portrait.width + x) * 4 + 3];

    // Enclosed pockets between tree trunks, hanging vine loops, and ankle roots must be transparent
    expect(alphaAt(145, 64)).toBe(0);
    expect(alphaAt(68, 106)).toBe(0);
    expect(alphaAt(188, 84)).toBe(0);
    expect(alphaAt(86, 229)).toBe(0);
    expect(alphaAt(196, 223)).toBe(0);

    // Interior egg face and root-veined belly must remain 100% opaque
    expect(alphaAt(150, 100)).toBe(255);
    expect(alphaAt(130, 180)).toBe(255);

    // Cache-busting query suffix ensures browsers reload cleaned Worldtree sheets
    expect(getHeroPortraitForEvolution("verdant", "verdant-worldtree")).toBe(
      "/the-wanderers/hero-verdant-worldtree/portrait.png?v=3",
    );
    expect(
      getHeroIdlePreviewForEvolution("verdant", "verdant-worldtree").stripUrl,
    ).toBe("/the-wanderers/hero-verdant-worldtree/idle-strip.png?v=3");
  });

  it("ships redesigned Geo Behemoth sheets with clean cutouts, opaque visor face, and cache-busting", () => {
    const obsidianDir = join(
      import.meta.dir,
      "../../../../public/the-wanderers/hero-verdant-obsidian",
    );
    const portrait = decodePngRgba(join(obsidianDir, "portrait.png"));
    const alphaAt = (x: number, y: number) =>
      portrait.pixels[(y * portrait.width + x) * 4 + 3];

    // Exterior margins, side clearance (armless silhouette), and gap between stubby feet must be transparent
    expect(alphaAt(5, 5)).toBe(0);
    expect(alphaAt(30, 140)).toBe(0);
    expect(alphaAt(242, 140)).toBe(0);
    expect(alphaAt(136, 238)).toBe(0);

    // Interior white egg face inside the stone visor must remain 100% opaque
    expect(alphaAt(142, 110)).toBe(255);

    // Cache-busting query suffix ensures browsers reload the redesigned Geo Behemoth sheets
    expect(getHeroPortraitForEvolution("verdant", "verdant-obsidian")).toBe(
      "/the-wanderers/hero-verdant-obsidian/portrait.png?v=4",
    );
    expect(
      getHeroIdlePreviewForEvolution("verdant", "verdant-obsidian").stripUrl,
    ).toBe("/the-wanderers/hero-verdant-obsidian/idle-strip.png?v=4");
  });

  it("ships redesigned Solstice Keeper sheets with clean cutouts, opaque egg face, and cache-busting", () => {
    const blossomDir = join(
      import.meta.dir,
      "../../../../public/the-wanderers/hero-verdant-blossom",
    );
    const portrait = decodePngRgba(join(blossomDir, "portrait.png"));
    const alphaAt = (x: number, y: number) =>
      portrait.pixels[(y * portrait.width + x) * 4 + 3];

    // Exterior margins, enclosed gap between staff and wreath, and gap between boots must be transparent
    expect(alphaAt(5, 5)).toBe(0);
    expect(alphaAt(202, 145)).toBe(0);
    expect(alphaAt(128, 255)).toBe(0);

    // Interior white egg face and left sleeve highlight must remain 100% opaque
    expect(alphaAt(125, 140)).toBe(255);
    expect(alphaAt(48, 196)).toBe(255);

    // Cache-busting query suffix ensures browsers reload the redesigned Solstice Keeper sheets
    expect(getHeroPortraitForEvolution("verdant", "verdant-blossom")).toBe(
      "/the-wanderers/hero-verdant-blossom/portrait.png?v=4",
    );
    expect(
      getHeroIdlePreviewForEvolution("verdant", "verdant-blossom").stripUrl,
    ).toBe("/the-wanderers/hero-verdant-blossom/idle-strip.png?v=4");
  });
});
