import { describe, expect, test } from "bun:test";
import type { CharacterAnimationAsset } from "@resync-game-framework/api";
import {
  buildCharacterAnimationTree,
  computeCharacterGraphLayout,
  getAnimationLevelBadge,
  getEvolutionGemUrl,
  getLineageNodeIds,
  getShortAnimationName,
} from "../characterAnimationTree";

function makeAsset(id: string, title: string): CharacterAnimationAsset {
  return {
    clips: [],
    createdAt: "2026-12-22T00:00:00.000Z",
    frameHeight: 272,
    frameWidth: 240,
    id,
    pivot: { x: 0.5, y: 0.9 },
    portraitUrl: `/static/character-animations/${id}/portrait.png`,
    poses: [],
    prompt: "",
    provider: "gemini",
    sourceUrl: `/static/character-animations/${id}/source.png`,
    title,
  };
}

describe("characterAnimationTree", () => {
  test("groups Base -> Fire/Frost/Earth Lv.10 -> Lv.20 -> Lv.30 and preserves standalone uploads", () => {
    const assets: CharacterAnimationAsset[] = [
      makeAsset("wanderers-egg-hero-procreate", "Base · Egg Hero (Lv.1)"),
      makeAsset("wanderers-ember-hero", "Fire Lv.10 · Ember Giant"),
      makeAsset("wanderers-ember-titan", "Fire Lv.20 · Cinder Titan"),
      makeAsset(
        "wanderers-ember-inferno",
        "Fire Lv.30 · Inferno Behemoth (from Cinder Titan)",
      ),
      makeAsset("wanderers-ember-pyro", "Fire Lv.20 · Pyre Caller"),
      makeAsset(
        "wanderers-ember-sovereign",
        "Fire Lv.30 · Solar Sovereign (from Pyre Caller)",
      ),
      makeAsset("custom-slime", "Moss Slime"),
    ];

    const tree = buildCharacterAnimationTree(assets);
    expect(tree.root?.id).toBe("wanderers-egg-hero-procreate");
    expect(tree.branches).toHaveLength(1);
    const fire = tree.branches[0];
    expect(fire?.element).toBe("fire");
    expect(fire?.tier1?.id).toBe("wanderers-ember-hero");
    expect(fire?.rows).toHaveLength(2);
    expect(fire?.rows[0]?.displayName).toBe("Cinder Titan");
    expect(fire?.rows[0]?.children.map((c) => c.id)).toEqual([
      "wanderers-ember-inferno",
    ]);
    expect(fire?.rows[1]?.displayName).toBe("Pyre Caller");
    expect(fire?.rows[1]?.children.map((c) => c.id)).toEqual([
      "wanderers-ember-sovereign",
    ]);
    expect(tree.standalone.map((s) => s.id)).toEqual(["custom-slime"]);

    expect(
      getShortAnimationName("Fire Lv.30 · Solar Sovereign (from Pyre Caller)"),
    ).toBe("Solar Sovereign");
    expect(getAnimationLevelBadge("Fire Lv.20 · Pyre Caller")).toBe("Lv.20");

    // Graph layout builds exact 4-column node positions, cubic Bézier edges, and lineage tracing
    const layout = computeCharacterGraphLayout(tree.root, tree.branches);
    expect(layout.nodes).toHaveLength(6);
    expect(layout.edges).toHaveLength(5);
    expect(layout.columnHeaders).toHaveLength(4);
    const lineage = getLineageNodeIds("wanderers-ember-inferno", layout.nodes);
    expect([...lineage].sort()).toEqual([
      "wanderers-egg-hero-procreate",
      "wanderers-ember-hero",
      "wanderers-ember-inferno",
      "wanderers-ember-titan",
    ]);
  });

  test("resolves exact evolution gem orb URLs for evolved forms only", () => {
    expect(getEvolutionGemUrl("wanderers-egg-hero-procreate")).toBeNull();
    expect(getEvolutionGemUrl("custom-slime")).toBeNull();
    expect(getEvolutionGemUrl("wanderers-ember-hero")).toBe(
      "/the-wanderers/pickups/evolution-orb-ember.png",
    );
    expect(getEvolutionGemUrl("wanderers-frost-hero")).toBe(
      "/the-wanderers/pickups/evolution-orb-frost.png",
    );
    expect(getEvolutionGemUrl("wanderers-earth-hero")).toBe(
      "/the-wanderers/pickups/evolution-orb-verdant.png",
    );
    expect(getEvolutionGemUrl("wanderers-frost-monarch")).toBe(
      "/the-wanderers/pickups/evolution-orb-frost-monarch.png",
    );
    expect(getEvolutionGemUrl("wanderers-verdant-worldtree")).toBe(
      "/the-wanderers/pickups/evolution-orb-verdant-worldtree.png",
    );
  });
});
