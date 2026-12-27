import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  ensureAbilityVisualSetsRegistered,
  getAbilityIconSrc,
  getGemCutIconSrc,
  hexToRgbUnit,
  resolveAbilityIconUrl,
  THE_WANDERERS_ABILITY_ICONS,
  THE_WANDERERS_ABILITY_VFX,
  THE_WANDERERS_GEM_CUT_ICONS,
} from "../data/abilityVisualSet";
import { resolveAbilityWeaponIconUrl } from "../data/weaponVisualSet";

const PUBLIC_ROOT = join(import.meta.dir, "../../../../public/the-wanderers");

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

describe("abilityVisualSet", () => {
  it("ships 256×256 PNG icons for Ink Nova, all 3 evolution class abilities, and all 6 gem cuts", () => {
    for (const [key, relUrl] of Object.entries(THE_WANDERERS_ABILITY_ICONS)) {
      expect(relUrl).toBe(`/the-wanderers/abilities/${key}.png`);
      const dims = readPngDimensions(
        join(PUBLIC_ROOT, "abilities", `${key}.png`),
      );
      expect(dims.width).toBe(256);
      expect(dims.height).toBe(256);
    }

    for (const [cut, relUrl] of Object.entries(THE_WANDERERS_GEM_CUT_ICONS)) {
      expect(relUrl).toBe(`/the-wanderers/gems/${cut}.png`);
      const dims = readPngDimensions(join(PUBLIC_ROOT, "gems", `${cut}.png`));
      expect(dims.width).toBe(256);
      expect(dims.height).toBe(256);
    }

    for (const [slot, relUrl] of Object.entries(THE_WANDERERS_ABILITY_VFX)) {
      expect(relUrl.split("?")[0]).toBe(
        `/the-wanderers/vfx/abilities/${slot}.png`,
      );
      const dims = readPngDimensions(
        join(PUBLIC_ROOT, "vfx", "abilities", `${slot}.png`),
      );
      expect(dims.width).toBe(512);
      expect(dims.height).toBe(512);
    }
  });

  it("resolves Ink Nova, evolution class abilities, and explicit iconUrl overrides", () => {
    expect(resolveAbilityIconUrl({ id: "ink-nova" })).toBe(
      getAbilityIconSrc("ink-nova"),
    );
    expect(
      resolveAbilityWeaponIconUrl({
        effect: {
          color: "#a855f7",
          damageScale: 1,
          kind: "aoe-burst",
          radius: 3,
        },
        id: "ink-nova",
      }),
    ).toBe(getAbilityIconSrc("ink-nova"));

    expect(resolveAbilityIconUrl({ id: "evo-class-ember-1" })).toBe(
      getAbilityIconSrc("evo-ember"),
    );
    expect(resolveAbilityIconUrl({ id: "evo-class-frost-2" })).toBe(
      getAbilityIconSrc("evo-frost"),
    );
    expect(resolveAbilityIconUrl({ id: "evo-class-verdant-3" })).toBe(
      getAbilityIconSrc("evo-verdant"),
    );
    expect(resolveAbilityIconUrl({ id: "custom" }, "frost")).toBe(
      getAbilityIconSrc("evo-frost"),
    );
    expect(
      resolveAbilityIconUrl({ iconUrl: "/custom.png", id: "ink-nova" }),
    ).toBe("/custom.png");
    expect(getGemCutIconSrc("prism")).toBe("/the-wanderers/gems/prism.png");
  });

  it("parses #rgb and #rrggbb hex strings into normalized RGB tuples", () => {
    const [r, g, b] = hexToRgbUnit("#ff8000");
    expect(r).toBeCloseTo(1, 3);
    expect(g).toBeCloseTo(128 / 255, 3);
    expect(b).toBeCloseTo(0, 3);

    expect(hexToRgbUnit("#0f0")).toEqual([0, 1, 0]);
    expect(hexToRgbUnit("invalid")).toEqual([1, 1, 1]);
  });

  it("preloads all registered ability icons, gem cuts, and VFX decals into a VisualSetMediaCache", () => {
    const expectedCount =
      Object.keys(THE_WANDERERS_ABILITY_ICONS).length +
      Object.keys(THE_WANDERERS_GEM_CUT_ICONS).length +
      Object.keys(THE_WANDERERS_ABILITY_VFX).length;
    const seen: string[] = [];
    const count = ensureAbilityVisualSetsRegistered({
      getImage(url: string) {
        seen.push(url);
        return null;
      },
    } as never);
    expect(count).toBe(expectedCount);
    expect(seen.length).toBe(expectedCount);
  });
});
