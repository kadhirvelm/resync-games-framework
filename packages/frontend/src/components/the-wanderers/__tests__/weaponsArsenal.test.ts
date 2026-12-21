import { describe, expect, test } from "bun:test";
import {
  addMeleeModifiers,
  createInitialGameplayState,
  triggerBasicAttack,
} from "../logic/gameplayLoop";
import {
  BASE_MELEE_SKILL_SPEC,
  composeMeleeSpec,
  computeWeaponLungeEndpoint,
  evaluateWeaponSignatureHit,
  isTargetInWeaponHitVolume,
  MELEE_WEAPON_CATALOG,
  MELEE_WEAPON_ORDER,
} from "../logic/meleeSkills";
import { draftToPowerRecipe, powerRecipeToDraft } from "../logic/powerLab";
import {
  ArenaScenarioDriver,
  createDefaultArenaOptions,
} from "../logic/powerLab/arena";
import {
  BASE_RANGED_ATTACK_SPEC,
  composeRangedSpec,
  RANGED_WEAPON_CATALOG,
  RANGED_WEAPON_ORDER,
} from "../logic/rangedProjectiles";
import {
  buildCustomAbilityFromDraft,
  buildSandboxSearchIndex,
  createDefaultSandboxDraft,
  searchSandboxEntries,
} from "../logic/sandboxBuilder";

