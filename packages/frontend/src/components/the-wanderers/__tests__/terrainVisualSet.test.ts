import { describe, expect, test } from "bun:test";
import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  getMossrootTerrainImages,
  getTowerTerrainImages,
  MOSSROOT_TERRAIN_PATHS,
  TOWER_TERRAIN_PATHS,
} from "../data/terrainVisualSet";
import {
  formatTowerRegionLabel,
  getTowerFloorForX,
  WILDS_DIVIDER_GATES,
} from "../logic/worldMap";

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

  test("ships Tower Ascension stairs, elemental pillars, and spire portal on disk", () => {
    const towerPaths = [
      TOWER_TERRAIN_PATHS.ascendingStairs,
      TOWER_TERRAIN_PATHS.frostGatePillar,
      TOWER_TERRAIN_PATHS.fireGatePillar,
      TOWER_TERRAIN_PATHS.astralGatePillar,
      TOWER_TERRAIN_PATHS.towerPortal,
      TOWER_TERRAIN_PATHS.wallStoneTile,
    ];
    for (const rel of towerPaths) {
      const abs = join(PUBLIC_ROOT, rel);
      expect(existsSync(abs)).toBe(true);
      expect(statSync(abs).size).toBeGreaterThan(1024);
    }
    const towerSnap = getTowerTerrainImages();
    expect(towerSnap.ascendingStairs).toBeNull();
    expect(towerSnap.towerPortal).toBeNull();
  });

  test("maps world coordinates to Tower floors and marks all 4 boss gates as ascending staircases", () => {
    expect(getTowerFloorForX(-235).shortLabel).toBe("BASE");
    expect(getTowerFloorForX(-120).shortLabel).toBe("FLOOR 1");
    expect(getTowerFloorForX(0).shortLabel).toBe("FLOOR 2");
    expect(getTowerFloorForX(140).shortLabel).toBe("FLOOR 3");
    expect(getTowerFloorForX(245).shortLabel).toBe("FLOOR 4");
    expect(getTowerFloorForX(275).shortLabel).toBe("SUMMIT");

    expect(formatTowerRegionLabel("Mossroot Hollow")).toBe(
      "Floor 1 · Mossroot Hollow",
    );
    expect(formatTowerRegionLabel("Frostspire Reach")).toBe(
      "Floor 2 · Frostspire Reach",
    );
    expect(formatTowerRegionLabel("Ember Caldera")).toBe(
      "Floor 3 · Ember Caldera",
    );
    expect(formatTowerRegionLabel("Astral Threshold")).toBe(
      "Floor 4 · Astral Threshold",
    );

    const staircases = WILDS_DIVIDER_GATES.filter((g) => g.isStaircase);
    expect(staircases).toHaveLength(4);
    for (const gate of staircases) {
      expect(Boolean(gate.requiredEncounterId)).toBe(true);
      expect(Boolean(gate.destinationFloorLabel)).toBe(true);
    }
  });
});
