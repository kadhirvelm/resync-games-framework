import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  BOSS_VISUAL_KEYS,
  ensureBossVisualSetRegistered,
  ensureEnemyVisualSetsRegistered,
  getEnemyVisualSet,
  LAZY_ENEMY_VISUAL_KEYS,
  type RegularEnemyVisualKey,
  THE_WANDERERS_ENEMY_VISUALS,
} from "../data/enemyVisualSet";
import { ENEMY_STARTER_PRESETS } from "../logic/enemyLab/catalog";
import { createSwarmerMinionBlueprint } from "../logic/enemyLab/runtime";
import {
  BOSS_REVEAL_DURATION_SECONDS,
  createInitialGameplayState,
  spawnEnemyConstruct,
  stepGameplayLoop,
  triggerBasicAttack,
} from "../logic/gameplayLoop";
import { dealWildsEnemies, enemyKillXp } from "../logic/wildsRun";
import { VisualSetMediaCache } from "../views/canvas/visualSetResolver";

const ENEMIES_PUBLIC_ROOT = join(
  import.meta.dir,
  "../../../../public/the-wanderers/enemies",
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

describe("enemyVisualSet", () => {
  it("ships normalized 256×256 portraits, 6-frame idle strips, and 4-frame attack strips for all three biome slimes", () => {
    const keys: RegularEnemyVisualKey[] = [
      "moss-slime",
      "frost-slime",
      "ember-slime",
    ];
    for (const key of keys) {
      const portrait = readPngDimensions(
        join(ENEMIES_PUBLIC_ROOT, key, "portrait.png"),
      );
      const idleStrip = readPngDimensions(
        join(ENEMIES_PUBLIC_ROOT, key, "idle-strip.png"),
      );
      const attackStrip = readPngDimensions(
        join(ENEMIES_PUBLIC_ROOT, key, "attack-strip.png"),
      );
      const hitStrip = readPngDimensions(
        join(ENEMIES_PUBLIC_ROOT, key, "hit-strip.png"),
      );
      expect(portrait).toEqual({ height: 256, width: 256 });
      expect(idleStrip).toEqual({ height: 256, width: 256 * 6 });
      expect(attackStrip).toEqual({ height: 256, width: 256 * 4 });
      expect(hitStrip).toEqual({ height: 256, width: 256 * 3 });

      const visualSet = getEnemyVisualSet(key);
      expect(visualSet).toBeDefined();
      const idleSlot = visualSet?.slots.find((s) => s.slotId === "idle");
      const attackSlot = visualSet?.slots.find((s) => s.slotId === "attack");
      const hitSlot = visualSet?.slots.find((s) => s.slotId === "hit");
      expect(idleSlot?.frames).toHaveLength(6);
      expect(idleSlot?.facing).toBe("right");
      expect(attackSlot?.frames).toHaveLength(4);
      expect(attackSlot?.loop).toBe(false);
      expect(hitSlot?.frames).toHaveLength(3);
      expect(hitSlot?.loop).toBe(false);
    }
  });

  it("ships all 11 normalized 512×512 strips + portrait for Mossroot Golem and loads them lazily", () => {
    const bossDir = join(ENEMIES_PUBLIC_ROOT, "mossroot-golem");
    expect(readPngDimensions(join(bossDir, "portrait.png"))).toEqual({
      height: 512,
      width: 512,
    });
    const expectedStrips: ReadonlyArray<[string, number]> = [
      ["intro-strip.png", 6],
      ["idle-strip.png", 6],
      ["walk-strip.png", 6],
      ["hit-strip.png", 3],
      ["roar-strip.png", 4],
      ["death-strip.png", 5],
      ["attack-root-slam-strip.png", 5],
      ["attack-leap-slam-strip.png", 5],
      ["attack-donut-ring-strip.png", 4],
      ["attack-fissure-lines-strip.png", 4],
      ["attack-triple-dash-chain-strip.png", 4],
    ];
    for (const [file, frames] of expectedStrips) {
      expect(readPngDimensions(join(bossDir, file))).toEqual({
        height: 512,
        width: 512 * frames,
      });
    }

    const requested: string[] = [];
    const cache = new VisualSetMediaCache({
      createImage: () => {
        let src = "";
        return {
          complete: false,
          crossOrigin: null,
          naturalHeight: 0,
          naturalWidth: 0,
          onerror: null,
          onload: null,
          get src() {
            return src;
          },
          set src(value: string) {
            src = value;
            requested.push(value);
          },
        };
      },
    });
    expect(BOSS_VISUAL_KEYS.has("mossroot-golem")).toBe(true);
    const lazyCount = ensureBossVisualSetRegistered("mossroot-golem", cache);
    expect(lazyCount).toBe(23);
    expect(requested.length).toBe(23);
    expect(ensureBossVisualSetRegistered("mossroot-golem", cache)).toBe(0);
  });

  it("ships all 7 normalized 512×512 strips + portrait for Alpha Bramble Sprite and loads them lazily", () => {
    const alphaDir = join(ENEMIES_PUBLIC_ROOT, "alpha-bramble-sprite");
    expect(readPngDimensions(join(alphaDir, "portrait.png"))).toEqual({
      height: 512,
      width: 512,
    });
    const expectedStrips: ReadonlyArray<[string, number]> = [
      ["idle-strip.png", 6],
      ["walk-strip.png", 6],
      ["hit-strip.png", 3],
      ["death-strip.png", 5],
      ["attack-ember-volley-strip.png", 5],
      ["attack-bramble-snare-strip.png", 5],
      ["attack-thorn-lunge-strip.png", 5],
    ];
    for (const [file, frames] of expectedStrips) {
      expect(readPngDimensions(join(alphaDir, file))).toEqual({
        height: 512,
        width: 512 * frames,
      });
    }

    const requested: string[] = [];
    const cache = new VisualSetMediaCache({
      createImage: () => {
        let src = "";
        return {
          complete: false,
          crossOrigin: null,
          naturalHeight: 0,
          naturalWidth: 0,
          onerror: null,
          onload: null,
          get src() {
            return src;
          },
          set src(value: string) {
            src = value;
            requested.push(value);
          },
        };
      },
    });
    expect(LAZY_ENEMY_VISUAL_KEYS.has("alpha-bramble-sprite")).toBe(true);
    const lazyCount = ensureBossVisualSetRegistered(
      "alpha-bramble-sprite",
      cache,
    );
    expect(lazyCount).toBe(8);
    expect(requested.length).toBe(8);
    expect(ensureBossVisualSetRegistered("alpha-bramble-sprite", cache)).toBe(
      0,
    );
  });

  it("registers and preloads every regular slime rendition on a VisualSetMediaCache (bosses stay lazy)", () => {
    const requested: string[] = [];
    const cache = new VisualSetMediaCache({
      createImage: () => {
        let src = "";
        return {
          complete: false,
          crossOrigin: null,
          naturalHeight: 0,
          naturalWidth: 0,
          onerror: null,
          onload: null,
          get src() {
            return src;
          },
          set src(value: string) {
            src = value;
            requested.push(value);
          },
        };
      },
    });

    const count = ensureEnemyVisualSetsRegistered(cache);
    const expectedOrigin =
      typeof window !== "undefined" &&
      window.location?.origin &&
      window.location.origin !== "null"
        ? window.location.origin
        : "";
    const regularCount = Object.keys(THE_WANDERERS_ENEMY_VISUALS).filter(
      (k) => !LAZY_ENEMY_VISUAL_KEYS.has(k as RegularEnemyVisualKey),
    ).length;
    expect(count).toBe(regularCount * 4 + 1);
    expect(
      requested.some((u) => u.includes("mossroot-golem/intro-strip.png")),
    ).toBe(false);
    expect(
      requested.some((u) =>
        u.includes("alpha-bramble-sprite/attack-ember-volley-strip.png"),
      ),
    ).toBe(false);
    expect(requested).toContain(
      `${expectedOrigin}/the-wanderers/enemies/moss-slime/idle-strip.png`,
    );
    expect(requested).toContain(
      `${expectedOrigin}/the-wanderers/enemies/moss-slime/attack-strip.png`,
    );
    expect(requested).toContain(
      `${expectedOrigin}/the-wanderers/enemies/moss-slime/hit-strip.png`,
    );
    expect(requested).toContain(
      `${expectedOrigin}/the-wanderers/enemies/frost-slime/idle-strip.png`,
    );
    expect(requested).toContain(
      `${expectedOrigin}/the-wanderers/enemies/frost-slime/attack-strip.png`,
    );
    expect(requested).toContain(
      `${expectedOrigin}/the-wanderers/enemies/frost-slime/hit-strip.png`,
    );
    expect(requested).toContain(
      `${expectedOrigin}/the-wanderers/enemies/ember-slime/idle-strip.png`,
    );
    expect(requested).toContain(
      `${expectedOrigin}/the-wanderers/enemies/ember-slime/attack-strip.png`,
    );
    expect(requested).toContain(
      `${expectedOrigin}/the-wanderers/enemies/ember-slime/hit-strip.png`,
    );
  });

  it("ships normalized 256×256 portraits, 6-frame idle strips, 4-frame attack strips, and 3-frame hit strips for Acorn Sproutling, Mushroom Archer and Mossroot trio", () => {
    for (const key of [
      "acorn-sproutling",
      "mushroom-archer",
      "rootcaller",
      "loam-burrower",
      "stoneback-mimic",
    ]) {
      const dir = join(ENEMIES_PUBLIC_ROOT, key);
      expect(readPngDimensions(join(dir, "portrait.png"))).toEqual({
        height: 256,
        width: 256,
      });
      expect(readPngDimensions(join(dir, "idle-strip.png"))).toEqual({
        height: 256,
        width: 256 * 6,
      });
      expect(readPngDimensions(join(dir, "attack-strip.png"))).toEqual({
        height: 256,
        width: 256 * 4,
      });
      expect(readPngDimensions(join(dir, "hit-strip.png"))).toEqual({
        height: 256,
        width: 256 * 3,
      });
    }
  });

  it("binds moss, frost, ember slimes and Mossroot trio visual sets to their spawns", () => {
    const state = createInitialGameplayState(undefined, 1, null, 77);
    const byId = new Map(state.enemies.map((e) => [e.id, e]));

    expect(byId.get("earth-caller-1")?.visualSet?.id).toBe(
      "the-wanderers-enemy-rootcaller",
    );
    expect(byId.get("earth-caller-2")?.visualSet?.id).toBe(
      "the-wanderers-enemy-rootcaller",
    );
    expect(byId.get("earth-burrower-1")?.visualSet?.id).toBe(
      "the-wanderers-enemy-loam-burrower",
    );
    expect(byId.get("earth-burrower-2")?.visualSet?.id).toBe(
      "the-wanderers-enemy-loam-burrower",
    );
    expect(byId.get("earth-mimic-1")?.visualSet?.id).toBe(
      "the-wanderers-enemy-stoneback-mimic",
    );
    for (const id of [
      "earth-skirmisher-1",
      "earth-skirmisher-2",
      "earth-skirmisher-3",
    ]) {
      expect(byId.get(id)?.visualSet?.id).toBe(
        "the-wanderers-enemy-mushroom-archer",
      );
    }

    for (const id of ["slime-1", "slime-2", "slime-3"]) {
      expect(byId.get(id)?.visualSet?.id).toBe(
        "the-wanderers-enemy-moss-slime",
      );
    }
    for (const id of ["frost-wing-2", "frost-wing-3"]) {
      const enemy = byId.get(id);
      expect(enemy?.name).toBe("Frost Slime");
      expect(enemy?.visualSet?.id).toBe("the-wanderers-enemy-frost-slime");
    }
    for (const id of ["fire-impling-2", "fire-impling-3"]) {
      const enemy = byId.get(id);
      expect(enemy?.name).toBe("Ember Slime");
      expect(enemy?.visualSet?.id).toBe("the-wanderers-enemy-ember-slime");
    }

    const alphaSprite = byId.get("sprite-3");
    expect(alphaSprite?.visualSet?.id).toBe(
      "the-wanderers-enemy-alpha-bramble-sprite",
    );

    const golem = byId.get("boss-meadow-golem");
    expect(golem?.visualSet?.id).toBe("the-wanderers-enemy-mossroot-golem");
    // Boss stays untouchable during the intro roar cutscene
    if (golem) {
      const duringIntro = {
        ...state,
        enemies: [
          {
            ...golem,
            bossActivated: true,
            bossRevealSeconds: BOSS_REVEAL_DURATION_SECONDS,
          },
        ],
      };
      const swung = triggerBasicAttack(
        duringIntro,
        { x: golem.position.x - 1, y: golem.position.y },
        { x: 1, y: 0 },
      );
      expect(swung.gameplay.enemies[0]?.health).toBe(golem.maxHealth);
    }
  });

  it("never falls back to procedural cultist SVG on Rootcaller summons, Enemy Lab spawns, or Briar Sniper swaps", () => {
    const callerPreset = ENEMY_STARTER_PRESETS.find(
      (p) => p.id === "preset-brood-caller",
    );
    expect(callerPreset).toBeDefined();
    if (!callerPreset) return;

    const swarmer = createSwarmerMinionBlueprint(callerPreset);
    expect(swarmer.baseKind).toBe("slime");
    expect(swarmer.bodyShape).toBe("slime");
    expect(swarmer.name).toBe("Acorn Sproutling");
    expect(swarmer.stats.xpReward).toBe(0);

    const spawned = spawnEnemyConstruct(
      createInitialGameplayState(),
      callerPreset,
      { x: -160, y: 0 },
    );
    const spawnedCaller = spawned.enemies[spawned.enemies.length - 1];
    expect(spawnedCaller?.visualSet?.id).toBe("the-wanderers-enemy-rootcaller");

    const spawnedSwarmer = spawnEnemyConstruct(spawned, swarmer, {
      x: -158,
      y: 0,
    });
    const sprout = spawnedSwarmer.enemies[spawnedSwarmer.enemies.length - 1];
    expect(sprout?.visualSet?.id).toBe("the-wanderers-enemy-acorn-sproutling");
    if (sprout) {
      expect(enemyKillXp(sprout)).toBe(0);
    }

    // Rootcaller actually summons Acorn Sproutlings in the full Tower (even with 35+ enemies present!)
    // and killing a summon grants 0 XP while killing Rootcaller grants full XP.
    const fullWorld = createInitialGameplayState();
    const caller = fullWorld.enemies.find((e) => e.id === "earth-caller-1");
    expect(caller).toBeDefined();
    expect(fullWorld.enemies.length).toBeGreaterThan(12);
    if (caller) {
      expect(enemyKillXp(caller)).toBeGreaterThan(0);
      const readyCaller = {
        ...caller,
        attackCooldownSeconds: 0,
        telegraphRemainingSeconds: 0,
      };
      const nearPlayer = { x: caller.position.x + 2.5, y: caller.position.y };
      let sim = {
        ...fullWorld,
        enemies: [
          ...fullWorld.enemies.filter((e) => e.id !== caller.id),
          readyCaller,
        ],
      };
      for (let i = 0; i < 40; i += 1) {
        const res = stepGameplayLoop(sim, nearPlayer, false, 0.05);
        sim = res.gameplay;
        if (sim.enemies.some((e) => e.id.startsWith("summon-"))) break;
      }
      const summons = sim.enemies.filter((e) => e.id.startsWith("summon-"));
      expect(summons.length).toBeGreaterThanOrEqual(2);
      const firstSummon = summons[0];
      expect(firstSummon).toBeDefined();
      if (firstSummon) {
        expect(firstSummon.visualSet?.id).toBe(
          "the-wanderers-enemy-acorn-sproutling",
        );
        expect(enemyKillXp(firstSummon)).toBe(0);
        // Verify summoned sproutlings actively move toward the player to attack
        const firstSummonStartX = firstSummon.position.x;
        const chased = stepGameplayLoop(sim, nearPlayer, false, 0.25);
        const movedSummon = chased.gameplay.enemies.find(
          (e) => e.id === firstSummon.id,
        );
        expect(movedSummon).toBeDefined();
        if (movedSummon) {
          expect(Math.abs(movedSummon.position.x - nearPlayer.x)).toBeLessThan(
            Math.abs(firstSummonStartX - nearPlayer.x),
          );
        }
      }
    }

    const swapped = dealWildsEnemies(() => 0.1).find(
      (s) => s.id === "earth-caller-2",
    );
    expect(swapped?.presetId).toBe("preset-thorn-skirmisher");
    expect(swapped?.visualSetKey).toBe("mushroom-archer");
  });
});
