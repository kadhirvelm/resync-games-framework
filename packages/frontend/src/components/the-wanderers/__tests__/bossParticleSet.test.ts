import { describe, expect, it } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  BOSS_PARTICLE_PATHS,
  BOSS_PARTICLE_SPECS,
  type BossParticleSlot,
  ensureBossParticlesRegistered,
  ensureSharedVfxDecalsRegistered,
  extractBossVisualKey,
  getBossParticleImage,
  getBossParticleUrl,
  getSharedEnemyVfxImage,
  getSharedVfxDecalImage,
  SHARED_ENEMY_VFX_PATHS,
  SHARED_VFX_DECAL_PATHS,
  type SharedEnemyVfxSlot,
  type SharedVfxDecalSlot,
  tagBossVfxOutputs,
} from "../data/bossParticleSet";
import { VisualSetMediaCache } from "../views/canvas/visualSetResolver";

const PUBLIC_DIR = join(import.meta.dir, "../../../../public");

function createStubCache(): {
  cache: VisualSetMediaCache;
  requested: string[];
} {
  const requested: string[] = [];
  const cache = new VisualSetMediaCache({
    createImage: () => {
      let src = "";
      const img = {
        complete: true,
        crossOrigin: null as string | null,
        naturalHeight: 256,
        naturalWidth: 256,
        onerror: null as ((event?: unknown) => void) | null,
        onload: null as ((event?: unknown) => void) | null,
        get src() {
          return src;
        },
        set src(value: string) {
          src = value;
          requested.push(value);
          img.onload?.();
        },
      };
      return img;
    },
  });
  return { cache, requested };
}

