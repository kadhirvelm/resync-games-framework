import { describe, expect, test } from "bun:test";
import { isPerPlayerBossDrop } from "../logic/coopWildsRuntime";
import {
  createInitialGameplayState,
  type GameplayState,
  getEquippedAbilityInSlot,
  stepGameplayLoop,
  withDefaultLoadout,
} from "../logic/gameplayLoop";
import {
  addItemToBackpack,
  createEmptyBackpack,
  getBackpackState,
} from "../logic/inventory";
import { DEFAULT_WANDERER_CONFIG } from "../logic/wandererSimulation";
import {
  checkGemCompatibilityForWeapon,
  checkGemUnslotSafety,
  compileWeaponToAbility,
  compileWeaponToRecipe,
  dropGemFromWeapon,
  dropWeaponFromLoadout,
  equipWeaponToSlot,
  getWeaponArsenal,
  getWeaponElementalReactions,
  getWeaponGemById,
  getWeaponsByFamily,
  grantGemToPouch,
  grantWeaponToArsenal,
  installGemIntoWeapon,
  MAX_WEAPON_GEM_SOCKETS,
  moveGemBetweenWeapons,
  moveOrSwapWeaponHotbarSlot,
  spawnWorldGemPickup,
  spawnWorldWeaponPickup,
  uninstallGemFromWeapon,
  WEAPON_BASE_LIST,
  WEAPON_GEM_LIST,
} from "../logic/weaponGems";
import {
  canPackStoreGem,
  extractAndInstallGemFromWeaponDrop,
  extractGemFromWeaponDrop,
  GEAR_INTERACT_RADIUS,
  gearPlacements,
  gearPlacementsForDropGem,
  getGemIdFromBackpackStack,
  nearbyGear,
  suggestedTarget,
  takeGear,
  takeGemFromPackToGround,
} from "../logic/weaponGems/loot";

