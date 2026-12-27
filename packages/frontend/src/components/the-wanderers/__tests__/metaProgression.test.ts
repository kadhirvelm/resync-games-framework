import { describe, expect, it } from "bun:test";
import fs from "node:fs";
import path from "node:path";
import {
  THE_WANDERERS_MATERIAL_ICONS,
  THE_WANDERERS_TOWN_STRUCTURE_VISUALS,
} from "../data/materialVisualSet";
import {
  ACTION_OPEN_BLACKSMITH,
  ACTION_OPEN_GEMOLOGIST,
  ACTION_OPEN_MERCHANT,
  ACTION_OPEN_SANCTUM_LOADOUT,
  createHomeTownGameplayState,
  createHomeTownNpcs,
  createWildsGameplayState,
  createWildsReturnNpcs,
} from "../logic/homeTown";
import { addItemToBackpack, createEmptyBackpack } from "../logic/inventory";
import {
  addStartingGemInFlags,
  BLACKSMITH_WEAPON_RECIPES,
  buyFromMerchant,
  canAffordMetaRecipe,
  countMaterialAcrossContainers,
  craftMetaRecipe,
  GEMOLOGIST_GEM_RECIPES,
  getAvailableSanctumGems,
  getAvailableSanctumRelics,
  getAvailableSanctumWeapons,
  getMetaProgressionState,
  MERCHANT_BUY_OFFERS,
  removeStartingGemInFlags,
  sellAllTreasuresToMerchant,
  sellContainerSlotToMerchant,
  setStartingRelicInFlags,
  setStartingWeaponInFlags,
  unlockRelicsInFlags,
} from "../logic/metaProgression";
import { WILDS_LOOT_BY_ID, WILDS_LOOT_CATALOG } from "../logic/wildsLoot";