describe("bossParticleSet", () => {
  it("defines canonical filename & orientation specs for all 11 boss particle slots", () => {
    const expectedSlots: BossParticleSlot[] = [
      "shockwave-ring",
      "fissure-crack",
      "bramble-web-projectile",
      "bramble-web-zone",
      "rock-debris",
      "moss-leaf-puff",
      "slam-impact-crater",
      "dash-dust-streak",
      "dash-trail-patch",
      "falling-boulder",
      "perimeter-hazard",
    ];
    for (const slot of expectedSlots) {
      expect(BOSS_PARTICLE_SPECS[slot].filename).toBe(`${slot}.png`);
      expect(BOSS_PARTICLE_SPECS[slot].usage.length).toBeGreaterThan(0);
    }
    expect(BOSS_PARTICLE_SPECS["bramble-web-projectile"].directionalRight).toBe(
      true,
    );
    expect(BOSS_PARTICLE_SPECS["dash-dust-streak"].directionalRight).toBe(true);
    expect(BOSS_PARTICLE_SPECS["shockwave-ring"].directionalRight).toBe(false);
  });

  it("extracts canonical boss visual keys cleanly from VisualSetDefinition IDs", () => {
    expect(
      extractBossVisualKey({ id: "the-wanderers-enemy-mossroot-golem" }),
    ).toBe("mossroot-golem");
    expect(extractBossVisualKey({ id: "custom-enemy-set" })).toBeUndefined();
    expect(extractBossVisualKey(undefined)).toBeUndefined();
  });

  it("ships all 11 transparent particle PNGs for Mossroot Golem on disk", () => {
    const entries = BOSS_PARTICLE_PATHS["mossroot-golem"];
    expect(entries).toBeDefined();
    const expectedSlots = Object.keys(
      BOSS_PARTICLE_SPECS,
    ) as BossParticleSlot[];
    expect(expectedSlots).toHaveLength(11);
    for (const slot of expectedSlots) {
      const publicUrl = entries?.[slot];
      expect(publicUrl).toBe(
        `/the-wanderers/enemies/mossroot-golem/particles/${slot}.png`,
      );
      const diskPath = join(PUBLIC_DIR, publicUrl ?? "");
      expect(existsSync(diskPath)).toBe(true);
      const bytes = readFileSync(diskPath);
      expect(bytes.readUInt32BE(16)).toBeGreaterThanOrEqual(256);
      expect(bytes.readUInt32BE(20)).toBeGreaterThanOrEqual(256);
    }
  });

  it("returns null / undefined cleanly for unauthored bosses so procedural fallbacks remain active", () => {
    const { cache, requested } = createStubCache();
    expect(getBossParticleUrl("unauthored-boss", "shockwave-ring")).toBe(
      undefined,
    );
    expect(
      getBossParticleImage("unauthored-boss", "shockwave-ring", cache),
    ).toBeNull();
    expect(ensureBossParticlesRegistered("unauthored-boss", cache)).toBe(0);
    expect(requested).toHaveLength(0);
  });

  it("registers and resolves all shipped Mossroot Golem particle images lazily and deduplicates repeats", () => {
    const { cache, requested } = createStubCache();
    expect(ensureBossParticlesRegistered("mossroot-golem", cache)).toBe(11);
    expect(ensureBossParticlesRegistered("mossroot-golem", cache)).toBe(0);
    expect(requested).toHaveLength(11);
    const img = getBossParticleImage("mossroot-golem", "shockwave-ring", cache);
    expect(img).not.toBeNull();
  });

  it("ships and registers all 4 shared painted VFX decals on disk", () => {
    const slots = Object.keys(SHARED_VFX_DECAL_PATHS) as SharedVfxDecalSlot[];
    expect(slots).toHaveLength(4);
    for (const slot of slots) {
      const diskPath = join(PUBLIC_DIR, SHARED_VFX_DECAL_PATHS[slot]);
      expect(existsSync(diskPath)).toBe(true);
    }

    const { cache, requested } = createStubCache();
    expect(ensureSharedVfxDecalsRegistered(cache)).toBe(4);
    expect(ensureSharedVfxDecalsRegistered(cache)).toBe(0);
    const enemySlots = Object.keys(
      SHARED_ENEMY_VFX_PATHS,
    ) as SharedEnemyVfxSlot[];
    expect(enemySlots).toHaveLength(5);
    for (const slot of enemySlots) {
      expect(existsSync(join(PUBLIC_DIR, SHARED_ENEMY_VFX_PATHS[slot]))).toBe(
        true,
      );
      expect(getSharedEnemyVfxImage(slot, cache)).not.toBeNull();
    }
    expect(requested).toHaveLength(9);
    for (const slot of slots) {
      expect(getSharedVfxDecalImage(slot, cache)).not.toBeNull();
    }
  });

  it("tags boss-emitted projectiles, ground hazards, and attack effects with visualSourceKey and slot hints", () => {
    const batch = tagBossVfxOutputs("mossroot-golem", {
      effects: [
        {
          affinity: null,
          angle: 0,
          color: "#dc2626",
          durationSeconds: 0.4,
          id: "bdonut-1",
          kind: "nova",
          origin: { x: 0, y: 0 },
          radius: 4,
          remainingSeconds: 0.4,
        },
        {
          affinity: null,
          angle: 0,
          color: "#366931",
          durationSeconds: 0.4,
          id: "bmeteor-2",
          kind: "nova",
          origin: { x: 1, y: 1 },
          radius: 2,
          remainingSeconds: 0.4,
        },
        {
          affinity: null,
          angle: 0,
          color: "#cbd5e1",
          durationSeconds: 0.4,
          id: "bwebfx-3",
          kind: "nova",
          origin: { x: 2, y: 2 },
          radius: 1.5,
          remainingSeconds: 0.4,
        },
      ],
      groundHazards: [
        {
          color: "#cbd5e1",
          damagePerTick: 4,
          durationSeconds: 5,
          id: "bwebzone-1",
          kind: "web",
          ownerTeam: "enemy",
          position: { x: 0, y: 0 },
          radius: 1.8,
          remainingSeconds: 5,
          tickAccumulator: 0,
          tickIntervalSeconds: 0.75,
        },
        {
          color: "#366931",
          damagePerTick: 5,
          durationSeconds: 4.5,
          id: "bperim-2",
          kind: "flame",
          ownerTeam: "enemy",
          position: { x: 3, y: 0 },
          radius: 1.25,
          remainingSeconds: 4.5,
          tickAccumulator: 0,
          tickIntervalSeconds: 0.7,
        },
        {
          color: "#366931",
          damagePerTick: 4,
          durationSeconds: 2.2,
          id: "bdashtrail-3",
          kind: "flame",
          ownerTeam: "enemy",
          position: { x: -2, y: 0 },
          radius: 0.85,
          remainingSeconds: 2.2,
          tickAccumulator: 0,
          tickIntervalSeconds: 0.65,
        },
      ],
      projectiles: [
        {
          color: "#e2e8f0",
          damage: 8,
          id: "bweb-1",
          position: { x: 0, y: 0 },
          radius: 0.3,
          remainingSeconds: 2,
          spawnWebOnHit: true,
          velocity: { x: 5, y: 0 },
        },
      ],
    });

    expect(batch.projectiles[0]?.visualSourceKey).toBe("mossroot-golem");
    expect(batch.projectiles[0]?.visualParticleSlot).toBe(
      "bramble-web-projectile",
    );
    expect(batch.groundHazards[0]?.visualSourceKey).toBe("mossroot-golem");
    expect(batch.groundHazards[0]?.visualParticleSlot).toBe("bramble-web-zone");
    expect(batch.groundHazards[1]?.visualParticleSlot).toBe("perimeter-hazard");
    expect(batch.groundHazards[2]?.visualParticleSlot).toBe("dash-trail-patch");
    expect(batch.effects[0]?.visualParticleSlot).toBe("shockwave-ring");
    expect(batch.effects[1]?.visualParticleSlot).toBe("slam-impact-crater");
    expect(batch.effects[2]?.visualParticleSlot).toBe("moss-leaf-puff");
  });
});
