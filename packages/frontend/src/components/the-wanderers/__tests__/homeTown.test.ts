import { describe, expect, test } from "bun:test";
import { REGION_ITEMS } from "../data/regionContent";
import { createFogOfWar, revealFogAt } from "../logic/fogOfWar";
import {
  getEquippedAbilityInSlot,
  selectEvolutionChoice,
} from "../logic/gameplayLoop";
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
import {
  interactWithNearestNpc,
  resolveNpcCollision,
  selectNpcDialogueChoice,
} from "../logic/npc";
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

  test("Haven Town and Tower signs open the storybook modal via G interaction", () => {
    const townState = createHomeTownGameplayState();
    const signInteract = interactWithNearestNpc(townState, { x: -2.4, y: 1.8 });
    expect(signInteract.opened).toBe(true);
    expect(signInteract.npc?.id).toBe("npc-haven-signpost");
    expect(signInteract.npc?.definition.category).toBe("signpost");
    expect(signInteract.npc?.definition.visual?.shape).toBe("sign");
    expect(signInteract.interaction?.kind).toBe("dialogue");

    const wildsState = createWildsGameplayState();
    const towerSign = interactWithNearestNpc(wildsState, {
      x: -233,
      y: -3.5,
    });
    expect(towerSign.opened).toBe(true);
    expect(towerSign.npc?.id).toBe("sign-lore-sanctuary-compass");
    expect(towerSign.npc?.definition.category).toBe("signpost");
    expect(towerSign.npc?.definition.visual?.shape).toBe("sign");
    expect(towerSign.interaction?.kind).toBe("dialogue");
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

    // Colossal Tower Spire base blocks walking through its masonry & buttresses
    const insideTower = resolveNpcCollision(
      { x: 0, y: 6.2 },
      townState.npcs,
      0.42,
    );
    expect(insideTower.y).toBeLessThan(5.0);
    const insideButtress = resolveNpcCollision(
      { x: -2.0, y: 5.8 },
      townState.npcs,
      0.42,
    );
    expect(insideButtress.y < 5.0 || insideButtress.x < -2.6).toBe(true);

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
      x: -237.5,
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

  test("preserves Pack items and Coins while resetting equipped weapons, socketed gems, and hotbar slots when returning home", () => {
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
    );
    expect(
      getWeaponArsenal(town).weapons.some((w) => w.baseId === "melee:spear"),
    ).toBe(false);
    expect(getWeaponArsenal(town).gemPouch).toEqual([]);
    expect(getEquippedAbilityInSlot(town, 2)).toBeUndefined();
    expect(town.wallet?.coins).toBe(80);
    expect(town.backpack).toEqual(wilds.backpack);

    const nextWilds = createWildsGameplayState(
      2,
      null,
      town.worldFlags,
      town.wallet,
      DEFAULT_WANDERER_CONFIG,
      town.backpack,
      42,
    );
    expect(
      getWeaponArsenal(nextWilds).weapons.some(
        (w) => w.baseId === "melee:spear",
      ),
    ).toBe(false);
    expect(getEquippedAbilityInSlot(nextWilds, 2)).toBeUndefined();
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
    let state: ReturnType<typeof createWildsGameplayState> = {
      ...createWildsGameplayState(),
      affinityPath: "ember",
      evolutionTier: 2,
    };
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

  test("restores weapons equipped in unlocked slots cleanly on refresh before and after evolution", () => {
    const wildsWorld = generateSketchWorld();
    const baseWanderer = createInitialWandererState(
      wildsWorld.bounds,
      DEFAULT_WANDERER_CONFIG,
    );
    const fog = createFogOfWar(wildsWorld.bounds, { x: 0, y: 0 });

    // Pre-evolution: Claws equipped in LMB (slot 0, the only unlocked hotbar slot before Lv. 10)
    const preEvo = grantWeaponToArsenal(
      createWildsGameplayState(),
      "melee:claws",
      { equipSlot: 0 },
    ).gameplay;
    const preSnapshot = serializeActiveRunSnapshot(preEvo, baseWanderer, fog);
    const preRestored = hydrateActiveRunSnapshot(
      preSnapshot,
      createWildsGameplayState(),
      createInitialWandererState(wildsWorld.bounds, DEFAULT_WANDERER_CONFIG),
      wildsWorld.bounds,
    );
    expect(getEquippedAbilityInSlot(preRestored.gameplay, 0)?.name).toContain(
      "Claws",
    );

    // Post-evolution (Tier 2, Lv. 20): Claws stay on RMB (slot 1) and class ability lands on open Q (slot 2)
    const postEvo = grantWeaponToArsenal(
      {
        ...createWildsGameplayState(),
        affinityPath: "ember" as const,
        evolutionTier: 2 as const,
      },
      "melee:claws",
      { equipSlot: 1 },
    ).gameplay;
    const postSnapshot = serializeActiveRunSnapshot(postEvo, baseWanderer, fog);
    const postRestored = hydrateActiveRunSnapshot(
      postSnapshot,
      createWildsGameplayState(),
      createInitialWandererState(wildsWorld.bounds, DEFAULT_WANDERER_CONFIG),
      wildsWorld.bounds,
    );
    expect(getEquippedAbilityInSlot(postRestored.gameplay, 1)?.name).toContain(
      "Claws",
    );
    const classSlotAbility = [0, 1, 2, 3]
      .map((s) =>
        getEquippedAbilityInSlot(postRestored.gameplay, s as 0 | 1 | 2 | 3),
      )
      .find((a) => a?.id.startsWith("evo-class-"));
    expect(classSlotAbility).toBeDefined();
  });

  test("preserves all previously equipped evolution abilities and movement across page refresh", () => {
    const wildsWorld = generateHomeTownWorld();
    const fog = createFogOfWar(wildsWorld.bounds);
    const baseWanderer = createInitialWandererState(
      wildsWorld.bounds,
      DEFAULT_WANDERER_CONFIG,
    );

    let g = createWildsGameplayState();
    // Lv. 10 -> Verdant Tier 1 (Bramble Surge on RMB / slot 1)
    g = { ...g, level: 10, pendingEvolutionChoice: true };
    g = selectEvolutionChoice(g, "verdant", { x: 0, y: 0 }).gameplay;
    const t1Id = getEquippedAbilityInSlot(g, 1)?.id;
    expect(t1Id).toBe("evo-class-verdant-1");

    // Lv. 20 -> Verdant Tier 2 (Bramble Heart on Q / slot 2)
    g = { ...g, level: 20, pendingEvolutionChoice: true };
    g = selectEvolutionChoice(
      g,
      "verdant",
      { x: 0, y: 0 },
      "verdant-elder",
    ).gameplay;
    const t2Id = getEquippedAbilityInSlot(g, 2)?.id;
    expect(t2Id).toBe("evo-class-verdant-elder");

    // Lv. 30 -> Verdant Tier 3 (Worldtree on E / slot 3)
    g = { ...g, level: 30, pendingEvolutionChoice: true };
    g = selectEvolutionChoice(
      g,
      "verdant",
      { x: 0, y: 0 },
      "verdant-worldtree",
    ).gameplay;
    const t3Id = getEquippedAbilityInSlot(g, 3)?.id;
    expect(t3Id).toBe("evo-class-verdant-worldtree");

    const snapshot = serializeActiveRunSnapshot(g, baseWanderer, fog);
    const restored = hydrateActiveRunSnapshot(
      snapshot,
      createWildsGameplayState(),
      createInitialWandererState(wildsWorld.bounds, DEFAULT_WANDERER_CONFIG),
      wildsWorld.bounds,
    );

    expect(getEquippedAbilityInSlot(restored.gameplay, 1)?.id).toBe(t1Id);
    expect(getEquippedAbilityInSlot(restored.gameplay, 2)?.id).toBe(t2Id);
    expect(getEquippedAbilityInSlot(restored.gameplay, 3)?.id).toBe(t3Id);
    expect(restored.gameplay.equippedMovementAbility?.id).toBe(
      "evo-move-verdant-worldtree",
    );
  });
});
