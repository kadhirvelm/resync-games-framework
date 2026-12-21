import { describe, expect, test } from "bun:test";
import { getEvolutionBranchOptions } from "../logic/evolutions";
import {
  CLASS_ABILITY_SLOT_INDEX,
  castEquippedAbility,
  createInitialGameplayState,
  EVOLUTION_MILESTONE_LEVELS,
  getEquippedAbilityInSlot,
  getEquippedMovementAbility,
  getNextEvolutionMilestoneLevel,
  getUnlockedEvolutionTierForLevel,
  selectEvolutionChoice,
  triggerBasicAttack,
  WEAPON_HOTBAR_SLOT_INDICES,
} from "../logic/gameplayLoop";
import { castEquippedMovementAbility } from "../logic/livePower";
import {
  createInitialWandererState,
  DEFAULT_WANDERER_CONFIG,
} from "../logic/wandererSimulation";
import {
  equipWeaponToSlot,
  grantWeaponToArsenal,
  spawnWorldWeaponPickup,
} from "../logic/weaponGems";
import { gearPlacements, nearbyGear, takeGear } from "../logic/weaponGems/loot";
import { generateSketchWorld } from "../logic/worldMap";

describe("Egg Critter Evolutions (Lv. 10 / 20 / 30) & Class RMB Slot", () => {
  test("unlocks evolution tiers strictly at Levels 10, 20, and 30", () => {
    expect(EVOLUTION_MILESTONE_LEVELS).toEqual([10, 20, 30]);
    expect(getUnlockedEvolutionTierForLevel(1)).toBe(0);
    expect(getUnlockedEvolutionTierForLevel(9)).toBe(0);
    expect(getUnlockedEvolutionTierForLevel(10)).toBe(1);
    expect(getUnlockedEvolutionTierForLevel(19)).toBe(1);
    expect(getUnlockedEvolutionTierForLevel(20)).toBe(2);
    expect(getUnlockedEvolutionTierForLevel(29)).toBe(2);
    expect(getUnlockedEvolutionTierForLevel(30)).toBe(3);

    expect(getNextEvolutionMilestoneLevel(0)).toBe(10);
    expect(getNextEvolutionMilestoneLevel(1)).toBe(20);
    expect(getNextEvolutionMilestoneLevel(2)).toBe(30);
    expect(getNextEvolutionMilestoneLevel(3)).toBeNull();
  });

  test("leveling up to Level 10 triggers pendingEvolutionChoice automatically and Level 30 is max", () => {
    let state = createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1);
    const slime = state.enemies.find((e) => e.kind === "slime");
    expect(slime).toBeDefined();
    if (!slime) return;

    // Position the player at Level 9 right before crossing into Level 10
    state = {
      ...state,
      enemies: state.enemies.map((e) =>
        e.id === slime.id ? { ...e, health: 1 } : e,
      ),
      level: 9,
      xp: 449,
      xpToNextLevel: 450,
    };

    const playerPos = { x: slime.position.x - 1, y: slime.position.y };
    const hit = triggerBasicAttack(state, playerPos, { x: 1, y: 0 });
    expect(hit.gameplay.level).toBe(10);
    expect(hit.gameplay.pendingEvolutionChoice).toBe(true);

    // Level 30 cap: killing another enemy at Level 30 never exceeds 30
    const slime2 = hit.gameplay.enemies.find((e) => e.kind === "slime");
    if (slime2) {
      const capped = triggerBasicAttack(
        {
          ...hit.gameplay,
          attackCooldownSeconds: 0,
          enemies: hit.gameplay.enemies.map((e) =>
            e.id === slime2.id ? { ...e, health: 1 } : e,
          ),
          hitStopSeconds: 0,
          level: 30,
          xp: 99999,
          xpToNextLevel: 1500,
        },
        { x: slime2.position.x - 1, y: slime2.position.y },
        { x: 1, y: 0 },
      );
      expect(capped.gameplay.level).toBe(30);
      expect(capped.gameplay.xp).toBe(0);
    }
  });

  test("evolving at Lv. 10 -> Lv. 20 -> Lv. 30 scales stats, levels up RMB class ability, and upgrades Space movement ability", () => {
    let state = {
      ...createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1),
      level: 10,
      pendingEvolutionChoice: true,
    };

    // Tier 1 (Lv. 10) — Ember Giant
    const t1 = selectEvolutionChoice(state, "ember");
    state = t1.gameplay;
    expect(state.evolutionTier).toBe(1);
    expect(state.affinityPath).toBe("ember");
    expect(state.pendingEvolutionChoice).toBe(false);

    const rmb1 = getEquippedAbilityInSlot(state, CLASS_ABILITY_SLOT_INDEX);
    const move1 = getEquippedMovementAbility(state);
    expect(rmb1?.name).toBe("Cinder Eruption I");
    expect(move1?.name).toBe("Blaze Trail I");
    const t1Atk = state.stats.attackDamage;
    const t1Burn = state.stats.burnDamagePerSecond;

    // Cannot re-evolve while still at Level 10
    const blockedRetry = selectEvolutionChoice(state, "frost");
    expect(blockedRetry.gameplay.evolutionTier).toBe(1);
    expect(blockedRetry.gameplay.affinityPath).toBe("ember");

    // Tier 2 (Lv. 20) — Cinder Titan
    state = { ...state, level: 20, pendingEvolutionChoice: true };
    const t2 = selectEvolutionChoice(state, "ember");
    state = t2.gameplay;
    expect(state.evolutionTier).toBe(2);
    expect(state.stats.attackDamage).toBeGreaterThan(t1Atk);
    expect(state.stats.burnDamagePerSecond).toBeGreaterThan(t1Burn);

    const rmb2 = getEquippedAbilityInSlot(state, CLASS_ABILITY_SLOT_INDEX);
    const move2 = getEquippedMovementAbility(state);
    expect(rmb2?.name).toBe("Cinder Eruption II");
    expect(rmb2?.cooldownSeconds).toBeLessThan(rmb1?.cooldownSeconds ?? 99);
    expect(move2?.name).toBe("Blaze Trail II");
    expect(move2?.cooldownSeconds).toBeLessThan(move1?.cooldownSeconds ?? 99);

    // Tier 3 (Lv. 30) — Solar Sovereign
    state = { ...state, level: 30, pendingEvolutionChoice: true };
    const t3 = selectEvolutionChoice(state, "ember");
    state = t3.gameplay;
    expect(state.evolutionTier).toBe(3);
    expect(state.stats.attackDamage).toBeGreaterThan(
      t2.gameplay.stats.attackDamage,
    );

    const rmb3 = getEquippedAbilityInSlot(state, CLASS_ABILITY_SLOT_INDEX);
    const move3 = getEquippedMovementAbility(state);
    expect(rmb3?.name).toBe("Cinder Eruption III");
    expect(rmb3?.cooldownSeconds).toBeLessThan(rmb2?.cooldownSeconds ?? 99);
    expect(move3?.name).toBe("Blaze Trail III");
  });

  test("weapon equipment only targets LMB, Q, and E so RMB stays reserved for the class ability", () => {
    const pos = { x: 0, y: 0 };
    let state = {
      ...createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1),
      level: 5,
      pendingEvolutionChoice: true,
    };
    state = selectEvolutionChoice(state, "frost").gameplay;
    expect(
      getEquippedAbilityInSlot(state, CLASS_ABILITY_SLOT_INDEX)?.name,
    ).toBe("Glacial Shatter I");

    // World weapon drop only offers LMB (0), Q (2), and E (3)
    state = spawnWorldWeaponPickup(state, "ranged:bow", pos);
    const find = nearbyGear(state, pos)[0];
    expect(find?.kind).toBe("weapon");
    if (!find) return;

    const placements = gearPlacements(state, pos, find);
    expect(placements.map((p) => p.label)).toEqual(["LMB", "Q", "E"]);
    expect(WEAPON_HOTBAR_SLOT_INDICES).toEqual([0, 2, 3]);

    // Attempting to equip directly to RMB fails and leaves Glacial Shatter intact
    const rejected = takeGear(state, pos, find.id, { kind: "equip", slot: 1 });
    expect(rejected.ok).toBe(false);
    expect(getEquippedAbilityInSlot(rejected.gameplay, 1)?.name).toBe(
      "Glacial Shatter I",
    );

    // Equipping to Q (2) succeeds without touching RMB (1)
    const equippedQ = takeGear(state, pos, find.id, { kind: "equip", slot: 2 });
    expect(equippedQ.ok).toBe(true);
    expect(getEquippedAbilityInSlot(equippedQ.gameplay, 2)?.name).toBe("Bow");
    expect(getEquippedAbilityInSlot(equippedQ.gameplay, 1)?.name).toBe(
      "Glacial Shatter I",
    );

    // Arsenal helper also refuses to overwrite RMB
    const katana = grantWeaponToArsenal(equippedQ.gameplay, "melee:katana");
    const afterBlockedEquip = equipWeaponToSlot(
      katana.gameplay,
      katana.weapon?.instanceId ?? "",
      1,
    );
    expect(getEquippedAbilityInSlot(afterBlockedEquip, 1)?.name).toBe(
      "Glacial Shatter I",
    );
  });

  test("each Level 5 evolution has distinct, working RMB and Space movement abilities matching its role", () => {
    const world = generateSketchWorld();
    const makeEvoState = (affinity: "ember" | "frost" | "verdant") =>
      selectEvolutionChoice(
        {
          ...createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1),
          level: 5,
          pendingEvolutionChoice: true,
        },
        affinity,
      ).gameplay;
    const makeActor = () => ({
      ...createInitialWandererState(world.bounds, DEFAULT_WANDERER_CONFIG),
      mana: 100,
      position: { x: -236, y: 0 },
      target: { x: -236, y: 0 },
    });

    // Ember Giant: Blaze Trail (fire burn dash trail) + Cinder Eruption (heavy AoE burst)
    const ember = makeEvoState("ember");
    const emberMove = castEquippedMovementAbility(
      ember,
      makeActor(),
      { x: 1, y: 0 },
      world,
    );
    expect(emberMove.castSucceeded).toBe(true);
    expect(emberMove.wanderer.position.x).toBeGreaterThan(-235);
    const seg = emberMove.gameplay.powerLab?.movementTrailSegments?.[0];
    expect(seg?.durationSeconds).toBe(2.4);
    expect(seg?.element).toBe("fire");
    expect(seg?.statusId).toBe("burn");
    expect(seg?.damagePerTick).toBe(8);
    expect(
      getEquippedAbilityInSlot(ember, CLASS_ABILITY_SLOT_INDEX)?.effect.kind,
    ).toBe("aoe-burst");

    // Frost Wisp: Crystal Blink (ice-blue blink) + Glacial Shatter (cone of piercing splitting chill shards)
    const frost = makeEvoState("frost");
    const frostMove = castEquippedMovementAbility(
      frost,
      makeActor(),
      { x: 1, y: 0 },
      world,
    );
    expect(frostMove.castSucceeded).toBe(true);
    expect(frostMove.wanderer.position.x).toBeGreaterThan(-234);
    expect(
      frostMove.gameplay.powerLab?.visualCues.some(
        (c) => c.label === "Blink" && c.color === "#38bdf8",
      ),
    ).toBe(true);
    const frostRmb = castEquippedAbility(
      frost,
      CLASS_ABILITY_SLOT_INDEX,
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      100,
    );
    expect(frostRmb.manaSpent).toBe(16);
    expect(frostRmb.gameplay.playerProjectiles.length).toBe(3);
    expect(
      frostRmb.gameplay.playerProjectiles[0]?.statusEffects?.[0]?.kind,
    ).toBe("chill");

    // Earth Warden: Root Burrow (underground tunnel) + Bramble Surge (persistent poison meadow zone)
    const earth = makeEvoState("verdant");
    const earthMove = castEquippedMovementAbility(
      earth,
      makeActor(),
      { x: 1, y: 0 },
      world,
    );
    expect(earthMove.castSucceeded).toBe(true);
    const burrow = earthMove.gameplay.powerLab?.activeBurrow;
    expect(burrow?.active).toBe(true);
    expect(burrow?.durationSeconds).toBe(0.5);
    expect(burrow?.eruptRadius).toBe(2.4);
    const earthRmb = castEquippedAbility(
      earth,
      CLASS_ABILITY_SLOT_INDEX,
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      100,
    );
    expect(earthRmb.manaSpent).toBe(16);
    const hazard = earthRmb.gameplay.groundHazards[0];
    expect(hazard?.kind).toBe("poison");
    expect(hazard?.durationSeconds).toBe(4.0);
    expect(hazard?.radius).toBe(3.2);
  });

  test("true 3 → 9 → 27 evolution tree gives every Lv. 10 form its own 3 unique Lv. 15 evolutions", () => {
    const allTier3Ids = new Set<string>();
    for (const affinity of ["ember", "frost", "verdant"] as const) {
      const tier2Options = getEvolutionBranchOptions(affinity, 2);
      expect(tier2Options).toHaveLength(3);
      for (const t2 of tier2Options) {
        const tier3Options = getEvolutionBranchOptions(affinity, 3, t2.formId);
        expect(tier3Options).toHaveLength(3);
        for (const t3 of tier3Options) {
          expect(allTier3Ids.has(t3.formId)).toBe(false);
          allTier3Ids.add(t3.formId);
        }
      }
    }
    expect(allTier3Ids.size).toBe(27);

    // Tank branch: Ember Giant -> Cinder Titan -> Inferno Behemoth
    let tank = createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1);
    tank = { ...tank, level: 30, pendingEvolutionChoice: true };
    tank = selectEvolutionChoice(tank, "ember").gameplay;
    tank = selectEvolutionChoice(
      tank,
      "ember",
      { x: 0, y: 0 },
      "ember-titan",
    ).gameplay;
    expect(tank.evolutionFormId).toBe("ember-titan");
    tank = selectEvolutionChoice(
      tank,
      "frost",
      { x: 0, y: 0 },
      "ember-inferno",
    ).gameplay;
    // Base path stays locked to ember once picked at Tier 1
    expect(tank.affinityPath).toBe("ember");
    expect(tank.evolutionTier).toBe(3);
    expect(tank.evolutionFormId).toBe("ember-inferno");
    expect(tank.evolutionTier2FormId).toBe("ember-titan");
    expect(tank.evolutionTier3FormId).toBe("ember-inferno");

    // Striker branch: Ember Giant -> Ash Runner -> Phoenix Ascendant
    let striker = createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1);
    striker = { ...striker, level: 30, pendingEvolutionChoice: true };
    striker = selectEvolutionChoice(striker, "ember").gameplay;
    striker = selectEvolutionChoice(
      striker,
      "ember",
      { x: 0, y: 0 },
      "ember-comet",
    ).gameplay;
    striker = selectEvolutionChoice(
      striker,
      "ember",
      { x: 0, y: 0 },
      "ember-phoenix",
    ).gameplay;

    expect(tank.stats.maxHealth).toBeGreaterThan(striker.stats.maxHealth);
    expect(tank.stats.defense).toBeGreaterThan(striker.stats.defense);
    expect(striker.stats.moveSpeed).toBeGreaterThan(tank.stats.moveSpeed);
    expect(striker.stats.attackDamage).toBeGreaterThan(tank.stats.attackDamage);
  });
});
