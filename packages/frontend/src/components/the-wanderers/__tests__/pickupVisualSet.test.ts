import { describe, expect, it } from "bun:test";
import {
  ensurePickupVisualSetsRegistered,
  getEvolutionOrbVisualPath,
  getPickupVisualImage,
  THE_WANDERERS_PICKUP_VISUALS,
} from "../data/pickupVisualSet";
import { VisualSetMediaCache } from "../views/canvas/visualSetResolver";

describe("pickupVisualSet", () => {
  it("exposes hand-drawn world pickup, shrine, flora, and prop asset paths", () => {
    expect(THE_WANDERERS_PICKUP_VISUALS.weaponGem).toBe(
      "/the-wanderers/pickups/weapon-gem.png",
    );
    expect(THE_WANDERERS_PICKUP_VISUALS.weaponGemCrystal).toBe(
      "/the-wanderers/pickups/weapon-gem-crystal.png",
    );
    expect(THE_WANDERERS_PICKUP_VISUALS.weaponGemPlinth).toBe(
      "/the-wanderers/pickups/weapon-gem-plinth.png?v=2",
    );
    expect(THE_WANDERERS_PICKUP_VISUALS.weaponPedestal).toBe(
      "/the-wanderers/pickups/weapon-pedestal.png",
    );
    expect(THE_WANDERERS_PICKUP_VISUALS.treasureChest).toBe(
      "/the-wanderers/pickups/treasure-chest.png",
    );
    expect(THE_WANDERERS_PICKUP_VISUALS.supplyPouch).toBe(
      "/the-wanderers/pickups/supply-pouch.png",
    );
    expect(THE_WANDERERS_PICKUP_VISUALS.consumablePotion).toBe(
      "/the-wanderers/pickups/consumable-potion.png",
    );
    expect(THE_WANDERERS_PICKUP_VISUALS.evolutionOrbEmber).toBe(
      "/the-wanderers/pickups/evolution-orb-ember.png",
    );
    expect(THE_WANDERERS_PICKUP_VISUALS.evolutionOrbFrost).toBe(
      "/the-wanderers/pickups/evolution-orb-frost.png",
    );
    expect(THE_WANDERERS_PICKUP_VISUALS.evolutionOrbVerdant).toBe(
      "/the-wanderers/pickups/evolution-orb-verdant.png",
    );
    expect(THE_WANDERERS_PICKUP_VISUALS.relicEmblem).toBe(
      "/the-wanderers/pickups/relic-emblem.png",
    );
    expect(THE_WANDERERS_PICKUP_VISUALS.healingFountain).toBe(
      "/the-wanderers/pickups/healing-fountain.png?v=2",
    );
    expect(THE_WANDERERS_PICKUP_VISUALS.forageCluster).toBe(
      "/the-wanderers/pickups/forage-cluster.png",
    );
    expect(THE_WANDERERS_PICKUP_VISUALS.loreStone).toBe(
      "/the-wanderers/pickups/lore-stone.png",
    );
    expect(THE_WANDERERS_PICKUP_VISUALS.xpOrb).toBe(
      "/the-wanderers/pickups/xp-orb.png",
    );
  });

  it("queues all registered pickup sprites during preload", () => {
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

    const count = ensurePickupVisualSetsRegistered(cache);
    const expectedOrigin =
      typeof window !== "undefined" &&
      window.location?.origin &&
      window.location.origin !== "null"
        ? window.location.origin
        : "";
    expect(count).toBe(Object.keys(THE_WANDERERS_PICKUP_VISUALS).length);
    for (const path of Object.values(THE_WANDERERS_PICKUP_VISUALS)) {
      expect(requested).toContain(`${expectedOrigin}${path}`);
    }
    expect(getPickupVisualImage("weaponGemPlinth", cache)).toBeNull();
  });

  it("resolves exact Tier-2/Tier-3 orbs, parent fallbacks, and base elemental fallbacks", () => {
    expect(getEvolutionOrbVisualPath("verdant", null, null)).toBe(
      THE_WANDERERS_PICKUP_VISUALS.evolutionOrbVerdant,
    );
    expect(getEvolutionOrbVisualPath("verdant", "verdant-elder", null)).toBe(
      THE_WANDERERS_PICKUP_VISUALS.evolutionOrbVerdantElder,
    );
    expect(
      getEvolutionOrbVisualPath("ember", "ember-sovereign", "ember-pyro"),
    ).toBe(THE_WANDERERS_PICKUP_VISUALS.evolutionOrbEmberSovereign);
    expect(
      getEvolutionOrbVisualPath("ember", "ember-unknown-apex", "ember-titan"),
    ).toBe(THE_WANDERERS_PICKUP_VISUALS.evolutionOrbEmberTitan);
    expect(getEvolutionOrbVisualPath("frost", "frost-valkyrie", null)).toBe(
      THE_WANDERERS_PICKUP_VISUALS.evolutionOrbFrostValkyrie,
    );
    expect(
      getEvolutionOrbVisualPath("verdant", "verdant-worldtree", null),
    ).toBe(THE_WANDERERS_PICKUP_VISUALS.evolutionOrbVerdantWorldtree);
  });
});