describe("The Wanderers meta-progression loop", () => {
  it("places Blacksmith, Gemologist, Merchant tents and discrete Weapon, Gem, and Relic stations at the Tower entrance in Haven Town", () => {
    const townNpcs = createHomeTownNpcs();
    expect(townNpcs.some((n) => n.id === "npc-blacksmith")).toBe(true);
    expect(townNpcs.some((n) => n.id === "npc-gemologist")).toBe(true);
    expect(townNpcs.some((n) => n.id === "npc-merchant")).toBe(true);

    const blacksmith = townNpcs.find((n) => n.id === "npc-blacksmith");
    const gemologist = townNpcs.find((n) => n.id === "npc-gemologist");
    const merchant = townNpcs.find((n) => n.id === "npc-merchant");
    const gate = townNpcs.find((n) => n.id === "npc-wilds-gate");
    const chest = townNpcs.find((n) => n.id === "npc-home-chest");
    const armory = townNpcs.find((n) => n.id === "npc-sanctum-armory");
    const gems = townNpcs.find((n) => n.id === "npc-sanctum-gems");
    const pedestal = townNpcs.find((n) => n.id === "npc-sanctum-relics");
    expect(
      blacksmith?.definition.interactions[0]?.kind === "custom" &&
        blacksmith.definition.interactions[0].actionTag,
    ).toBe(ACTION_OPEN_BLACKSMITH);
    expect(
      gemologist?.definition.interactions[0]?.kind === "custom" &&
        gemologist.definition.interactions[0].actionTag,
    ).toBe(ACTION_OPEN_GEMOLOGIST);
    expect(
      merchant?.definition.interactions[0]?.kind === "custom" &&
        merchant.definition.interactions[0].actionTag,
    ).toBe(ACTION_OPEN_MERCHANT);
    expect(
      armory?.definition.interactions[0]?.kind === "custom" &&
        armory.definition.interactions[0].actionTag,
    ).toBe(ACTION_OPEN_SANCTUM_LOADOUT);
    expect(
      armory?.definition.interactions[0]?.kind === "custom" &&
        armory.definition.interactions[0].data?.tab,
    ).toBe("weapon");
    expect(
      gems?.definition.interactions[0]?.kind === "custom" &&
        gems.definition.interactions[0].actionTag,
    ).toBe(ACTION_OPEN_SANCTUM_LOADOUT);
    expect(
      gems?.definition.interactions[0]?.kind === "custom" &&
        gems.definition.interactions[0].data?.tab,
    ).toBe("gem");
    expect(
      pedestal?.definition.interactions[0]?.kind === "custom" &&
        pedestal.definition.interactions[0].actionTag,
    ).toBe(ACTION_OPEN_SANCTUM_LOADOUT);
    expect(
      pedestal?.definition.interactions[0]?.kind === "custom" &&
        pedestal.definition.interactions[0].data?.tab,
    ).toBe("relic");
    // Lined up on the right side of the Tower Gate (x > 0), directly above the Market Row NPCs
    expect(pedestal?.position.x).toBe(merchant?.position.x);
    expect(armory?.position.x).toBe(blacksmith?.position.x);
    expect(gems?.position.x).toBe(gemologist?.position.x);
    expect(pedestal?.position.x).toBeGreaterThan(0);
    expect(armory?.position.x).toBeGreaterThan(0);
    expect(gems?.position.x).toBeGreaterThan(0);
    expect(pedestal?.position.y).toBeGreaterThan(
      (merchant?.position.y ?? 0) + 2,
    );
    expect(armory?.position.y).toBe(pedestal?.position.y);
    expect(gems?.position.y).toBe(pedestal?.position.y);
    // Storage Chest sits lined up just to the left of the Market Row NPCs
    expect(chest?.position.x).toBeLessThan(merchant?.position.x ?? 0);
    expect(chest?.position.x).toBeGreaterThan(gate?.position.x ?? 0);
    expect(chest?.position.y).toBe(merchant?.position.y);

    const wildsNpcs = createWildsReturnNpcs();
    expect(wildsNpcs.some((n) => n.id === "npc-sanctum-armory")).toBe(false);
    expect(wildsNpcs.some((n) => n.id === "npc-sanctum-gems")).toBe(false);
    expect(wildsNpcs.some((n) => n.id === "npc-sanctum-relics")).toBe(false);
  });

  it("crafts weapons & gems using combined Pack + Town Vault materials and unlocks them in Sanctum", () => {
    const weaponRecipe = BLACKSMITH_WEAPON_RECIPES.find(
      (r) => r.targetId === "melee:spear",
    );
    const gemRecipe = GEMOLOGIST_GEM_RECIPES.find(
      (r) => r.targetId === "gem:status:burn",
    );
    expect(weaponRecipe).toBeDefined();
    expect(gemRecipe).toBeDefined();

    // Put half materials in Pack and half in Town Vault
    let pack = createEmptyBackpack(12);
    let stash = createEmptyBackpack(24);
    for (const mat of weaponRecipe!.materials) {
      const def = WILDS_LOOT_BY_ID[mat.itemId]!;
      const firstHalf = Math.ceil(mat.quantity / 2);
      const secondHalf = mat.quantity - firstHalf;
      pack = addItemToBackpack(pack, def, firstHalf).backpack;
      if (secondHalf > 0) {
        stash = addItemToBackpack(stash, def, secondHalf).backpack;
      }
    }
    for (const mat of gemRecipe!.materials) {
      stash = addItemToBackpack(
        stash,
        WILDS_LOOT_BY_ID[mat.itemId]!,
        mat.quantity,
      ).backpack;
    }

    const town = createHomeTownGameplayState(
      {},
      { coins: 500 },
      0,
      undefined,
      pack,
    );
    expect(
      canAffordMetaRecipe(town, pack, stash, weaponRecipe!).affordable,
    ).toBe(true);

    const forged = craftMetaRecipe(town, pack, stash, weaponRecipe!);
    expect(forged.ok).toBe(true);
    expect(
      getMetaProgressionState(forged.gameplay.worldFlags).craftedWeaponIds,
    ).toContain("melee:spear");
    // Double-craft blocked
    const forgedAgain = craftMetaRecipe(
      forged.gameplay,
      forged.backpack,
      forged.stash,
      weaponRecipe!,
    );
    expect(forgedAgain.ok).toBe(false);

    const craftedGem = craftMetaRecipe(
      forged.gameplay,
      forged.backpack,
      forged.stash,
      gemRecipe!,
    );
    expect(craftedGem.ok).toBe(true);
    expect(
      getMetaProgressionState(craftedGem.gameplay.worldFlags).craftedGemIds,
    ).toContain("gem:status:burn");

    // Equip starting weapon, socket crafted gem, unlock + equip starting relic
    let flags = unlockRelicsInFlags(craftedGem.gameplay.worldFlags, [
      "sunstone-core",
    ]);
    const wRes = setStartingWeaponInFlags(flags, "melee:spear");
    expect(wRes.ok).toBe(true);
    flags = wRes.flags;

    const gRes = addStartingGemInFlags(flags, "gem:status:burn");
    expect(gRes.ok).toBe(true);
    flags = gRes.flags;

    const rRes = setStartingRelicInFlags(flags, "sunstone-core");
    expect(rRes.ok).toBe(true);
    flags = rRes.flags;

    // Entering the Wilds applies the Sanctum loadout automatically
    const wilds = createWildsGameplayState(
      1,
      null,
      flags,
      craftedGem.gameplay.wallet,
      undefined,
      craftedGem.backpack,
      42,
    );
    expect(wilds.weaponArsenal?.weapons[0]?.baseId).toBe("melee:spear");
    expect(wilds.weaponArsenal?.weapons[0]?.sockets[0]?.gemId).toBe(
      "gem:status:burn",
    );
    expect(
      wilds.collectedItems.some((item) => item.id === "sunstone-core"),
    ).toBe(true);

    // Removing gem works cleanly
    const afterRemove = removeStartingGemInFlags(flags, 0);
    expect(getMetaProgressionState(afterRemove).startingGemIds).toHaveLength(0);
  });

  it("sells treasures from Pack & Vault at Milo's Merchant tent and buys materials with overflow into Vault", () => {
    let pack = createEmptyBackpack(12);
    let stash = createEmptyBackpack(24);
    pack = addItemToBackpack(
      pack,
      WILDS_LOOT_BY_ID["sunstone-idol"]!,
      1,
    ).backpack;
    stash = addItemToBackpack(
      stash,
      WILDS_LOOT_BY_ID["ember-amber"]!,
      2,
    ).backpack;

    const town = createHomeTownGameplayState(
      {},
      { coins: 10 },
      0,
      undefined,
      pack,
    );
    const sold = sellAllTreasuresToMerchant(town, pack, stash, true);
    expect(sold.ok).toBe(true);
    expect(sold.soldQuantity).toBe(3);
    expect(sold.earnedCoins).toBe(
      (WILDS_LOOT_BY_ID["sunstone-idol"]?.baseValue ?? 0) +
        (WILDS_LOOT_BY_ID["ember-amber"]?.baseValue ?? 0) * 2,
    );
    expect(sold.gameplay.wallet?.coins).toBe(10 + sold.earnedCoins);

    // Single slot sell validation
    const badSell = sellContainerSlotToMerchant(
      sold.gameplay,
      sold.backpack,
      sold.stash,
      "pack",
      0,
    );
    expect(badSell.ok).toBe(false);

    // Buy Cinder Iron Ore from Merchant with full Pack -> spills into Town Vault
    const oreOffer = MERCHANT_BUY_OFFERS.find(
      (o) => o.definition.id === "cinder-ore",
    )!;
    expect(oreOffer).toBeDefined();
    let fullPack = createEmptyBackpack(12);
    for (let i = 0; i < 12; i += 1) {
      fullPack = addItemToBackpack(
        fullPack,
        WILDS_LOOT_BY_ID["sunstone-idol"]!,
        10,
      ).backpack;
    }
    const bought = buyFromMerchant(
      sold.gameplay,
      fullPack,
      sold.stash,
      oreOffer,
      2,
    );
    expect(bought.ok).toBe(true);
    expect(bought.boughtQuantity).toBe(2);
    expect(bought.storedInVault).toBe(2);
    expect(
      countMaterialAcrossContainers(
        bought.backpack,
        bought.stash,
        "cinder-ore",
      ),
    ).toBe(2);
  });

  it("maps every Wilds loot material, treasure, and consumable to an existing hand-drawn PNG icon", () => {
    const publicRoot = path.resolve(import.meta.dir, "../../../../public");
    for (const item of WILDS_LOOT_CATALOG) {
      const iconPath = THE_WANDERERS_MATERIAL_ICONS[item.id];
      expect(iconPath).toBeDefined();
      const diskPath = path.join(publicRoot, iconPath!.replace(/^\//, ""));
      expect(fs.existsSync(diskPath)).toBe(true);
    }
    for (const tent of [
      "blacksmith-tent.png",
      "gem-pedestal.png",
      "gemologist-tent.png",
      "merchant-tent.png",
      "relic-pedestal.png",
      "sanctum-armory.png",
    ]) {
      expect(
        fs.existsSync(path.join(publicRoot, "the-wanderers/town", tent)),
      ).toBe(true);
    }

    const townNpcs = createHomeTownNpcs();
    const armory = townNpcs.find((n) => n.id === "npc-sanctum-armory");
    const gems = townNpcs.find((n) => n.id === "npc-sanctum-gems");
    const pedestal = townNpcs.find((n) => n.id === "npc-sanctum-relics");
    expect(armory?.definition.visual?.iconUrl).toBe(
      THE_WANDERERS_TOWN_STRUCTURE_VISUALS.sanctumArmory,
    );
    expect(gems?.definition.visual?.iconUrl).toBe(
      THE_WANDERERS_TOWN_STRUCTURE_VISUALS.gemPedestal,
    );
    expect(pedestal?.definition.visual?.iconUrl).toBe(
      THE_WANDERERS_TOWN_STRUCTURE_VISUALS.relicPedestal,
    );
  });

  it("only returns unlocked/available weapons, gems, and relics for Sanctum loadout display", () => {
    // Fresh save: only starter Punch weapon, zero gems, zero relics
    expect(getAvailableSanctumWeapons({}).map((w) => w.id)).toEqual([
      "melee:punch",
    ]);
    expect(getAvailableSanctumGems({})).toEqual([]);
    expect(getAvailableSanctumRelics({})).toEqual([]);

    // After unlocking one weapon, one gem, and one relic
    const flags = unlockRelicsInFlags(
      {
        meta_crafted_gems: JSON.stringify(["gem:status:burn"]),
        meta_crafted_weapons: JSON.stringify(["melee:spear"]),
      },
      ["sunstone-core"],
    );
    expect(
      getAvailableSanctumWeapons(flags)
        .map((w) => w.id)
        .sort(),
    ).toEqual(["melee:punch", "melee:spear"]);
    expect(getAvailableSanctumGems(flags).map((g) => g.id)).toEqual([
      "gem:status:burn",
    ]);
    expect(getAvailableSanctumRelics(flags).map((r) => r.id)).toEqual([
      "sunstone-core",
    ]);
  });
});