describe("Weapon & Gem Foundation", () => {
  test("exposes base weapons across melee, ranged, and beam families", () => {
    expect(getWeaponsByFamily("melee").length).toBeGreaterThanOrEqual(13);
    expect(getWeaponsByFamily("ranged").length).toBeGreaterThanOrEqual(14);
    expect(getWeaponsByFamily("beam").length).toBeGreaterThanOrEqual(5);
    expect(WEAPON_BASE_LIST.length).toBeGreaterThanOrEqual(32);
    expect(WEAPON_GEM_LIST.length).toBeGreaterThanOrEqual(40);
  });

  test("compiles melee, ranged, and beam weapons with gems into valid abilities", () => {
    let state = createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1);

    // Ranged weapon + Cone ×3 + Burn
    const bowRes = grantWeaponToArsenal(state, "ranged:bow");
    state = bowRes.gameplay;
    const bowId = bowRes.weapon?.instanceId ?? "";
    expect(bowId).not.toBe("");
    const fanRes = grantGemToPouch(state, "gem:ranged-preset:coneTriple");
    state = fanRes.gameplay;
    const burnRes = grantGemToPouch(state, "gem:status:burn");
    state = burnRes.gameplay;

    const slot1 = installGemIntoWeapon(
      state,
      bowId,
      fanRes.gem?.instanceId ?? "",
    );
    expect(slot1.ok).toBe(true);
    state = slot1.gameplay;

    const slot2 = installGemIntoWeapon(
      state,
      bowId,
      burnRes.gem?.instanceId ?? "",
    );
    expect(slot2.ok).toBe(true);
    state = slot2.gameplay;

    const updatedBow = getWeaponArsenal(state).weapons.find(
      (w) => w.instanceId === bowId,
    );
    expect(updatedBow).toBeDefined();
    if (!updatedBow) return;
    const recipe = compileWeaponToRecipe(updatedBow);
    expect(recipe.delivery).toBe("projectile");
    expect(
      recipe.nodes.some((n) => n.featureId === "ranged-preset:coneTriple"),
    ).toBe(true);
    expect(recipe.nodes.some((n) => n.featureId === "status:burn")).toBe(true);

    const ability = compileWeaponToAbility(updatedBow);
    expect(ability.powerRecipe?.id).toBe(recipe.id);
    expect(ability.name).toContain("Bow");

    // Beam weapon + Sweeping
    const staffRes = grantWeaponToArsenal(state, "beam:prism-staff");
    state = staffRes.gameplay;
    const staffId = staffRes.weapon?.instanceId ?? "";
    expect(staffId).not.toBe("");
    const sweepRes = grantGemToPouch(state, "gem:beam-preset:sweeping");
    state = sweepRes.gameplay;
    const beamInstall = installGemIntoWeapon(
      state,
      staffId,
      sweepRes.gem?.instanceId ?? "",
    );
    expect(beamInstall.ok).toBe(true);
    const updatedStaff = getWeaponArsenal(beamInstall.gameplay).weapons.find(
      (w) => w.instanceId === staffId,
    );
    expect(updatedStaff).toBeDefined();
    if (!updatedStaff) return;
    expect(compileWeaponToRecipe(updatedStaff).delivery).toBe("beam");
  });

  test("enforces 3-socket capacity and rejects a 4th gem", () => {
    let state = createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1);
    const swordRes = grantWeaponToArsenal(state, "melee:greatsword");
    state = swordRes.gameplay;
    const swordId = swordRes.weapon?.instanceId ?? "";
    expect(swordId).not.toBe("");

    const gemIds = [
      "gem:melee-preset:wideCleave",
      "gem:status:burn",
      "gem:status:chill",
      "gem:status:poison",
    ];
    const grantedIds: string[] = [];
    for (const gId of gemIds) {
      const r = grantGemToPouch(state, gId);
      state = r.gameplay;
      grantedIds.push(r.gem?.instanceId ?? "");
    }

    for (let i = 0; i < MAX_WEAPON_GEM_SOCKETS; i += 1) {
      const gemId = grantedIds[i];
      expect(gemId).toBeDefined();
      const res = installGemIntoWeapon(state, swordId, gemId ?? "");
      expect(res.ok).toBe(true);
      state = res.gameplay;
    }

    const fourth = installGemIntoWeapon(state, swordId, grantedIds[3] ?? "");
    expect(fourth.ok).toBe(false);
    expect(fourth.message).toContain("3");
  });

  test("blocks family mismatches and duplicate gems", () => {
    let state = createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1);
    const bowRes = grantWeaponToArsenal(state, "ranged:bow");
    state = bowRes.gameplay;
    const bowId = bowRes.weapon?.instanceId ?? "";
    expect(bowId).not.toBe("");

    // Melee gem into ranged weapon -> blocked
    const meleeGem = grantGemToPouch(state, "gem:melee-preset:wideCleave");
    state = meleeGem.gameplay;
    const mismatch = installGemIntoWeapon(
      state,
      bowId,
      meleeGem.gem?.instanceId ?? "",
    );
    expect(mismatch.ok).toBe(false);
    expect(mismatch.message).toContain("Melee");

    // Duplicate Burn gem -> blocked
    const b1 = grantGemToPouch(state, "gem:status:burn");
    state = b1.gameplay;
    const b2 = grantGemToPouch(state, "gem:status:burn");
    state = b2.gameplay;

    const first = installGemIntoWeapon(state, bowId, b1.gem?.instanceId ?? "");
    expect(first.ok).toBe(true);
    state = first.gameplay;

    const dup = installGemIntoWeapon(state, bowId, b2.gem?.instanceId ?? "");
    expect(dup.ok).toBe(false);
    expect(dup.message).toContain("already installed");
  });

  test("enforces Power Lab incompatibility rules (Orbit cannot mix with Wall Bounce or Boomerang)", () => {
    let state = createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1);
    const bowRes = grantWeaponToArsenal(state, "ranged:bow");
    state = bowRes.gameplay;
    const bowId = bowRes.weapon?.instanceId ?? "";
    expect(bowId).not.toBe("");

    const orbit = grantGemToPouch(state, "gem:ranged-preset:orbitGuard");
    state = orbit.gameplay;
    const wallBounce = grantGemToPouch(state, "gem:proj-behavior:wall-bounce");
    state = wallBounce.gameplay;
    const boomerang = grantGemToPouch(state, "gem:ranged-preset:boomerang");
    state = boomerang.gameplay;

    const installOrbit = installGemIntoWeapon(
      state,
      bowId,
      orbit.gem?.instanceId ?? "",
    );
    expect(installOrbit.ok).toBe(true);
    state = installOrbit.gameplay;

    const badBounce = installGemIntoWeapon(
      state,
      bowId,
      wallBounce.gem?.instanceId ?? "",
    );
    expect(badBounce.ok).toBe(false);

    const badBoomerang = installGemIntoWeapon(
      state,
      bowId,
      boomerang.gem?.instanceId ?? "",
    );
    expect(badBoomerang.ok).toBe(false);
  });

  test("enforces prerequisite rules on install and prevents unslotting required gems", () => {
    let state = createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1);
    const hammerRes = grantWeaponToArsenal(state, "melee:warhammer");
    state = hammerRes.gameplay;
    const hammerId = hammerRes.weapon?.instanceId ?? "";
    expect(hammerId).not.toBe("");

    const groundBounce = grantGemToPouch(
      state,
      "gem:melee-behavior:ground-bounce",
    );
    state = groundBounce.gameplay;
    const launch = grantGemToPouch(state, "gem:melee-behavior:launch");
    state = launch.gameplay;

    // Ground Bounce alone -> blocked by missing airborne prerequisite
    const blocked = installGemIntoWeapon(
      state,
      hammerId,
      groundBounce.gem?.instanceId ?? "",
    );
    expect(blocked.ok).toBe(false);

    // Install Launch first -> succeeds
    const installLaunch = installGemIntoWeapon(
      state,
      hammerId,
      launch.gem?.instanceId ?? "",
    );
    expect(installLaunch.ok).toBe(true);
    state = installLaunch.gameplay;

    // Now Ground Bounce -> succeeds!
    const installBounce = installGemIntoWeapon(
      state,
      hammerId,
      groundBounce.gem?.instanceId ?? "",
    );
    expect(installBounce.ok).toBe(true);
    state = installBounce.gameplay;

    // Trying to unslot Launch while Ground Bounce is still installed -> blocked!
    const weapon = getWeaponArsenal(state).weapons.find(
      (w) => w.instanceId === hammerId,
    );
    expect(weapon).toBeDefined();
    if (!weapon) return;
    expect(checkGemUnslotSafety(weapon, 0).allowed).toBe(false);
    const badRemove = uninstallGemFromWeapon(state, hammerId, 0);
    expect(badRemove.ok).toBe(false);

    // Removing Ground Bounce first, then Launch -> succeeds!
    const removeBounce = uninstallGemFromWeapon(state, hammerId, 1);
    expect(removeBounce.ok).toBe(true);
    const removeLaunch = uninstallGemFromWeapon(
      removeBounce.gameplay,
      hammerId,
      0,
    );
    expect(removeLaunch.ok).toBe(true);
  });

  test("detects Elemental Reaction synergies between status gems", () => {
    let state = createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1);
    const staffRes = grantWeaponToArsenal(state, "beam:prism-staff");
    state = staffRes.gameplay;
    const staffId = staffRes.weapon?.instanceId ?? "";
    expect(staffId).not.toBe("");

    const wet = grantGemToPouch(state, "gem:status:wet");
    state = wet.gameplay;
    const shock = grantGemToPouch(state, "gem:status:shock");
    state = shock.gameplay;

    state = installGemIntoWeapon(
      state,
      staffId,
      wet.gem?.instanceId ?? "",
    ).gameplay;

    const weapon = getWeaponArsenal(state).weapons.find(
      (w) => w.instanceId === staffId,
    );
    const shockGem = getWeaponGemById("gem:status:shock");
    expect(weapon).toBeDefined();
    expect(shockGem).toBeDefined();
    if (!weapon || !shockGem) return;
    const compat = checkGemCompatibilityForWeapon(weapon, shockGem);
    expect(compat.allowed).toBe(true);
    expect(compat.kind).toBe("synergy");
    expect(compat.synergyLabel).toBe("Conduct");

    state = installGemIntoWeapon(
      state,
      staffId,
      shock.gem?.instanceId ?? "",
    ).gameplay;
    const finalWeapon = getWeaponArsenal(state).weapons.find(
      (w) => w.instanceId === staffId,
    );
    expect(finalWeapon).toBeDefined();
    if (!finalWeapon) return;
    expect(
      getWeaponElementalReactions(finalWeapon).some(
        (r) => r.label === "Conduct",
      ),
    ).toBe(true);
  });

  test("recompiles equipped hotbar slot whenever gems change", () => {
    let state: ReturnType<typeof createInitialGameplayState> = {
      ...createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1),
      evolutionTier: 2,
    };
    const katanaRes = grantWeaponToArsenal(state, "melee:katana");
    state = equipWeaponToSlot(
      katanaRes.gameplay,
      katanaRes.weapon?.instanceId ?? "",
      2,
    );
    expect(getEquippedAbilityInSlot(state, 2)?.name).toBe("Katana");

    const bleedGem = grantGemToPouch(state, "gem:status:bleed");
    state = bleedGem.gameplay;
    const installed = installGemIntoWeapon(
      state,
      katanaRes.weapon?.instanceId ?? "",
      bleedGem.gem?.instanceId ?? "",
    );
    expect(installed.ok).toBe(true);
    state = installed.gameplay;

    const updatedSlot = getEquippedAbilityInSlot(state, 2);
    expect(updatedSlot?.name).toContain("Bleed");
    expect(
      updatedSlot?.powerRecipe?.nodes.some(
        (n) => n.featureId === "status:bleed",
      ),
    ).toBe(true);
  });

  test("walking over gear does not take it; explicit pickup takes one reachable find", () => {
    let state: ReturnType<typeof createInitialGameplayState> = {
      ...createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1),
      evolutionTier: 2,
    };
    state = { ...state, gemPickups: [], weaponPickups: [] };
    state = spawnWorldWeaponPickup(state, "ranged:sniper-rifle", {
      x: 5,
      y: 5,
    });
    state = spawnWorldGemPickup(state, "gem:status:shock", { x: 5.1, y: 5 });

    const beforeWeapons = getWeaponArsenal(state).weapons.length;
    const beforeGems = getWeaponArsenal(state).gemPouch.length;

    const step = stepGameplayLoop(
      state,
      { x: 5, y: 5 },
      false,
      0.016,
      (p) => p,
    );

    const pos = { x: 5, y: 5 };
    const finds = nearbyGear(step.gameplay, pos);
    expect(finds.map((f) => f.kind)).toEqual(["weapon", "gem"]);
    expect(getWeaponArsenal(step.gameplay).weapons).toHaveLength(beforeWeapons);
    expect(getWeaponArsenal(step.gameplay).gemPouch).toHaveLength(beforeGems);
    const id = finds[0]?.id ?? "";
    expect(
      takeGear(step.gameplay, { x: 0, y: 0 }, id, { kind: "equip", slot: 2 })
        .gameplay,
    ).toBe(step.gameplay);
    expect(takeGear(step.gameplay, pos, id, { kind: "keep" }).ok).toBe(false);
    const equipped = takeGear(step.gameplay, pos, id, {
      kind: "equip",
      slot: 2,
    });
    expect(equipped.ok).toBe(true);
    expect(
      getWeaponArsenal(equipped.gameplay).weapons.at(-1)?.equippedSlot,
    ).toBe(2);
    expect(nearbyGear(equipped.gameplay, pos)).toHaveLength(1);
    expect(
      takeGear(equipped.gameplay, pos, id, { kind: "equip", slot: 2 }).ok,
    ).toBe(false);
  });
  test("compares and swaps a ground gem (equip-or-lose discards displaced gem and rejects invalid swaps)", () => {
    const pos = { x: 0, y: 0 };
    const initial = {
      ...createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1),
      evolutionTier: 2 as const,
    };
    const bow = grantWeaponToArsenal(initial, "ranged:bow", {
      equipSlot: 2,
      preInstalledGemIds: [
        "gem:ranged-preset:orbitGuard",
        "gem:status:burn",
        "gem:status:wet",
      ],
    });
    const game = spawnWorldGemPickup(
      bow.gameplay,
      "gem:ranged-preset:boomerang",
      pos,
    );
    const find = nearbyGear(game, pos)[0];
    if (!find) throw Error("missing find");
    const placements = gearPlacements(game, pos, find);
    expect(placements).toHaveLength(6);
    expect(placements.filter((p) => !p.blocked).map((p) => p.action)).toEqual([
      { kind: "install", socket: 0, weaponId: bow.weapon?.instanceId },
    ]);
    expect(placements.find((p) => !p.blocked)?.occupant).toBe("Orbit Gem");
    const target = suggestedTarget(game, find);
    expect(target.weaponId).toBe(bow.weapon?.instanceId);
    expect(target.socket).toBe(0);
    const action = { kind: "install", weaponId: target.weaponId } as const;
    expect(
      takeGear(game, pos, find.id, { ...action, socket: 1 }).gameplay,
    ).toBe(game);
    const result = takeGear(game, pos, find.id, { ...action, socket: 0 });
    expect(result.ok).toBe(true);
    expect(getWeaponArsenal(result.gameplay).gemPouch).toEqual([]);
    expect(getEquippedAbilityInSlot(result.gameplay, 2)?.name).toContain(
      "Boomerang",
    );
    expect(nearbyGear(game, pos)).toHaveLength(1);
    expect(nearbyGear(result.gameplay, pos)).toHaveLength(0);
  });
  test("equipping a weapon over an occupied slot replaces the old weapon while carrying over compatible gems", () => {
    const pos = { x: 0, y: 0 };
    const bow = grantWeaponToArsenal(
      {
        ...createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1),
        evolutionTier: 2 as const,
      },
      "ranged:bow",
      {
        equipSlot: 2,
        preInstalledGemIds: ["gem:status:burn", "gem:ranged-preset:boomerang"],
      },
    );
    // Prism Staff (beam) accepts burn, but not ranged-only boomerang
    const game = spawnWorldWeaponPickup(bow.gameplay, "beam:prism-staff", pos);
    const result = takeGear(game, pos, nearbyGear(game, pos)[0]?.id ?? "", {
      kind: "equip",
      slot: 2,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(getEquippedAbilityInSlot(result.gameplay, 2)?.name).toContain(
      "Prism Staff",
    );
    expect(result.keptGems?.map((g) => g.id)).toEqual(["gem:status:burn"]);
    expect(result.lostGems?.map((g) => g.id)).toEqual([
      "gem:ranged-preset:boomerang",
    ]);
    const remaining = getWeaponArsenal(result.gameplay).weapons;
    expect(remaining.every((w) => w.equippedSlot !== null)).toBe(true);
    expect(remaining.some((w) => w.instanceId === bow.weapon?.instanceId)).toBe(
      false,
    );
    // The replaced Bow is dropped onto the ground with its non-transferred gem intact
    const droppedBow = result.gameplay.weaponPickups?.find(
      (p) =>
        p.baseId === "ranged:bow" && p.point.x === pos.x && p.point.y === pos.y,
    );
    expect(droppedBow).toBeDefined();
    expect(droppedBow?.preInstalledGemIds).toEqual([
      "gem:ranged-preset:boomerang",
    ]);
  });

  test("moves and swaps equipped weapons across all 4 slots (LMB / RMB / Q / E)", () => {
    let state: ReturnType<typeof createInitialGameplayState> = {
      ...createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1),
      evolutionTier: 3,
    };
    const bow = grantWeaponToArsenal(state, "ranged:bow", { equipSlot: 2 });
    state = bow.gameplay;

    // Move Bow from Q (2) to empty RMB (1)
    state = moveOrSwapWeaponHotbarSlot(state, 2, 1);
    expect(getEquippedAbilityInSlot(state, 1)?.name).toBe("Bow");
    expect(getEquippedAbilityInSlot(state, 2)).toBeUndefined();

    // Move Bow from RMB (1) to empty E (3)
    state = moveOrSwapWeaponHotbarSlot(state, 1, 3);
    expect(getEquippedAbilityInSlot(state, 3)?.name).toBe("Bow");
    expect(getEquippedAbilityInSlot(state, 1)).toBeUndefined();

    // Swap Bow on E (3) with starter Punch on LMB (0)
    state = moveOrSwapWeaponHotbarSlot(state, 3, 0);
    expect(getEquippedAbilityInSlot(state, 0)?.name).toBe("Bow");
    expect(getEquippedAbilityInSlot(state, 3)?.name).toBe("Punch");
    // Un-gemmed starter Punch stays bound to default-punch so its 3-hit combo is preserved
    expect(getEquippedAbilityInSlot(state, 3)?.id).toBe("default-punch");
  });

  test("starter Punch retains its 3-hit combo after home-town sync, moving slots, and socketing gems", async () => {
    const { castLivePower } = await import("../logic/livePower");
    const { createWildsGameplayState } = await import("../logic/homeTown");
    const { createInitialWandererState } = await import(
      "../logic/wandererSimulation"
    );
    const { generateSketchWorld } = await import("../logic/worldMap");

    const initial = createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1);
    const starterArsenal = getWeaponArsenal(initial);
    const punchId = starterArsenal.weapons[0]?.instanceId ?? "";

    // 1. Entering Wilds with preserved starter Punch keeps default-punch (3-hit combo)
    const wilds = createWildsGameplayState(
      1,
      null,
      {},
      {},
      DEFAULT_WANDERER_CONFIG,
      undefined,
      42,
      starterArsenal,
    );
    expect(getEquippedAbilityInSlot(wilds, 0)?.id).toBe("default-punch");

    // 2. Installing a gem onto Punch still cycles comboStep 1 -> 2 -> 3 -> 1
    const withGem = grantGemToPouch(wilds, "gem:status:burn");
    const installed = installGemIntoWeapon(
      withGem.gameplay,
      punchId,
      withGem.gem?.instanceId ?? "",
      0,
    );
    expect(installed.ok).toBe(true);
    let game = installed.gameplay;
    let actor = createInitialWandererState();
    const world = generateSketchWorld();
    const aim = { x: 1, y: 0 };

    const hit1 = castLivePower(game, actor, 0, aim, world);
    expect(hit1.gameplay.comboStep).toBe(2);
    expect(hit1.gameplay.activeEffects.at(-1)?.variant).toBe("combo-1");

    game = { ...hit1.gameplay, abilityCooldowns: {} };
    actor = hit1.wanderer;
    const hit2 = castLivePower(game, actor, 0, aim, world);
    expect(hit2.gameplay.comboStep).toBe(3);
    expect(hit2.gameplay.activeEffects.at(-1)?.variant).toBe("combo-2");

    game = { ...hit2.gameplay, abilityCooldowns: {} };
    actor = hit2.wanderer;
    const hit3 = castLivePower(game, actor, 0, aim, world);
    expect(hit3.gameplay.comboStep).toBe(1);
    expect(hit3.gameplay.activeEffects.at(-1)?.variant).toBe("finisher");

    // 3. Removing the last gem from Punch restores default-punch cleanly
    const removed = uninstallGemFromWeapon(hit3.gameplay, punchId, 0);
    expect(removed.ok).toBe(true);
    expect(getEquippedAbilityInSlot(removed.gameplay, 0)?.id).toBe(
      "default-punch",
    );
  });

  test("drops equipped weapons (with gems) and socketed gems onto the world ground", () => {
    let state = createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1);
    const bowRes = grantWeaponToArsenal(state, "ranged:bow", { equipSlot: 2 });
    state = bowRes.gameplay;
    const burnRes = grantGemToPouch(state, "gem:status:burn");
    state = burnRes.gameplay;
    const bowId = bowRes.weapon?.instanceId ?? "";
    const burnId = burnRes.gem?.instanceId ?? "";
    state = installGemIntoWeapon(state, bowId, burnId).gameplay;

    const initialGems = state.gemPickups?.length ?? 0;
    const dropGem = dropGemFromWeapon(state, bowId, 0, { x: 2, y: 1 });
    expect(dropGem.ok).toBe(true);
    state = dropGem.gameplay;
    expect(state.gemPickups?.length).toBe(initialGems + 1);
    expect(state.gemPickups?.at(-1)?.gemId).toBe("gem:status:burn");

    // Re-socket and drop the whole weapon -> preserves preInstalledGemIds and empties slot Q
    const burn2 = grantGemToPouch(state, "gem:status:oiled");
    state = installGemIntoWeapon(
      burn2.gameplay,
      bowId,
      burn2.gem?.instanceId ?? "",
    ).gameplay;
    const initialWeapons = state.weaponPickups?.length ?? 0;
    const dropWpn = dropWeaponFromLoadout(state, bowId, { x: 3, y: 2 });
    expect(dropWpn.ok).toBe(true);
    state = dropWpn.gameplay;
    expect(getEquippedAbilityInSlot(state, 2)).toBeUndefined();
    expect(
      getWeaponArsenal(state).weapons.some((w) => w.instanceId === bowId),
    ).toBe(false);
    expect(state.weaponPickups?.length).toBe(initialWeapons + 1);
    expect(state.weaponPickups?.at(-1)?.baseId).toBe("ranged:bow");
    expect(state.weaponPickups?.at(-1)?.preInstalledGemIds).toEqual([
      "gem:status:oiled",
    ]);
  });

  test("spawned aura/ability pickups do not auto-equip on walkover and instead use the [G] equip menu flow", () => {
    const pos = { x: 0, y: 0 };
    const base = {
      ...withDefaultLoadout(
        createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1),
      ),
      evolutionTier: 2 as const,
    };
    const auraDrop = {
      hidden: false,
      id: "lab-drop-aura-test",
      item: {
        attackBonus: 0,
        color: "#f97316",
        description: "Ignites nearby enemies with an orbiting flame ring.",
        flavor: "Summoned from Power Lab",
        id: "aura-test-ab",
        maxHealthBonus: 0,
        moveSpeedBonus: 0,
        name: "Flame Aura",
        rarity: "rare" as const,
        shortTag: "Flame Aura",
      },
      point: pos,
      unlockAbility: {
        color: "#f97316",
        cooldownSeconds: 6,
        description: "Ignites nearby enemies with an orbiting flame ring.",
        effect: {
          auraId: "flame-ring" as const,
          durationSeconds: 8,
          kind: "activate-aura" as const,
        },
        id: "aura-test-ab",
        manaCost: 18,
        name: "Flame Aura",
      },
    };
    const withDrop = {
      ...base,
      itemPickups: [...base.itemPickups, auraDrop],
    };

    // Walking right over it does NOT auto-equip or overwrite LMB
    const stepped = stepGameplayLoop(withDrop, pos, false, 0.05).gameplay;
    expect(getEquippedAbilityInSlot(stepped, 0)?.name).toBe("Punch");
    expect(getEquippedAbilityInSlot(stepped, 2)).toBeUndefined();
    expect(stepped.itemPickups.some((p) => p.id === "lab-drop-aura-test")).toBe(
      true,
    );

    // Instead it shows up in nearbyGear for the [G] Equip menu and equips into the chosen slot
    const finds = nearbyGear(stepped, pos);
    expect(
      finds.some((f) => f.id === "lab-drop-aura-test" && f.kind === "ability"),
    ).toBe(true);

    const equipped = takeGear(stepped, pos, "lab-drop-aura-test", {
      kind: "equip",
      slot: 2,
    });
    expect(equipped.ok).toBe(true);
    expect(getEquippedAbilityInSlot(equipped.gameplay, 0)?.name).toBe("Punch");
    expect(getEquippedAbilityInSlot(equipped.gameplay, 2)?.name).toBe(
      "Flame Aura",
    );
    expect(
      equipped.gameplay.itemPickups.some((p) => p.id === "lab-drop-aura-test"),
    ).toBe(false);
  });

  test("moves gems between compatible weapons and reorders sockets on the same weapon", () => {
    let state: ReturnType<typeof createInitialGameplayState> = {
      ...createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1),
      evolutionTier: 3,
    };
    const punchId = getWeaponArsenal(state).weapons[0]?.instanceId ?? "";
    const hammerRes = grantWeaponToArsenal(state, "melee:warhammer");
    const hammerId = hammerRes.weapon?.instanceId ?? "";
    state = equipWeaponToSlot(hammerRes.gameplay, hammerId, 2);

    const bowRes = grantWeaponToArsenal(state, "ranged:bow");
    const bowId = bowRes.weapon?.instanceId ?? "";
    state = equipWeaponToSlot(bowRes.gameplay, bowId, 3);

    // Install a melee-only gem into Warhammer socket 0
    const cleaveGrant = grantGemToPouch(state, "gem:melee-preset:wideCleave");
    const installed = installGemIntoWeapon(
      cleaveGrant.gameplay,
      hammerId,
      cleaveGrant.gem?.instanceId ?? "",
      0,
    );
    expect(installed.ok).toBe(true);
    state = installed.gameplay;

    // Moving a melee-only gem to a ranged weapon is rejected cleanly
    const badMove = moveGemBetweenWeapons(state, hammerId, 0, bowId);
    expect(badMove.ok).toBe(false);

    // Moving it from Warhammer (Q) to Punch (LMB) succeeds and recompiles both hotbar slots
    const moved = moveGemBetweenWeapons(state, hammerId, 0, punchId);
    expect(moved.ok).toBe(true);
    state = moved.gameplay;

    const punchAfter = getWeaponArsenal(state).weapons.find(
      (w) => w.instanceId === punchId,
    );
    const hammerAfter = getWeaponArsenal(state).weapons.find(
      (w) => w.instanceId === hammerId,
    );
    expect(punchAfter?.sockets[0]?.gemId).toBe("gem:melee-preset:wideCleave");
    expect(hammerAfter?.sockets[0]).toBeNull();
    expect(getEquippedAbilityInSlot(state, 0)?.name).toContain("Wide Cleave");
    expect(getEquippedAbilityInSlot(state, 2)?.name).toBe("Warhammer");

    // Reordering sockets on the same weapon moves the gem from socket 0 to socket 2
    const reordered = moveGemBetweenWeapons(state, punchId, 0, punchId, 2);
    expect(reordered.ok).toBe(true);
    const punchReordered = getWeaponArsenal(reordered.gameplay).weapons.find(
      (w) => w.instanceId === punchId,
    );
    expect(punchReordered?.sockets[0]).toBeNull();
    expect(punchReordered?.sockets[2]?.gemId).toBe(
      "gem:melee-preset:wideCleave",
    );
  });

  test("sockets elemental status gems onto Space movement abilities while enforcing restrictions", async () => {
    const { selectEvolutionChoice, getEquippedMovementAbility } = await import(
      "../logic/gameplayLoop"
    );
    const {
      getMovementGemSockets,
      installGemIntoMovement,
      MOVEMENT_WEAPON_TARGET_ID,
    } = await import("../logic/weaponGems");

    // Default Dodge Dash (pre-evolution) rejects gem socketing
    const base = createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1);
    expect(installGemIntoMovement(base, "gem:status:burn").ok).toBe(false);

    // Evolving to Ember grants Blaze Trail (powerRecipe movement ability)
    let state = selectEvolutionChoice(
      { ...base, level: 10, pendingEvolutionChoice: true },
      "ember",
    ).gameplay;
    expect(getEquippedMovementAbility(state)?.powerRecipe).toBeDefined();

    // Weapon-only gems are rejected on Movement sockets
    expect(
      installGemIntoMovement(state, "gem:ranged-preset:boomerang").ok,
    ).toBe(false);

    // Status gems socket cleanly via ground pickup (`takeGear`) into Space
    const pos = { x: 0, y: 0 };
    state = spawnWorldGemPickup(state, "gem:status:shock", pos);
    const find = nearbyGear(state, pos)[0];
    expect(find?.kind).toBe("gem");
    if (!find) return;

    const placements = gearPlacements(state, pos, find);
    expect(
      placements.some(
        (p) =>
          p.action.kind === "install" &&
          p.action.weaponId === MOVEMENT_WEAPON_TARGET_ID &&
          !p.blocked,
      ),
    ).toBe(true);

    const installed = takeGear(state, pos, find.id, {
      kind: "install",
      socket: 0,
      weaponId: MOVEMENT_WEAPON_TARGET_ID,
    });
    expect(installed.ok).toBe(true);
    state = installed.gameplay;
    expect(getMovementGemSockets(state)[0]?.gemId).toBe("gem:status:shock");
    expect(
      getEquippedMovementAbility(state)?.powerRecipe?.nodes.some(
        (n) => n.featureId === "status:shock",
      ),
    ).toBe(true);

    // Duplicate status gem is rejected
    expect(installGemIntoMovement(state, "gem:status:shock", 1).ok).toBe(false);

    // Dropping the gem via dropGemFromWeapon(MOVEMENT_WEAPON_TARGET_ID, ...) restores it to the ground
    const dropped = dropGemFromWeapon(state, MOVEMENT_WEAPON_TARGET_ID, 0, pos);
    expect(dropped.ok).toBe(true);
    expect(getMovementGemSockets(dropped.gameplay)[0]).toBeNull();
    expect(
      dropped.gameplay.gemPickups?.some((g) => g.gemId === "gem:status:shock"),
    ).toBe(true);
  });

  test("gearPlacements and takeGear use swapped actionBindings labels instead of default Q/Space", async () => {
    const {
      DEFAULT_ACTION_KEYBINDS,
      DEFAULT_ACTION_SLOT_ORDER,
      swapActionButtonSlots,
    } = await import("../logic/actionBindings");
    const { selectEvolutionChoice } = await import("../logic/gameplayLoop");
    const { MOVEMENT_WEAPON_TARGET_ID } = await import("../logic/weaponGems");

    const pos = { x: 0, y: 0 };
    const base = {
      ...createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1),
      evolutionTier: 2 as const,
    };
    // Swap slot 2 (default Q) onto button 0 (LMB) and Movement (default Space) onto button 2 (Q)
    const customBindings = {
      keybinds: DEFAULT_ACTION_KEYBINDS,
      slotOrder: swapActionButtonSlots(
        swapActionButtonSlots(DEFAULT_ACTION_SLOT_ORDER, 0, 2),
        4,
        2,
      ),
    };

    // Weapon placement label for slot 2 reflects LMB, not Q
    let state = spawnWorldWeaponPickup(base, "melee:polearm", pos);
    const weaponFind = nearbyGear(state, pos)[0];
    expect(weaponFind?.kind).toBe("weapon");
    if (!weaponFind) return;
    const weaponTargets = gearPlacements(
      state,
      pos,
      weaponFind,
      customBindings,
    );
    expect(weaponTargets.find((t) => t.id === "slot-2")?.label).toBe("LMB");
    const equipped = takeGear(
      state,
      pos,
      weaponFind.id,
      { kind: "equip", slot: 2 },
      customBindings,
    );
    expect(equipped.ok).toBe(true);
    expect(equipped.message).toContain("Equipped on LMB.");

    // Movement gem placement label reflects Q instead of Space
    state = selectEvolutionChoice(
      {
        ...equipped.gameplay,
        evolutionTier: 0,
        level: 10,
        pendingEvolutionChoice: true,
      },
      "ember",
    ).gameplay;
    state = spawnWorldGemPickup(state, "gem:status:shock", pos);
    const gemFind = nearbyGear(state, pos).find((f) => f.kind === "gem");
    expect(gemFind?.kind).toBe("gem");
    if (!gemFind) return;
    const gemTargets = gearPlacements(state, pos, gemFind, customBindings);
    const moveTarget = gemTargets.find(
      (t) =>
        t.action.kind === "install" &&
        t.action.weaponId === MOVEMENT_WEAPON_TARGET_ID,
    );
    expect(moveTarget?.label.startsWith("Q · ")).toBe(true);
  });

  test("dropping a non-starter weapon from LMB keeps starter Punch in weaponArsenal", () => {
    const pos = { x: 0, y: 0 };
    let state: GameplayState = {
      ...createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1),
      runStatus: "playing",
    };
    state = spawnWorldWeaponPickup(state, "ranged:chakram", pos, [
      "gem:ranged-preset:fastBolt",
      "gem:status:chill",
    ]);
    const chakramDrop = nearbyGear(state, pos).find(
      (f) => f.kind === "weapon" && f.def.id === "ranged:chakram",
    );
    expect(chakramDrop?.kind).toBe("weapon");
    if (!chakramDrop) return;

    const equipped = takeGear(state, pos, chakramDrop.id, {
      kind: "equip",
      slot: 0,
    });
    expect(equipped.ok).toBe(true);
    const equippedChakram = getWeaponArsenal(equipped.gameplay).weapons.find(
      (w) => w.equippedSlot === 0,
    );
    expect(equippedChakram?.baseId).toBe("ranged:chakram");

    const dropped = dropWeaponFromLoadout(
      equipped.gameplay,
      equippedChakram?.instanceId ?? "",
      { x: 1, y: 0 },
    );
    expect(dropped.ok).toBe(true);
    expect(getEquippedAbilityInSlot(dropped.gameplay, 0)?.id).toBe(
      "default-punch",
    );
    const slot0After = getWeaponArsenal(dropped.gameplay).weapons.find(
      (w) => w.equippedSlot === 0,
    );
    expect(slot0After?.baseId).toBe("melee:punch");
    expect(slot0After?.sockets).toEqual([null, null, null]);
    expect(dropped.gameplay.weaponPickups?.at(-1)?.preInstalledGemIds).toEqual([
      "gem:ranged-preset:fastBolt",
      "gem:status:chill",
    ]);
  });

  test("extractGemFromWeaponDrop pops one gem onto the ground and preserves boss-drop privacy", () => {
    const pos = { x: 0, y: 0 };
    const bossDrop = {
      baseId: "ranged:chakram",
      id: "boss-wpn-zone-boss-frost-colossus",
      point: { x: 1.2, y: 0 },
      preInstalledGemIds: [
        "gem:ranged-preset:fastBolt",
        "gem:ranged-preset:staggeredBurst",
        "gem:status:chill",
      ],
    };
    let state: GameplayState = {
      ...createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1),
      runStatus: "playing",
      weaponPickups: [bossDrop],
    };

    // Out-of-range rejection
    const tooFar = extractGemFromWeaponDrop(
      state,
      { x: 5, y: 0 },
      bossDrop.id,
      0,
    );
    expect(tooFar.ok).toBe(false);

    // Invalid index rejection
    const badIdx = extractGemFromWeaponDrop(state, pos, bossDrop.id, 5);
    expect(badIdx.ok).toBe(false);

    // Valid extract near the edge of reach stays within GEAR_INTERACT_RADIUS
    const extracted = extractGemFromWeaponDrop(state, pos, bossDrop.id, 2);
    expect(extracted.ok).toBe(true);
    if (!extracted.ok) return;
    expect(extracted.gemDef.id).toBe("gem:status:chill");
    expect(isPerPlayerBossDrop(extracted.gemPickupId)).toBe(true);
    state = extracted.gameplay;

    const updatedWeapon = state.weaponPickups?.find(
      (w) => w.id === bossDrop.id,
    );
    expect(updatedWeapon?.preInstalledGemIds).toEqual([
      "gem:ranged-preset:fastBolt",
      "gem:ranged-preset:staggeredBurst",
    ]);
    const spawnedGem = state.gemPickups?.find(
      (g) => g.id === extracted.gemPickupId,
    );
    expect(spawnedGem?.gemId).toBe("gem:status:chill");
    expect(
      Math.hypot(
        (spawnedGem?.point.x ?? 99) - pos.x,
        (spawnedGem?.point.y ?? 99) - pos.y,
      ),
    ).toBeLessThanOrEqual(GEAR_INTERACT_RADIUS);

    // Extracted gem is immediately inspectable via nearbyGear
    expect(
      nearbyGear(state, pos).some((f) => f.id === extracted.gemPickupId),
    ).toBe(true);

    // Extracting the last gem clears preInstalledGemIds to undefined
    const ext2 = extractGemFromWeaponDrop(state, pos, bossDrop.id, 0);
    expect(ext2.ok).toBe(true);
    const ext3 = extractGemFromWeaponDrop(ext2.gameplay, pos, bossDrop.id, 0);
    expect(ext3.ok).toBe(true);
    const emptyWeapon = ext3.gameplay.weaponPickups?.find(
      (w) => w.id === bossDrop.id,
    );
    expect(emptyWeapon?.preInstalledGemIds).toBeUndefined();
  });

  test("gearPlacementsForDropGem and extractAndInstallGemFromWeaponDrop install a gem straight from a drop into an equipped socket", () => {
    const pos = { x: 0, y: 0 };
    let state: GameplayState = {
      ...createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1),
      runStatus: "playing",
    };
    const equippedChakram = grantWeaponToArsenal(state, "ranged:chakram", {
      equipSlot: 0,
      preInstalledGemIds: ["gem:ranged-preset:fastBolt"],
    });
    state = equippedChakram.gameplay;
    const weaponId = equippedChakram.weapon?.instanceId ?? "";
    expect(weaponId).not.toBe("");

    const groundDrop = {
      baseId: "ranged:chakram",
      id: "boss-wpn-drag-test",
      point: { x: 0.6, y: 0 },
      preInstalledGemIds: ["gem:ranged-preset:fastBolt", "gem:status:chill"],
    };
    state = { ...state, weaponPickups: [groundDrop] };

    // Index 0 is a duplicate Fast Bolt -> socket 1 (empty) is blocked by duplicate rule,
    // socket 0 (holding Fast Bolt) is allowed to swap
    const dupPlacements = gearPlacementsForDropGem(
      state,
      pos,
      groundDrop.id,
      0,
    );
    expect(
      dupPlacements.find(
        (p) => p.action.kind === "install" && p.action.socket === 1,
      )?.blocked,
    ).toBeDefined();

    // Index 1 is Chill Gem -> open socket 1 is unblocked
    const chillPlacements = gearPlacementsForDropGem(
      state,
      pos,
      groundDrop.id,
      1,
    );
    const socket1Target = chillPlacements.find(
      (p) =>
        p.action.kind === "install" &&
        p.action.weaponId === weaponId &&
        p.action.socket === 1,
    );
    expect(socket1Target).toBeDefined();
    expect(socket1Target?.blocked).toBeUndefined();

    // Drag-install Chill Gem straight from the ground weapon into socket 1
    const installed = extractAndInstallGemFromWeaponDrop(
      state,
      pos,
      groundDrop.id,
      1,
      weaponId,
      1,
    );
    expect(installed.ok).toBe(true);
    if (!installed.ok) return;

    const updatedEquipped = getWeaponArsenal(installed.gameplay).weapons.find(
      (w) => w.instanceId === weaponId,
    );
    expect(updatedEquipped?.sockets[0]?.gemId).toBe(
      "gem:ranged-preset:fastBolt",
    );
    expect(updatedEquipped?.sockets[1]?.gemId).toBe("gem:status:chill");
    expect(
      installed.gameplay.weaponPickups?.find((w) => w.id === groundDrop.id)
        ?.preInstalledGemIds,
    ).toEqual(["gem:ranged-preset:fastBolt"]);
  });

  test("stores an un-equippable ground gem in the Pack and takes it back out later", () => {
    const pos = { x: 0, y: 0 };
    // Starter loadout only has melee Punch, so a ranged-only Boomerang Gem cannot be equipped
    const initial = createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1);
    const state = spawnWorldGemPickup(
      initial,
      "gem:ranged-preset:boomerang",
      pos,
    );
    const find = nearbyGear(state, pos)[0];
    expect(find?.kind).toBe("gem");
    if (!find || find.kind !== "gem") return;

    const placements = gearPlacements(state, pos, find);
    expect(placements.every((p) => Boolean(p.blocked))).toBe(true);
    expect(canPackStoreGem(state, find.def).allowed).toBe(true);

    const stored = takeGear(state, pos, find.id, { kind: "keep" });
    expect(stored.ok).toBe(true);
    expect(nearbyGear(stored.gameplay, pos)).toHaveLength(0);

    const storedBag = getBackpackState(stored.gameplay);
    const gemSlot = storedBag.slots.find(
      (s) => s?.definition.category === "gem",
    );
    expect(gemSlot).toBeDefined();
    expect(gemSlot && getGemIdFromBackpackStack(gemSlot)).toBe(
      "gem:ranged-preset:boomerang",
    );
    expect(stored.gameplay.toast?.target?.page).toBe("Pack");

    // Take it back out to the ground as a real pickup
    const takenOut = takeGemFromPackToGround(
      stored.gameplay,
      gemSlot?.slotIndex ?? 0,
      pos,
    );
    expect(takenOut.ok).toBe(true);
    if (!takenOut.ok) return;
    expect(getBackpackState(takenOut.gameplay).slots[0]).toBeNull();
    expect(nearbyGear(takenOut.gameplay, pos)).toHaveLength(1);
    expect(nearbyGear(takenOut.gameplay, pos)[0]?.def.id).toBe(
      "gem:ranged-preset:boomerang",
    );
  });

  test("refuses to store a ground gem when the Pack is full and leaves it on the ground", () => {
    const pos = { x: 0, y: 0 };
    const filler: {
      category: "ingredient";
      description: string;
      id: string;
      maxStack: number;
      name: string;
    } = {
      category: "ingredient",
      description: "Filler material.",
      id: "filler-rock",
      maxStack: 1,
      name: "Filler Rock",
    };
    const fullBag = addItemToBackpack(
      createEmptyBackpack(1),
      filler,
      1,
    ).backpack;
    const state = spawnWorldGemPickup(
      {
        ...createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1),
        backpack: fullBag,
      },
      "gem:ranged-preset:boomerang",
      pos,
    );
    const find = nearbyGear(state, pos)[0];
    if (!find || find.kind !== "gem") throw new Error("missing gem find");

    expect(canPackStoreGem(state, find.def).allowed).toBe(false);
    const attempt = takeGear(state, pos, find.id, { kind: "keep" });
    expect(attempt.ok).toBe(false);
    expect(nearbyGear(attempt.gameplay, pos)).toHaveLength(1);
  });
});