describe("Weapons Arsenal · Melee Feel", () => {
  test("defines all 13 melee weapons with hitbox shapes, footwork lunge, and signature traits", () => {
    expect(MELEE_WEAPON_ORDER).toHaveLength(13);
    for (const kind of MELEE_WEAPON_ORDER) {
      const def = MELEE_WEAPON_CATALOG[kind];
      expect(def.id).toBe(kind);
      expect(def.signatureLabel.trim().length).toBeGreaterThan(0);
      expect(def.lungeDistance).toBeGreaterThan(0);
    }
  });

  test("spatial hitboxes differentiate cleave-arc, corridor, slam-crater, and lash-line", () => {
    // Off-axis flanker at (0.8, 1.4) is hit by Greatsword's wide cleave-arc, but missed by Spear's slim corridor
    const flanker = { x: 0.8, y: 1.4 };
    expect(
      isTargetInWeaponHitVolume(
        { x: 0, y: 0 },
        flanker,
        0.4,
        0,
        2.7,
        MELEE_WEAPON_CATALOG.greatsword.widthMultiplier,
        "greatsword",
        false,
      ),
    ).toBe(true);
    expect(
      isTargetInWeaponHitVolume(
        { x: 0, y: 0 },
        flanker,
        0.4,
        0,
        3.2,
        MELEE_WEAPON_CATALOG.spear.widthMultiplier,
        "spear",
        false,
      ),
    ).toBe(false);

    // Warhammer slam-crater hits targets in its circular impact crater ahead
    expect(
      isTargetInWeaponHitVolume(
        { x: 0, y: 0 },
        { x: 1.7, y: 0.75 },
        0.4,
        0,
        2.3,
        MELEE_WEAPON_CATALOG.warhammer.widthMultiplier,
        "warhammer",
        false,
      ),
    ).toBe(true);

    // Whip lash-line reaches distant targets cleanly
    expect(
      isTargetInWeaponHitVolume(
        { x: 0, y: 0 },
        { x: 3.3, y: 0.2 },
        0.4,
        0,
        3.5,
        MELEE_WEAPON_CATALOG.whip.widthMultiplier,
        "whip",
        false,
      ),
    ).toBe(true);
  });

  test("computeWeaponLungeEndpoint steps forward cleanly and stops before enemy body collision", () => {
    const clearLunge = computeWeaponLungeEndpoint(
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      0.68,
      [{ position: { x: 4, y: 0 }, radius: 0.45 }],
    );
    expect(clearLunge.position.x).toBeCloseTo(0.68, 4);

    // Enemy right ahead at x=1.4 (radius 0.45 + stopGap 0.78 = 1.23 -> max step 0.17)
    const stoppedLunge = computeWeaponLungeEndpoint(
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      0.68,
      [{ position: { x: 1.4, y: 0 }, radius: 0.45 }],
    );
    expect(stoppedLunge.position.x).toBeLessThan(0.25);
    expect(stoppedLunge.position.x).toBeGreaterThan(0.1);
  });

  test("evaluates innate weapon signatures (tip sweet-spot, tip-crack, backstab, shield bash, claws, reaper)", () => {
    const spearTip = evaluateWeaponSignatureHit({
      attackerPos: { x: 0, y: 0 },
      hitTargetCount: 1,
      reach: 3.2,
      targetFacing: -1,
      targetHasBleed: false,
      targetHealth: 100,
      targetMaxHealth: 100,
      targetPos: { x: 2.5, y: 0 },
      weaponKind: "spear",
    });
    expect(spearTip.damageMultiplier).toBeGreaterThan(1.2);
    expect(spearTip.bonusCritChance).toBeGreaterThan(0.2);

    const whipTip = evaluateWeaponSignatureHit({
      attackerPos: { x: 0, y: 0 },
      hitTargetCount: 1,
      reach: 3.4,
      targetFacing: -1,
      targetHasBleed: false,
      targetHealth: 100,
      targetMaxHealth: 100,
      targetPos: { x: 2.8, y: 0 },
      weaponKind: "whip",
    });
    expect(whipTip.signatureTag).toBe("weapon:tip-crack");
    expect(whipTip.bonusCritChance).toBeGreaterThanOrEqual(0.3);

    // Enemy facing +1 (right) struck from x=0 while enemy is at x=1.5 -> attacker is behind!
    const backstab = evaluateWeaponSignatureHit({
      attackerPos: { x: 0, y: 0 },
      hitTargetCount: 1,
      reach: 2.0,
      targetFacing: 1,
      targetHasBleed: false,
      targetHealth: 100,
      targetMaxHealth: 100,
      targetPos: { x: 1.5, y: 0 },
      weaponKind: "twin-daggers",
    });
    expect(backstab.signatureTag).toBe("weapon:backstab");
    expect(backstab.damageMultiplier).toBeGreaterThan(1.4);

    const shieldBash = evaluateWeaponSignatureHit({
      attackerPos: { x: 0, y: 0 },
      hitTargetCount: 1,
      reach: 2.1,
      targetFacing: -1,
      targetHasBleed: false,
      targetHealth: 100,
      targetMaxHealth: 100,
      targetPos: { x: 1.3, y: 0 },
      weaponKind: "shield",
    });
    expect(shieldBash.bonusBarrierAmount).toBeGreaterThan(0);
    expect(shieldBash.bonusStunSeconds).toBeGreaterThan(0);

    const clawsMaim = evaluateWeaponSignatureHit({
      attackerPos: { x: 0, y: 0 },
      hitTargetCount: 1,
      reach: 1.9,
      targetFacing: -1,
      targetHasBleed: true,
      targetHealth: 100,
      targetMaxHealth: 100,
      targetPos: { x: 1.2, y: 0 },
      weaponKind: "claws",
    });
    expect(clawsMaim.applyBleedOnHit).toBe(true);
    expect(clawsMaim.damageMultiplier).toBeGreaterThan(1.2);
  });

  test("Admin Modal Arena preview executes Scythe pull, Nunchucks 3-hit flurry, and Shield barrier", () => {
    // 1. Scythe pulls enemy closer inside ArenaScenarioDriver even when freezeEnemyMovement is true
    const scytheDraft = {
      ...createDefaultSandboxDraft(),
      abilityFamily: "melee" as const,
      meleeWeapon: "scythe" as const,
    };
    const scytheRecipe = draftToPowerRecipe(scytheDraft, "test-scythe");
    const scytheDriver = new ArenaScenarioDriver(
      createDefaultArenaOptions("single-dummy", {
        distanceUnits: 2.2,
        freezeEnemyMovement: true,
        repeatCastRecipe: scytheRecipe,
        seed: 42,
      }),
    );
    const startX =
      scytheDriver.getFrameView().gameplay.enemies[0]?.position.x ?? 0;
    scytheDriver.repeatCast(scytheRecipe);
    const afterX =
      scytheDriver.getFrameView().gameplay.enemies[0]?.position.x ?? 0;
    expect(afterX).toBeLessThan(startX);

    // 2. Nunchucks fires staggered 3-hit flurry in Power Lab Arena
    const nunchuckDraft = {
      ...createDefaultSandboxDraft(),
      abilityFamily: "melee" as const,
      meleeWeapon: "nunchucks" as const,
    };
    const nunchuckRecipe = draftToPowerRecipe(nunchuckDraft, "test-nunchucks");
    const nunchuckDriver = new ArenaScenarioDriver(
      createDefaultArenaOptions("single-dummy", {
        distanceUnits: 1.6,
        repeatCastRecipe: nunchuckRecipe,
        seed: 42,
      }),
    );
    nunchuckDriver.repeatCast(nunchuckRecipe);
    nunchuckDriver.stepMany(12);
    const damageEvents = nunchuckDriver
      .getAllRecordedEvents()
      .filter((e) => e.kind === "damage-dealt");
    expect(damageEvents.length).toBeGreaterThanOrEqual(3);

    // 3. Shield grants Guard Barrier + stuns target on live basic attack
    const shieldState = addMeleeModifiers(createInitialGameplayState(), [
      { kind: "weapon", weaponKind: "shield" },
    ]);
    const slime = shieldState.enemies.find((e) => e.kind === "slime");
    expect(slime).toBeDefined();
    if (!slime) return;
    const shieldHit = triggerBasicAttack(
      shieldState,
      { x: slime.position.x - 1.3, y: slime.position.y },
      { x: 1, y: 0 },
    );
    expect(shieldHit.gameplay.playerBarrier.amount).toBeGreaterThan(0);
    expect(
      composeMeleeSpec(BASE_MELEE_SKILL_SPEC, [
        { kind: "weapon", weaponKind: "katana" },
      ]).critMultiplier,
    ).toBeGreaterThan(BASE_MELEE_SKILL_SPEC.critMultiplier);
  });
});

