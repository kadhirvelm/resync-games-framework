import { describe, expect, test } from "bun:test";
import { createWildsGameplayState } from "../logic/homeTown";
import { areaKey, areaVisualSets } from "../views/canvas/areaAssets";
import {
  type VisualMediaImageLike,
  VisualSetMediaCache,
} from "../views/canvas/visualSetResolver";

describe("area art", () => {
  test("separates standalone maps and landings from the floors sharing their coordinates or number", () => {
    expect(areaKey("haven", 0)).not.toBe(areaKey("tower", 0));
    expect(areaKey("tower", 300)).not.toBe(areaKey("tower", -200));
    expect(areaKey("tower", -200)).toBe(areaKey("tower", -103));
  });
  test("prepares the distant golem on entry, not in the base or Frostspire", () => {
    const game = createWildsGameplayState(4);
    const sets = (x: number) =>
      [...areaVisualSets("tower", x, game)].map((set) => set.id);
    expect(sets(-210)).toContain("the-wanderers-enemy-mossroot-golem");
    expect(sets(-233)).not.toContain("the-wanderers-enemy-mossroot-golem");
    expect(sets(0)).not.toContain("the-wanderers-enemy-mossroot-golem");
  });
  test("joins a pending image once, waits through decode and settles failed files", async () => {
    let release!: () => void;
    const decode = new Promise<void>((resolve) => {
      release = resolve;
    });
    const images: VisualMediaImageLike[] = [];
    const cache = new VisualSetMediaCache({
      createImage: () => {
        const image = {
          crossOrigin: null,
          decode: () => decode,
          naturalHeight: 2,
          naturalWidth: 2,
          onerror: null,
          onload: null,
          src: "",
        };
        images.push(image);
        return image;
      },
    });
    const src = "https://localhost/hero.png";
    cache.getImage(src);
    const tasks = cache.collectLoads(() => {
      cache.getImage(src);
      cache.getImage(src);
      cache.getImage("https://localhost/missing.png");
    });
    expect(tasks).toHaveLength(2);
    images[0]?.onload?.();
    images[1]?.onerror?.();
    expect(cache.getImage(src)).toBeNull();
    release();
    await Promise.all(tasks);
    expect(cache.getImage(src)).toBe(images[0]);
    expect(images).toHaveLength(2);
  });
});
