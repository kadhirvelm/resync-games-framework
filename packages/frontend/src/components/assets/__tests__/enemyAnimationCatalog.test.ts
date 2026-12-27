import { describe, expect, it } from "bun:test";
import { buildEnemyAnimationCatalog } from "../enemyAnimationCatalog";

describe("enemyAnimationCatalog", () => {
  it("lists Mossroot Golem first, Alpha Bramble Sprite, Mossroot trio, training dummy, and all three biome slimes with live strips and spawn rooms", () => {
    const catalog = buildEnemyAnimationCatalog();
    expect(catalog.animated.map((e) => e.id)).toEqual([
      "mossroot-golem",
      "acorn-sproutling",
      "alpha-bramble-sprite",
      "loam-burrower",
      "moss-slime",
      "mushroom-archer",
      "rootcaller",
      "stoneback-mimic",
      "training-dummy",
      "frost-prism",
      "frost-slime",
      "glacier-shell",
      "hoarfrost-warden",
      "permafrost-spire",
      "rime-wing",
      "ember-slime",
      "fire-elemental",
      "phoenix",
    ]);

    const alphaSprite = catalog.animated.find(
      (e) => e.id === "alpha-bramble-sprite",
    );
    expect(alphaSprite?.isBoss).toBe(false);
    expect(alphaSprite?.missingRequiredClips).toEqual([]);
    expect(alphaSprite?.clips.map((c) => c.key)).toEqual([
      "idle",
      "walk",
      "hit",
      "death",
      "attack-ember-volley",
      "attack-bramble-snare",
      "attack-thorn-lunge",
    ]);
    expect(alphaSprite?.spawns.map((s) => s.id)).toEqual(["sprite-3"]);

    const golem = catalog.animated.find((e) => e.id === "mossroot-golem");
    expect(golem?.isBoss).toBe(true);
    expect(golem?.missingRequiredClips).toEqual([]);
    expect(golem?.clips.map((c) => c.key)).toEqual([
      "intro",
      "idle",
      "walk",
      "hit",
      "roar",
      "death",
      "attack-root-slam",
      "attack-leap-slam",
      "attack-donut-ring",
      "attack-fissure-lines",
      "attack-triple-dash-chain",
    ]);
    expect(golem?.clips[0]?.stripUrl).toBe(
      "/the-wanderers/enemies/mossroot-golem/intro-strip.png",
    );

    const moss = catalog.animated.find((e) => e.id === "moss-slime");
    expect(moss?.spawns.map((s) => s.id)).toEqual([
      "slime-1",
      "slime-4",
      "slime-5",
      "slime-2",
      "slime-3",
    ]);
    expect(moss?.missingRequiredClips).toEqual([]);
    expect(moss?.clips.map((c) => c.key)).toEqual(["idle", "attack", "hit"]);
    expect(moss?.clips[0]?.frameCount).toBe(6);
    expect(moss?.clips[0]?.stripUrl).toBe(
      "/the-wanderers/enemies/moss-slime/idle-strip.png",
    );
    expect(moss?.clips[1]?.frameCount).toBe(4);
    expect(moss?.clips[1]?.stripUrl).toBe(
      "/the-wanderers/enemies/moss-slime/attack-strip.png",
    );

    const frost = catalog.animated.find((e) => e.id === "frost-slime");
    expect(frost?.spawns.map((s) => s.roomName)).toEqual([
      "Rime Entryway",
      "Rime Entryway",
      "Glacial Crossing",
      "Frostwell Spring",
      "Glacial Crossing",
      "Permafrost Bastion",
    ]);

    const ember = catalog.animated.find((e) => e.id === "ember-slime");
    expect(ember?.spawns.map((s) => s.roomName)).toEqual([
      "Ash Gatehouse",
      "Magma Tunnels",
      "Caldera Crown",
      "Caldera Crown",
    ]);
  });

  it("excludes enemies that already have custom animated art from the pending checklist", () => {
    const catalog = buildEnemyAnimationCatalog();
    const pendingNames = new Set(catalog.pending.map((p) => p.displayName));
    expect(pendingNames.has("Moss Slime")).toBe(false);
    expect(pendingNames.has("Frost Slime")).toBe(false);
    expect(pendingNames.has("Ember Slime")).toBe(false);

    expect(pendingNames.has("Mossroot Golem")).toBe(false);

    const bosses = catalog.pending.filter((p) => p.isBoss);
    expect(bosses.map((b) => b.displayName)).toEqual([
      "Frostbound Monolith",
      "Cinder Wyrm",
      "Astral Archon",
    ]);
  });
});
