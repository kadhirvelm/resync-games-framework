import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  ensureHeroVisualSetRegistered,
  getBranchHeroPortraitSrc,
  getBranchHeroVisualSet,
  getHeroIdlePreviewForAffinity,
  getHeroPortraitForAffinity,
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
});
