import { describe, expect, it } from "bun:test";
import {
  buildEnvironmentCatalog,
  PENDING_ENVIRONMENT_SLOTS,
} from "../environmentCatalog";

describe("environmentCatalog", () => {
  it("lists all shipped pickups, terrain tiles, tower architecture, and portals with unique ids", () => {
    const catalog = buildEnvironmentCatalog();
    const ids = new Set(catalog.map((entry) => entry.id));
    expect(ids.size).toBe(catalog.length);

    expect(ids.has("pickup-weaponGem")).toBe(true);
    expect(ids.has("pickup-weaponGemPlinth")).toBe(true);
    expect(ids.has("pickup-treasureChest")).toBe(true);
    expect(ids.has("pickup-healingFountain")).toBe(true);
    expect(ids.has("pickup-forageCluster")).toBe(true);
    expect(ids.has("pickup-loreStone")).toBe(true);
    expect(ids.has("sanctum-groundTile")).toBe(true);
    expect(ids.has("mossroot-bossArenaFloor")).toBe(true);
    expect(ids.has("tower-ascendingStairs")).toBe(true);
    expect(ids.has("portal-haven")).toBe(true);
    expect(ids.has("pickup-evolutionOrbVerdantElder")).toBe(true);
    expect(ids.has("pickup-evolutionOrbEmberTitan")).toBe(true);
    expect(ids.has("pickup-evolutionOrbFrostOracle")).toBe(true);
    expect(ids.has("pickup-evolutionOrbVerdantWorldtree")).toBe(true);
    expect(ids.has("pickup-evolutionOrbEmberPhoenix")).toBe(true);
    expect(ids.has("pickup-evolutionOrbFrostValkyrie")).toBe(true);
    // NPC Mayor Rowan belongs in the NPC tab rather than Environment.
    expect(ids.has("sanctum-npcMayorRowan")).toBe(false);
  });

  it("includes awaiting-art slots for remaining biome terrain and variants", () => {
    expect(PENDING_ENVIRONMENT_SLOTS.length).toBeGreaterThan(0);
    for (const entry of buildEnvironmentCatalog()) {
      expect(entry.url.startsWith("/the-wanderers/")).toBe(true);
    }
  });
});
