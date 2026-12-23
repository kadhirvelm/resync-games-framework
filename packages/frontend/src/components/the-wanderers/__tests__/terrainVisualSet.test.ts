import { describe, expect, test } from "bun:test";
import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  getMossrootTerrainImages,
  MOSSROOT_TERRAIN_PATHS,
} from "../data/terrainVisualSet";

const PUBLIC_ROOT = join(import.meta.dir, "../../../../public");

describe("terrainVisualSet", () => {
  test("ships compressed WebP files on disk for every Mossroot terrain asset", () => {
    const allPaths = [
      MOSSROOT_TERRAIN_PATHS.groundTile,
      MOSSROOT_TERRAIN_PATHS.dirtPathTile,
      MOSSROOT_TERRAIN_PATHS.bossArenaFloor,
      MOSSROOT_TERRAIN_PATHS.gatePillar,
      MOSSROOT_TERRAIN_PATHS.wallTileHorizontal,
      MOSSROOT_TERRAIN_PATHS.wallTileVertical,
      ...MOSSROOT_TERRAIN_PATHS.scatterDecals,
    ];
    expect(allPaths.length).toBe(11);
    for (const rel of allPaths) {
      expect(rel.endsWith(".webp")).toBe(true);
      const abs = join(PUBLIC_ROOT, rel);
      expect(existsSync(abs)).toBe(true);
      expect(statSync(abs).size).toBeGreaterThan(1024);
    }
  });

  test("returns a safe empty snapshot in non-DOM test environments", () => {
    const snap = getMossrootTerrainImages();
    expect(snap.groundTile).toBeNull();
    expect(snap.bossArenaFloor).toBeNull();
    expect(snap.scatterDecals).toEqual([]);
  });
});
