import { describe, expect, test } from "bun:test";
import { REGION_ITEMS } from "../data/regionContent";
import { createFogOfWar, revealFogAt } from "../logic/fogOfWar";
import { getEquippedAbilityInSlot } from "../logic/gameplayLoop";
import {
  ACTION_ENTER_WILDS,
  ACTION_OPEN_STASH,
  ACTION_RETURN_HOME,
  createHomeTownGameplayState,
  createWildsGameplayState,
  decodeFogMaskHex,
  encodeFogMaskHex,
  generateHomeTownWorld,
  HOME_TOWN_SPAWN,
  hydrateActiveRunSnapshot,
  META_FLAG_MET_MAYOR,
  serializeActiveRunSnapshot,
} from "../logic/homeTown";
import { interactWithNearestNpc, selectNpcDialogueChoice } from "../logic/npc";
import {
  createInitialWandererState,
  DEFAULT_WANDERER_CONFIG,
} from "../logic/wandererSimulation";
import {
  getWeaponArsenal,
  grantGemToPouch,
  grantWeaponToArsenal,
  installGemIntoWeapon,
} from "../logic/weaponGems";
import { generateSketchWorld, isPointInPond } from "../logic/worldMap";

describe("Home Town & Moonlighter Loop", () => {
  test("generates Haven Town with safe spawn point and landmarks", () => {
    const town = generateHomeTownWorld();
    expect(town.bounds.minX).toBeLessThan(HOME_TOWN_SPAWN.x);
    expect(town.bounds.maxX).toBeGreaterThan(HOME_TOWN_SPAWN.x);
    expect(town.bounds.minY).toBeLessThan(HOME_TOWN_SPAWN.y);
    expect(town.bounds.maxY).toBeGreaterThan(HOME_TOWN_SPAWN.y);
    expect(isPointInPond(HOME_TOWN_SPAWN, town.pond, town.bridge)).toBe(false);
    expect(town.landmarks.some((l) => l.id === "haven-square")).toBe(true);
    expect(town.landmarks.some((l) => l.id === "wilds-gate")).toBe(true);
  });

  test("Mayor Rowan greets the player with hello and sets met_mayor flag", () => {
    const townState = createHomeTownGameplayState();
    const mayor = townState.npcs?.find((n) => n.id === "npc-mayor-rowan");
    expect(mayor).toBeDefined();

    const opened = interactWithNearestNpc(townState, { x: 2.2, y: 0.6 });
    expect(opened.opened).toBe(true);
    expect(opened.npc?.id).toBe("npc-mayor-rowan");
    expect(opened.interaction?.kind).toBe("dialogue");
    if (opened.interaction?.kind === "dialogue") {
      expect(opened.interaction.nodes[0]?.text.toLowerCase()).toContain(
        "hello",
      );
    }

    const replied = selectNpcDialogueChoice(opened.gameplay, "say-hello");
    expect(replied.closed).toBe(false);
    expect(replied.gameplay.worldFlags?.[META_FLAG_MET_MAYOR]).toBe(true);
  });

  test("Wilds Gate and Haven Town Portal use portal-arch visuals and expose enter-wilds / return-home actions", () => {
    const townState = createHomeTownGameplayState();
    const gateInteract = interactWithNearestNpc(townState, { x: 0, y: 4.5 });
    expect(gateInteract.opened).toBe(true);
    expect(gateInteract.npc?.id).toBe("npc-wilds-gate");
    expect(gateInteract.npc?.definition.visual?.shape).toBe("portal-arch");
    expect(gateInteract.interaction?.kind).toBe("custom");
    if (gateInteract.interaction?.kind === "custom") {
      expect(gateInteract.interaction.actionTag).toBe(ACTION_ENTER_WILDS);
    }

    const chestInteract = interactWithNearestNpc(townState, {
      x: -2.4,
      y: -0.6,
    });
    expect(chestInteract.opened).toBe(true);
    expect(chestInteract.npc?.id).toBe("npc-home-chest");
    expect(chestInteract.interaction?.kind).toBe("custom");
    if (chestInteract.interaction?.kind === "custom") {
      expect(chestInteract.interaction.actionTag).toBe(ACTION_OPEN_STASH);
    }

    const wildsState = createWildsGameplayState();
    const waystoneInteract = interactWithNearestNpc(wildsState, {
      x: -243.0,
      y: 0,
    });
    expect(waystoneInteract.opened).toBe(true);
    expect(waystoneInteract.npc?.id).toBe("npc-home-waystone");
    expect(waystoneInteract.npc?.definition.visual?.shape).toBe("portal-arch");
    expect(waystoneInteract.interaction?.kind).toBe("custom");
    if (waystoneInteract.interaction?.kind === "custom") {
      expect(waystoneInteract.interaction.actionTag).toBe(ACTION_RETURN_HOME);
    }

    // Far-right victory exit portal sits inside the Exit Alcove behind the Astral Threshold Final Boss
    const exitInteract = interactWithNearestNpc(wildsState, {
      x: 277.0,
      y: 0,
    });
    expect(exitInteract.opened).toBe(true);
    expect(exitInteract.npc?.id).toBe("npc-exit-waystone");
    expect(exitInteract.npc?.definition.visual?.shape).toBe("portal-arch");
  });

  test("preserves Pack items, equipped weapons, and socketed weapon gems when returning home and re-entering the Wilds", () => {
    let wilds = createWildsGameplayState();
    const spearGrant = grantWeaponToArsenal(wilds, "melee:spear", {
      equipSlot: 2,
    });
    wilds = spearGrant.gameplay;
    const burnGrant = grantGemToPouch(wilds, "gem:status:burn");
    wilds = burnGrant.gameplay;
    if (spearGrant.weapon && burnGrant.gem) {
      wilds = installGemIntoWeapon(
        wilds,
        spearGrant.weapon.instanceId,
        burnGrant.gem.instanceId,
        0,
      ).gameplay;
    }

    const town = createHomeTownGameplayState(
      { [META_FLAG_MET_MAYOR]: true },
      { coins: 80 },
      1,
      DEFAULT_WANDERER_CONFIG,
      wilds.backpack,
      wilds.weaponArsenal,
    );
    const townSpear = getWeaponArsenal(town).weapons.find(
      (w) => w.baseId === "melee:spear",
    );
    expect(townSpear).toBeDefined();
    expect(townSpear?.sockets[0]?.gemId).toBe("gem:status:burn");
    expect(getEquippedAbilityInSlot(town, 2)?.name).toContain("Burn");

    const nextWilds = createWildsGameplayState(
      2,
      null,
      town.worldFlags,
      town.wallet,
      DEFAULT_WANDERER_CONFIG,
      town.backpack,
      42,
      town.weaponArsenal,
    );
    const nextSpear = getWeaponArsenal(nextWilds).weapons.find(
      (w) => w.baseId === "melee:spear",
    );
    expect(nextSpear?.sockets[0]?.gemId).toBe("gem:status:burn");
    expect(getEquippedAbilityInSlot(nextWilds, 2)?.name).toContain("Burn");
  });

  test("returning home resets all abilities, items, level, and stats to zero while preserving meta flags", () => {
    const townState = createHomeTownGameplayState(
      { [META_FLAG_MET_MAYOR]: true },
      { coins: 120 },
      2,
    );

    expect(townState.level).toBe(1);
    expect(townState.xp).toBe(0);
    expect(townState.unspentStatPoints).toBe(0);
    expect(townState.allocatedStats).toEqual({
      attack: 0,
      defense: 0,
      health: 0,
      mana: 0,
      speed: 0,
    });
    expect(townState.equippedAbilities).toEqual([]);
    expect(townState.equippedMovementAbility).toBeUndefined();
    expect(townState.unlockedAbilities).toEqual([]);
    expect(townState.collectedItems).toEqual([]);
    expect(townState.passives).toEqual([]);
    expect(townState.activeAuras).toEqual([]);
    expect(townState.companions).toEqual([]);
    expect(townState.enemies).toEqual([]);
    expect(townState.worldFlags?.[META_FLAG_MET_MAYOR]).toBe(true);
    expect(townState.wallet?.coins).toBe(120);
  });

  test("serializes and hydrates an active Wilds run including fog-of-war across page refresh", () => {
    const wildsWorld = generateSketchWorld();
    const baseGameplay = createWildsGameplayState();
    const firstItem = Object.values(REGION_ITEMS)[0];
    const defeatedEnemy = baseGameplay.enemies[0];
    const removedPickup = baseGameplay.itemPickups[0];

    const mutatedGameplay = {
      ...baseGameplay,
      affinityPath: "ember" as const,
      allocatedStats: { attack: 2, defense: 1, health: 1, mana: 0, speed: 0 },
      collectedItems: firstItem ? [firstItem] : [],
      discoveredLoreIds: ["lore-origin"],
      enemies: baseGameplay.enemies.slice(1),
      itemPickups: baseGameplay.itemPickups.slice(1),
      level: 3,
      runStats: {
        bossDefeated: false,
        enemiesDefeated: 4,
        itemsFound: 1,
        loreFound: 1,
      },
      unlockedAbilities: ["ink-nova" as const],
      unspentStatPoints: 1,
      xp: 35,
    };

    const wanderer = {
      ...createInitialWandererState(wildsWorld.bounds, DEFAULT_WANDERER_CONFIG),
      health: 77,
      mana: 42,
      position: { x: 8.25, y: -4.5 },
    };

    const fog = createFogOfWar(wildsWorld.bounds, { x: 0, y: 0 });
    revealFogAt(fog, wanderer.position);
    const hex = encodeFogMaskHex(fog.cells);
    const decodedFog = decodeFogMaskHex(
      hex,
      wildsWorld.bounds,
      wanderer.position,
    );
    expect(decodedFog.exploredCount).toBe(fog.exploredCount);

    const snapshot = serializeActiveRunSnapshot(mutatedGameplay, wanderer, fog);
    const freshGameplay = createWildsGameplayState();
    const freshWanderer = createInitialWandererState(
      wildsWorld.bounds,
      DEFAULT_WANDERER_CONFIG,
    );

    const restored = hydrateActiveRunSnapshot(
      snapshot,
      freshGameplay,
      freshWanderer,
      wildsWorld.bounds,
    );

    expect(restored.gameplay.level).toBe(3);
    expect(restored.gameplay.xp).toBe(35);
    expect(restored.gameplay.unspentStatPoints).toBe(1);
    expect(restored.gameplay.affinityPath).toBe("ember");
    expect(restored.gameplay.allocatedStats.attack).toBe(2);
    expect(restored.gameplay.unlockedAbilities).toEqual(["ink-nova"]);
    expect(restored.gameplay.discoveredLoreIds).toEqual(["lore-origin"]);
    expect(restored.wanderer.position).toEqual({ x: 8.25, y: -4.5 });
    expect(restored.wanderer.health).toBe(77);
    expect(restored.wanderer.mana).toBe(42);
    if (defeatedEnemy) {
      expect(
        restored.gameplay.enemies.some((e) => e.id === defeatedEnemy.id),
      ).toBe(false);
    }
    if (removedPickup) {
      expect(
        restored.gameplay.itemPickups.some((p) => p.id === removedPickup.id),
      ).toBe(false);
    }
    expect(restored.fog.exploredCount).toBe(fog.exploredCount);
  });

  test("persists admin-granted weapons, gems, and evolution tier across snapshot refresh", () => {
    const wildsWorld = generateSketchWorld();
    let state = createWildsGameplayState();
    const bowRes = grantWeaponToArsenal(state, "ranged:bow", { equipSlot: 2 });
    state = bowRes.gameplay;
    const gemRes = grantGemToPouch(state, "gem:status:burn");
    state = gemRes.gameplay;
    if (bowRes.weapon && gemRes.gem) {
      state = installGemIntoWeapon(
        state,
        bowRes.weapon.instanceId,
        gemRes.gem.instanceId,
      ).gameplay;
    }
    state = { ...state, affinityPath: "ember", evolutionTier: 2 };

    const wanderer = createInitialWandererState(
      wildsWorld.bounds,
      DEFAULT_WANDERER_CONFIG,
    );
    const fog = createFogOfWar(wildsWorld.bounds, { x: 0, y: 0 });
    const snapshot = serializeActiveRunSnapshot(state, wanderer, fog);

    const restored = hydrateActiveRunSnapshot(
      snapshot,
      createWildsGameplayState(),
      createInitialWandererState(wildsWorld.bounds, DEFAULT_WANDERER_CONFIG),
      wildsWorld.bounds,
    );

    const restoredBow = getWeaponArsenal(restored.gameplay).weapons.find(
      (w) => w.baseId === "ranged:bow",
    );
    expect(restoredBow).toBeDefined();
    expect(restoredBow?.equippedSlot).toBe(2);
    expect(restoredBow?.sockets[0]?.gemId).toBe("gem:status:burn");
    expect(getEquippedAbilityInSlot(restored.gameplay, 2)?.name).toBe(
      "Bow · Burn",
    );
    expect(restored.gameplay.evolutionTier).toBe(2);
    expect(getEquippedAbilityInSlot(restored.gameplay, 1)).toBeDefined();
    expect(restored.gameplay.equippedMovementAbility).toBeDefined();
    expect(restored.gameplay.equippedMovementAbility?.id).toContain(
      "evo-move-ember",
    );
  });
});