describe("Weapons Arsenal · Bow, Crossbow & Roguelike Ranged Weapons", () => {
  test("defines all 8 ranged weapons and composes distinct specs (bow, crossbow, repeater, chakram, cards, skull, torches)", () => {
    expect(RANGED_WEAPON_ORDER).toHaveLength(8);
    for (const kind of RANGED_WEAPON_ORDER) {
      expect(RANGED_WEAPON_CATALOG[kind].id).toBe(kind);
    }

    const bow = composeRangedSpec(BASE_RANGED_ATTACK_SPEC, [
      { kind: "weapon", weaponKind: "bow" },
    ]);
    expect(bow.weaponKind).toBe("bow");
    expect(bow.pierceCount).toBeGreaterThanOrEqual(1);
    expect(bow.speed).toBeGreaterThan(BASE_RANGED_ATTACK_SPEC.speed);
    expect(bow.maxRange).toBeGreaterThan(BASE_RANGED_ATTACK_SPEC.maxRange);

    const crossbow = composeRangedSpec(BASE_RANGED_ATTACK_SPEC, [
      { kind: "weapon", weaponKind: "crossbow" },
    ]);
    expect(crossbow.damage).toBeGreaterThan(BASE_RANGED_ATTACK_SPEC.damage);
    expect(crossbow.knockbackMultiplier).toBeGreaterThan(1.8);
    expect(crossbow.pierceCount).toBeGreaterThanOrEqual(1);

    const repeater = composeRangedSpec(BASE_RANGED_ATTACK_SPEC, [
      { kind: "weapon", weaponKind: "repeater-crossbow" },
    ]);
    expect(repeater.multiShot.pattern).toBe("burst");
    expect(repeater.multiShot.count).toBe(3);

    const chakram = composeRangedSpec(BASE_RANGED_ATTACK_SPEC, [
      { kind: "weapon", weaponKind: "chakram" },
    ]);
    expect(chakram.boomerang).not.toBeNull();
    expect(chakram.pierceCount).toBeGreaterThanOrEqual(3);

    const cards = composeRangedSpec(BASE_RANGED_ATTACK_SPEC, [
      { kind: "weapon", weaponKind: "throwing-cards" },
    ]);
    expect(cards.multiShot.pattern).toBe("cone");
    expect(cards.multiShot.count).toBe(3);

    const skull = composeRangedSpec(BASE_RANGED_ATTACK_SPEC, [
      { kind: "weapon", weaponKind: "skull-cannon" },
    ]);
    expect(
      skull.extendedBehaviors?.some((b) => b.kind === "delayed-explosion"),
    ).toBe(true);

    const torches = composeRangedSpec(BASE_RANGED_ATTACK_SPEC, [
      { kind: "weapon", weaponKind: "torches" },
    ]);
    expect(torches.homing).not.toBeNull();
    expect(torches.multiShot.pattern).toBe("parallel");
    expect(torches.multiShot.count).toBe(2);
  });

  test("round-trips ranged weapons through PowerRecipe, search index, and executes Bow/Crossbow/Skull in Arena", () => {
    const base = createDefaultSandboxDraft();
    const bowDraft = {
      ...base,
      abilityFamily: "ranged" as const,
      rangedWeapon: "bow" as const,
    };
    const recipe = draftToPowerRecipe(bowDraft, "bow-rt");
    expect(recipe.nodes.some((n) => n.featureId === "ranged-weapon:bow")).toBe(
      true,
    );
    const reloaded = powerRecipeToDraft(recipe, base);
    expect(reloaded.rangedWeapon).toBe("bow");

    const customAb = buildCustomAbilityFromDraft(bowDraft, "bow-slot");
    expect(customAb.powerRecipe).toBeDefined();
    expect(customAb.name).toContain("Bow");

    // Search index finds bow, crossbow, katana, chakram
    const index = buildSandboxSearchIndex();
    expect(
      searchSandboxEntries(index, "crossbow").some(
        (e) => e.patch?.rangedWeapon === "crossbow",
      ),
    ).toBe(true);
    expect(
      searchSandboxEntries(index, "katana").some(
        (e) => e.patch?.meleeWeapon === "katana",
      ),
    ).toBe(true);
    expect(
      searchSandboxEntries(index, "chakram").some(
        (e) => e.patch?.rangedWeapon === "chakram",
      ),
    ).toBe(true);

    // Bow pierces two targets in a line inside ArenaScenarioDriver
    const lineDriver = new ArenaScenarioDriver(
      createDefaultArenaOptions("line", {
        distanceUnits: 2.2,
        repeatCastRecipe: recipe,
        seed: 42,
        targetCount: 2,
        targetSpacingUnits: 1.4,
      }),
    );
    lineDriver.repeatCast(recipe);
    lineDriver.stepMany(25);
    const hitIds = new Set(
      lineDriver
        .getAllRecordedEvents()
        .filter((e) => e.kind === "damage-dealt" && e.targetId)
        .map((e) => e.targetId),
    );
    expect(hitIds.size).toBe(2);

    // Fire Skull triggers Burn and delayed explosion AoE in Arena
    const skullRecipe = draftToPowerRecipe(
      {
        ...base,
        abilityFamily: "ranged" as const,
        rangedWeapon: "skull-cannon" as const,
      },
      "skull-test",
    );
    const skullDriver = new ArenaScenarioDriver(
      createDefaultArenaOptions("cluster", {
        distanceUnits: 2.4,
        repeatCastRecipe: skullRecipe,
        seed: 42,
        targetCount: 3,
        targetSpacingUnits: 0.9,
      }),
    );
    skullDriver.repeatCast(skullRecipe);
    skullDriver.stepMany(30);
    const skullEvents = skullDriver.getAllRecordedEvents();
    expect(
      skullEvents.some(
        (e) => e.kind === "status-applied" && e.statusId === "burn",
      ),
    ).toBe(true);
    expect(
      skullEvents.some(
        (e) =>
          e.kind === "damage-dealt" &&
          e.tags.includes("proj-behavior:delayed-explosion"),
      ),
    ).toBe(true);
  });

  test("supports 4 hotbar slots (LMB, RMB, Q, E) with Punch equipped to LMB by default", async () => {
    const {
      DEFAULT_PUNCH_ABILITY,
      getEquippedAbilityInSlot,
      HOTBAR_SLOT_INDICES,
      HOTBAR_SLOT_LABELS,
      setEquippedAbilityAtSlot,
      withDefaultLoadout,
    } = await import("../logic/gameplayLoop");
    const { castLivePower } = await import("../logic/livePower");
    const { generateSketchWorld } = await import("../logic/worldMap");
    const { createInitialWandererState } = await import(
      "../logic/wandererSimulation"
    );

    expect(HOTBAR_SLOT_INDICES).toEqual([0, 1, 2, 3]);
    expect(HOTBAR_SLOT_LABELS).toEqual({
      0: "LMB",
      1: "RMB",
      2: "Q",
      3: "E",
    });

    const started = withDefaultLoadout(createInitialGameplayState());
    expect(getEquippedAbilityInSlot(started, 0)?.id).toBe(
      DEFAULT_PUNCH_ABILITY.id,
    );
    expect(getEquippedAbilityInSlot(started, 1)).toBeUndefined();
    expect(getEquippedAbilityInSlot(started, 2)).toBeUndefined();
    expect(getEquippedAbilityInSlot(started, 3)).toBeUndefined();

    // Equip a ranged recipe into slot 3 (E) and cast it via castLivePower
    const bowAbility = buildCustomAbilityFromDraft(
      {
        ...createDefaultSandboxDraft(),
        abilityFamily: "ranged",
        rangedWeapon: "bow",
      },
      "slot-e-bow",
    );
    const equipped = setEquippedAbilityAtSlot(started, 3, bowAbility);
    expect(getEquippedAbilityInSlot(equipped, 3)?.id).toBe(bowAbility.id);

    const world = generateSketchWorld();
    const cast = castLivePower(
      equipped,
      createInitialWandererState(),
      3,
      { x: 1, y: 0 },
      world,
    );
    expect(cast.gameplay.playerProjectiles.length).toBeGreaterThanOrEqual(1);
    expect(cast.gameplay.abilityCooldowns[bowAbility.id]).toBeGreaterThan(0);

    // Reloading equipped Punch or Bow hydrates the Builder draft accurately
    const { abilityToSandboxDraft } = await import("../logic/sandboxBuilder");
    const punchDraft = abilityToSandboxDraft(DEFAULT_PUNCH_ABILITY);
    expect(punchDraft.abilityFamily).toBe("melee");
    expect(punchDraft.meleeWeapon).toBe("punch");

    const bowDraft = abilityToSandboxDraft(bowAbility);
    expect(bowDraft.abilityFamily).toBe("ranged");
    expect(bowDraft.rangedWeapon).toBe("bow");
  });
});
