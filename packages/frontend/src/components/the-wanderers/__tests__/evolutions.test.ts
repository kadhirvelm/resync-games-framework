import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  getEvolutionBranchOptions,
  getEvolutionTierSpec,
} from "../logic/evolutions";
import {
  advanceToNextEvolutionMilestone,
  CLASS_ABILITY_SLOT_INDEX,
  castEquippedAbility,
  createInitialGameplayState,
  EVOLUTION_MILESTONE_LEVELS,
  ensureEvolutionGemOrbsSpawned,
  getEquippedAbilityInSlot,
  getEquippedMovementAbility,
  getNextEvolutionMilestoneLevel,
  getPreviousEvolutionTarget,
  getUnlockedEvolutionTierForLevel,
  getUnlockedHotbarSlots,
  hasUnpickedEvolutionMilestone,
  isHotbarSlotUnlocked,
  revertToPreviousEvolutionMilestone,
  selectEvolutionChoice,
  stepGameplayLoop,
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
  moveOrSwapWeaponHotbarSlot,
  spawnWorldWeaponPickup,
} from "../logic/weaponGems";
import { gearPlacements, nearbyGear, takeGear } from "../logic/weaponGems/loot";
import { generateSketchWorld } from "../logic/worldMap";
import {
  EvolutionChoiceModal,
  getDefaultEvolutionLoadoutChoice,
} from "../views/EvolutionChoiceModal";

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

  test("evolving at Lv. 10 -> Lv. 20 -> Lv. 30 unlocks RMB -> Q -> E and keeps each evolution ability (5 total at Lv. 30)", () => {
    let state = {
      ...createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1),
      level: 10,
      pendingEvolutionChoice: true,
    };
    expect(getUnlockedHotbarSlots(state)).toEqual([0]);

    // Tier 1 (Lv. 10) — Ember Wisp unlocks RMB (slot 1) -> 3 abilities (LMB + Space + RMB)
    const t1 = selectEvolutionChoice(state, "ember");
    state = t1.gameplay;
    expect(state.evolutionTier).toBe(1);
    expect(state.affinityPath).toBe("ember");
    expect(getEvolutionTierSpec("ember", 1).name).toBe("Ember Wisp");
    expect(getEvolutionTierSpec("ember", 1).characterScale).toBe(1);
    expect(state.pendingEvolutionChoice).toBe(false);
    expect(getUnlockedHotbarSlots(state)).toEqual([0, 1]);

    const rmb1 = getEquippedAbilityInSlot(state, CLASS_ABILITY_SLOT_INDEX);
    const move1 = getEquippedMovementAbility(state);
    expect(rmb1?.name).toBe("Wisp Detonation");
    expect(move1?.name).toBe("Blaze Trail");
    const t1Atk = state.stats.attackDamage;
    const t1Burn = state.stats.burnDamagePerSecond;

    // Cannot re-evolve while still at Level 10
    const blockedRetry = selectEvolutionChoice(state, "frost");
    expect(blockedRetry.gameplay.evolutionTier).toBe(1);
    expect(blockedRetry.gameplay.affinityPath).toBe("ember");

    // Tier 2 (Lv. 20) — Cinder Titan unlocks Q (slot 2) -> 4 abilities, keeping Tier 1 on RMB
    state = { ...state, level: 20, pendingEvolutionChoice: true };
    const t2 = selectEvolutionChoice(state, "ember");
    state = t2.gameplay;
    expect(state.evolutionTier).toBe(2);
    expect(getUnlockedHotbarSlots(state)).toEqual([0, 1, 2]);
    expect(state.stats.attackDamage).toBeGreaterThan(t1Atk);
    expect(state.stats.burnDamagePerSecond).toBeGreaterThan(t1Burn);

    const rmbAfterT2 = getEquippedAbilityInSlot(state, 1);
    const q2 = getEquippedAbilityInSlot(state, 2);
    const move2 = getEquippedMovementAbility(state);
    expect(rmbAfterT2?.name).toBe("Wisp Detonation");
    expect(q2?.name).toBe("Molten Faultline");
    expect(move2?.name).toBe("Magma Charge");

    // Tier 3 (Lv. 30) — Solar Sovereign unlocks E (slot 3) -> 5 abilities (LMB, Space, RMB, Q, E)
    state = { ...state, level: 30, pendingEvolutionChoice: true };
    const t3 = selectEvolutionChoice(state, "ember");
    state = t3.gameplay;
    expect(state.evolutionTier).toBe(3);
    expect(getUnlockedHotbarSlots(state)).toEqual([0, 1, 2, 3]);
    expect(state.stats.attackDamage).toBeGreaterThan(
      t2.gameplay.stats.attackDamage,
    );

    const rmbAfterT3 = getEquippedAbilityInSlot(state, 1);
    const qAfterT3 = getEquippedAbilityInSlot(state, 2);
    const e3 = getEquippedAbilityInSlot(state, 3);
    const move3 = getEquippedMovementAbility(state);
    expect(rmbAfterT3?.name).toBe("Wisp Detonation");
    expect(qAfterT3?.name).toBe("Molten Faultline");
    expect(e3?.name).toBe("Newborn Sun");
    expect(move3?.name).toBe("Solar Wheel");
  });

  test("slots unlock progressively LMB -> RMB (10) -> Q (20) -> E (30) and any unlocked slot accepts weapons or abilities", () => {
    const pos = { x: 0, y: 0 };
    let state = createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1);

    // Before evolution (Lv. 1): only LMB (slot 0) is unlocked; RMB, Q, E are locked
    expect(getUnlockedHotbarSlots(state)).toEqual([0]);
    expect(isHotbarSlotUnlocked(state, 0)).toBe(true);
    expect(isHotbarSlotUnlocked(state, 1)).toBe(false);
    expect(isHotbarSlotUnlocked(state, 2)).toBe(false);
    expect(isHotbarSlotUnlocked(state, 3)).toBe(false);

    state = spawnWorldWeaponPickup(state, "ranged:bow", pos);
    const lv1Find = nearbyGear(state, pos)[0];
    expect(lv1Find?.kind).toBe("weapon");
    if (!lv1Find) return;

    const lv1Placements = gearPlacements(state, pos, lv1Find);
    expect(lv1Placements.map((p) => p.label)).toEqual(["LMB", "RMB", "Q", "E"]);
    expect(WEAPON_HOTBAR_SLOT_INDICES).toEqual([0, 1, 2, 3]);
    expect(
      lv1Placements.find((p) => p.label === "LMB")?.blocked,
    ).toBeUndefined();
    expect(lv1Placements.find((p) => p.label === "RMB")?.blocked).toContain(
      "Lv. 10",
    );
    expect(lv1Placements.find((p) => p.label === "Q")?.blocked).toContain(
      "Lv. 20",
    );
    expect(lv1Placements.find((p) => p.label === "E")?.blocked).toContain(
      "Lv. 30",
    );

    // Evolve at Lv. 10 -> unlocks RMB (slot 1) and offers Glacial Shatter
    state = { ...state, level: 10, pendingEvolutionChoice: true };
    state = selectEvolutionChoice(state, "frost").gameplay;
    expect(
      getEquippedAbilityInSlot(state, CLASS_ABILITY_SLOT_INDEX)?.name,
    ).toBe("Glacial Shatter");

    const t1Placements = gearPlacements(state, pos, lv1Find);
    expect(
      t1Placements.find((p) => p.label === "LMB")?.blocked,
    ).toBeUndefined();
    expect(
      t1Placements.find((p) => p.label === "RMB")?.blocked,
    ).toBeUndefined();
    expect(t1Placements.find((p) => p.label === "Q")?.blocked).toContain(
      "Lv. 20",
    );
    expect(t1Placements.find((p) => p.label === "E")?.blocked).toContain(
      "Lv. 30",
    );

    // Equipping to locked Q (slot 2) fails before Lv. 20
    const blockedQ = takeGear(state, pos, lv1Find.id, {
      kind: "equip",
      slot: 2,
    });
    expect(blockedQ.ok).toBe(false);

    // Moving Glacial Shatter between unlocked slots (RMB <-> LMB) works
    const swappedLmbRmb = moveOrSwapWeaponHotbarSlot(state, 1, 0);
    expect(getEquippedAbilityInSlot(swappedLmbRmb, 0)?.name).toBe(
      "Glacial Shatter",
    );

    // Swapping a weapon into a slot holding an evolution ability is allowed
    const equippedRmb = takeGear(state, pos, lv1Find.id, {
      kind: "equip",
      slot: 1,
    });
    expect(equippedRmb.ok).toBe(true);
    expect(getEquippedAbilityInSlot(equippedRmb.gameplay, 1)?.name).toBe("Bow");

    // Moving into locked slot 3 fails until Lv. 30
    const blockedMove = moveOrSwapWeaponHotbarSlot(equippedRmb.gameplay, 1, 3);
    expect(getEquippedAbilityInSlot(blockedMove, 3)).toBeUndefined();

    // At Lv. 20 evolution, Q (slot 2) unlocks; at Lv. 30 evolution, E (slot 3) unlocks
    let progressed = {
      ...equippedRmb.gameplay,
      level: 20,
      pendingEvolutionChoice: true,
    };
    progressed = selectEvolutionChoice(progressed, "frost").gameplay;
    expect(isHotbarSlotUnlocked(progressed, 2)).toBe(true);
    expect(isHotbarSlotUnlocked(progressed, 3)).toBe(false);

    const katana = grantWeaponToArsenal(progressed, "melee:katana");
    const katanaOnQ = equipWeaponToSlot(
      katana.gameplay,
      katana.weapon?.instanceId ?? "",
      2,
    );
    expect(getEquippedAbilityInSlot(katanaOnQ, 2)?.name).toBe("Katana");

    progressed = {
      ...katanaOnQ,
      level: 30,
      pendingEvolutionChoice: true,
    };
    progressed = selectEvolutionChoice(progressed, "frost").gameplay;
    expect(isHotbarSlotUnlocked(progressed, 3)).toBe(true);
    expect(getEquippedAbilityInSlot(progressed, 3)?.id).toContain("evo-class-");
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
    // Trail damage follows Attack instead of a fixed number
    expect(seg?.damagePerTick).toBe(
      Math.round(ember.stats.attackDamage * 0.08),
    );
    expect(
      getEquippedAbilityInSlot(ember, CLASS_ABILITY_SLOT_INDEX)?.effect.kind,
    ).toBe("evolution-skill");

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
    const frostStep = stepGameplayLoop(
      { ...frostRmb.gameplay, enemies: [] },
      { x: 0, y: 0 },
      false,
      1 / 60,
    ).gameplay;
    expect(frostStep.playerProjectiles.length).toBe(5);
    expect(frostStep.playerProjectiles[0]?.statusEffects?.[0]?.kind).toBe(
      "chill",
    );
    expect(
      frostStep.evolutionRuntime?.echoes.some((e) => e.affinity === "frost"),
    ).toBe(true);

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
    const hazard = stepGameplayLoop(
      { ...earthRmb.gameplay, enemies: [] },
      { x: 0, y: 0 },
      false,
      1 / 60,
    ).gameplay.groundHazards[0];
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

    // Tank branch: Ember Giant -> Cinder Titan -> Inferno Maw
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

  test("spawns 3 Evolution Gem orbs near the player at Lv. 10, 20, and 30 and clears them when accepted", () => {
    const origin = { x: -120, y: 4 };
    let state = createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1);
    state = ensureEvolutionGemOrbsSpawned(
      { ...state, level: 10, pendingEvolutionChoice: true },
      origin,
    );
    expect(state.evolutionGemPickups).toHaveLength(3);
    expect(state.evolutionGemPickups?.map((g) => g.affinity)).toEqual([
      "ember",
      "frost",
      "verdant",
    ]);
    for (const orb of state.evolutionGemPickups ?? []) {
      expect(
        Math.hypot(orb.point.x - origin.x, orb.point.y - origin.y),
      ).toBeLessThan(3);
      expect(orb.tier).toBe(1);
    }

    // Accepting one orb clears all 3 Tier-1 orbs
    state = selectEvolutionChoice(state, "frost", origin).gameplay;
    expect(state.evolutionGemPickups).toHaveLength(0);

    // Reaching Lv. 20 drops 3 Tier-2 branch orbs for Frost
    state = ensureEvolutionGemOrbsSpawned(
      { ...state, level: 20, pendingEvolutionChoice: true },
      origin,
    );
    expect(state.evolutionGemPickups).toHaveLength(3);
    expect(
      state.evolutionGemPickups?.every(
        (g) => g.tier === 2 && g.affinity === "frost" && Boolean(g.formId),
      ),
    ).toBe(true);
    const chosenTier2 = state.evolutionGemPickups?.[0]?.formId;
    state = selectEvolutionChoice(state, "frost", origin, chosenTier2).gameplay;
    expect(state.evolutionGemPickups).toHaveLength(0);

    // Reaching Lv. 30 drops 3 Tier-3 apex orbs for that Tier-2 parent
    state = ensureEvolutionGemOrbsSpawned(
      { ...state, level: 30, pendingEvolutionChoice: true },
      origin,
    );
    expect(state.evolutionGemPickups).toHaveLength(3);
    expect(
      state.evolutionGemPickups?.every(
        (g) => g.tier === 3 && Boolean(g.formId),
      ),
    ).toBe(true);
  });

  test("players can drag offered ability/movement into chosen slots or forgo both while keeping evolution stats", () => {
    const origin = { x: -120, y: 0 };
    let base = createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1);
    base = { ...base, level: 10, pendingEvolutionChoice: true };
    const beforeSlot0 = getEquippedAbilityInSlot(base, 0);
    const beforeSlot1 = getEquippedAbilityInSlot(base, 1);
    const beforeSlot2 = getEquippedAbilityInSlot(base, 2);
    const beforeSlot3 = getEquippedAbilityInSlot(base, 3);
    const beforeMove = getEquippedMovementAbility(base);

    // 1. Forgoing both ability & movement keeps current loadout intact while still evolving + granting stats
    const kept = selectEvolutionChoice(base, "ember", origin, null, {
      classAbilitySlot: null,
      equipMovement: false,
    });
    expect(kept.gameplay.affinityPath).toBe("ember");
    expect(kept.gameplay.evolutionTier).toBe(1);
    expect(kept.gameplay.stats.maxHealth).toBeGreaterThan(base.stats.maxHealth);
    expect(kept.gameplay.stats.defense).toBeGreaterThan(base.stats.defense);
    expect(kept.gameplay.stats.attackDamage).toBeGreaterThan(
      base.stats.attackDamage,
    );
    expect(getEquippedAbilityInSlot(kept.gameplay, 0)?.id).toBe(
      beforeSlot0?.id,
    );
    expect(getEquippedAbilityInSlot(kept.gameplay, 1)?.id).toBe(
      beforeSlot1?.id,
    );
    expect(getEquippedAbilityInSlot(kept.gameplay, 2)?.id).toBe(
      beforeSlot2?.id,
    );
    expect(getEquippedAbilityInSlot(kept.gameplay, 3)?.id).toBe(
      beforeSlot3?.id,
    );
    expect(getEquippedMovementAbility(kept.gameplay)?.id).toBe(beforeMove?.id);

    // 2. Dragging offered ability into an unlocked slot (LMB slot 0) and movement into SPACE equips both where dropped
    const equipped = selectEvolutionChoice(base, "frost", origin, null, {
      classAbilitySlot: 0,
      equipMovement: true,
    });
    expect(equipped.gameplay.affinityPath).toBe("frost");
    expect(getEquippedAbilityInSlot(equipped.gameplay, 0)?.id).toBe(
      "evo-class-frost-1",
    );
    expect(getEquippedAbilityInSlot(equipped.gameplay, 1)?.id).toBe(
      beforeSlot1?.id,
    );
    expect(getEquippedMovementAbility(equipped.gameplay)?.name).toContain(
      "Crystal Blink",
    );

    // 3. Attempting to place a Tier-1 offered ability into still-locked Q (slot 2) leaves Q empty
    const lockedAttempt = selectEvolutionChoice(base, "frost", origin, null, {
      classAbilitySlot: 2,
      equipMovement: false,
    });
    expect(getEquippedAbilityInSlot(lockedAttempt.gameplay, 2)).toBeUndefined();
  });

  test("EvolutionChoiceModal defaults both offered ability and movement to equipped with opt-out controls", () => {
    expect(getDefaultEvolutionLoadoutChoice(1, true)).toEqual({
      classAbilitySlot: 1,
      equipMovement: true,
    });
    expect(getDefaultEvolutionLoadoutChoice(2, true)).toEqual({
      classAbilitySlot: 2,
      equipMovement: true,
    });
    expect(getDefaultEvolutionLoadoutChoice(3, false)).toEqual({
      classAbilitySlot: 3,
      equipMovement: false,
    });

    const html = renderToStaticMarkup(
      createElement(EvolutionChoiceModal, {
        nextTier: 1,
        onSelect: () => {},
      }),
    );
    expect(html).toContain("Equipped → RMB");
    expect(html).toContain("Equipped → SPACE");
    expect(html).toContain("Click to revert and keep previous movement");
    expect(html).toContain("Keep Current");
  });

  test("every Tier-1 evolution grants meaningful stat upgrades beyond visuals", () => {
    for (const affinity of ["ember", "frost", "verdant"] as const) {
      const spec = getEvolutionTierSpec(affinity, 1);
      expect(spec.baseAttackMult).toBeGreaterThan(1);
      expect(spec.maxHealthBonus).toBeGreaterThan(0);
      expect(spec.defenseBonus).toBeGreaterThan(0);
    }
  });

  test("floor enemy XP reaches Lv. 10, Lv. 20, and Lv. 30 right before each boss fight", async () => {
    const { getXpForNextLevel } = await import("../logic/gameplayLoop");
    const { ENEMY_ARCHETYPES } = await import("../data/regionContent");

    const cumXpTo = (targetLevel: number): number => {
      let total = 0;
      for (let lv = 1; lv < targetLevel; lv += 1) {
        total += getXpForNextLevel(lv);
      }
      return total;
    };

    const g = createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1);
    const enemyXpOf = (e: (typeof g.enemies)[number]): number => {
      if (e.encounterRewardXp !== undefined) return e.encounterRewardXp;
      if (e.bossConstruct) return e.bossConstruct.stats.xpReward;
      if (e.construct) return e.construct.stats.xpReward;
      return ENEMY_ARCHETYPES[e.kind].xpReward;
    };

    const f1Enemies = g.enemies
      .filter((e) => !e.isBoss && e.position.x > -224 && e.position.x < -75)
      .reduce((sum, e) => sum + enemyXpOf(e), 0);
    const f1Boss = g.enemies
      .filter((e) => e.isBoss && e.position.x > -224 && e.position.x < -75)
      .reduce((sum, e) => sum + enemyXpOf(e), 0);

    const f2Enemies = g.enemies
      .filter((e) => !e.isBoss && e.position.x >= -75 && e.position.x < 75)
      .reduce((sum, e) => sum + enemyXpOf(e), 0);
    const f2Boss = g.enemies
      .filter((e) => e.isBoss && e.position.x >= -75 && e.position.x < 75)
      .reduce((sum, e) => sum + enemyXpOf(e), 0);

    const f3Enemies = g.enemies
      .filter((e) => !e.isBoss && e.position.x >= 75 && e.position.x < 228)
      .reduce((sum, e) => sum + enemyXpOf(e), 0);

    // Before Boss 1 (Mossroot Golem): hits Lv. 10 (2,250 XP)
    expect(f1Enemies).toBeGreaterThanOrEqual(cumXpTo(10));
    expect(f1Enemies).toBeLessThan(cumXpTo(11));

    // Before Boss 2 (Frostbound Monolith): hits Lv. 20 (9,500 XP)
    const beforeBoss2 = f1Enemies + f1Boss + f2Enemies;
    expect(beforeBoss2).toBeGreaterThanOrEqual(cumXpTo(20));
    expect(beforeBoss2).toBeLessThan(cumXpTo(21));

    // Before Boss 3 (Cinder Wyrm): hits Lv. 30 (21,750 XP)
    const beforeBoss3 = beforeBoss2 + f2Boss + f3Enemies;
    expect(beforeBoss3).toBeGreaterThanOrEqual(cumXpTo(30));
  });

  test("advanceToNextEvolutionMilestone jumps cleanly to Lv. 10 -> 20 -> 30 and spawns Evolution Gems", () => {
    const origin = { x: -120, y: 0 };
    let state = createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1);
    expect(state.level).toBe(1);

    const to10 = advanceToNextEvolutionMilestone(state, origin);
    expect(to10.targetLevel).toBe(10);
    expect(to10.gameplay.level).toBe(10);
    expect(to10.gameplay.pendingEvolutionChoice).toBe(true);
    expect(to10.gameplay.evolutionGemPickups).toHaveLength(3);
    expect(to10.gameplay.unspentStatPoints).toBe(18);

    // Pick Tier 1, then advance to Lv. 20
    state = selectEvolutionChoice(to10.gameplay, "ember", origin).gameplay;
    const to20 = advanceToNextEvolutionMilestone(state, origin);
    expect(to20.targetLevel).toBe(20);
    expect(to20.gameplay.level).toBe(20);
    expect(to20.gameplay.pendingEvolutionChoice).toBe(true);
    expect(to20.gameplay.evolutionGemPickups).toHaveLength(3);
    expect(
      to20.gameplay.evolutionGemPickups?.every(
        (g) => g.tier === 2 && g.affinity === "ember",
      ),
    ).toBe(true);

    // Pick Tier 2, then advance to Lv. 30
    const t2FormId = to20.gameplay.evolutionGemPickups?.[0]?.formId;
    state = selectEvolutionChoice(
      to20.gameplay,
      "ember",
      origin,
      t2FormId,
    ).gameplay;
    const to30 = advanceToNextEvolutionMilestone(state, origin);
    expect(to30.targetLevel).toBe(30);
    expect(to30.gameplay.level).toBe(30);
    expect(to30.gameplay.pendingEvolutionChoice).toBe(true);
    expect(to30.gameplay.evolutionGemPickups).toHaveLength(3);
    expect(to30.gameplay.evolutionGemPickups?.every((g) => g.tier === 3)).toBe(
      true,
    );

    // Pick Tier 3: orbs disappear immediately and stay gone across ticks and extra milestone calls
    const t3FormId = to30.gameplay.evolutionGemPickups?.[0]?.formId;
    state = selectEvolutionChoice(
      to30.gameplay,
      "ember",
      origin,
      t3FormId,
    ).gameplay;
    expect(state.evolutionTier).toBe(3);
    expect(state.pendingEvolutionChoice).toBe(false);
    expect(state.evolutionGemPickups).toHaveLength(0);

    const stepped = stepGameplayLoop(state, origin, false, 1 / 60).gameplay;
    expect(stepped.evolutionGemPickups).toHaveLength(0);
    expect(stepped.pendingEvolutionChoice).toBe(false);

    const afterMax = advanceToNextEvolutionMilestone(stepped, origin).gameplay;
    expect(afterMax.evolutionGemPickups).toHaveLength(0);
    expect(afterMax.pendingEvolutionChoice).toBe(false);

    // Any stale orbs left on a state without a valid pending evolution are swept on the next tick
    const withStaleOrbs = {
      ...stepped,
      evolutionGemPickups: to30.gameplay.evolutionGemPickups,
    };
    const swept = stepGameplayLoop(
      withStaleOrbs,
      origin,
      false,
      1 / 60,
    ).gameplay;
    expect(swept.evolutionGemPickups).toHaveLength(0);
  });

  test("getPreviousEvolutionTarget resolves every evolution and pending-gem state", () => {
    expect(getPreviousEvolutionTarget(1, 0)).toEqual({
      canRevert: false,
      targetLevel: 1,
      targetTier: 0,
    });
    expect(getPreviousEvolutionTarget(5, 0)).toEqual({
      canRevert: true,
      targetLevel: 1,
      targetTier: 0,
    });
    expect(getPreviousEvolutionTarget(10, 0)).toEqual({
      canRevert: true,
      targetLevel: 1,
      targetTier: 0,
    });
    expect(getPreviousEvolutionTarget(10, 1)).toEqual({
      canRevert: true,
      targetLevel: 1,
      targetTier: 0,
    });
    expect(getPreviousEvolutionTarget(20, 1)).toEqual({
      canRevert: true,
      targetLevel: 10,
      targetTier: 1,
    });
    expect(getPreviousEvolutionTarget(20, 2)).toEqual({
      canRevert: true,
      targetLevel: 10,
      targetTier: 1,
    });
    expect(getPreviousEvolutionTarget(30, 2)).toEqual({
      canRevert: true,
      targetLevel: 20,
      targetTier: 2,
    });
    expect(getPreviousEvolutionTarget(30, 3)).toEqual({
      canRevert: true,
      targetLevel: 20,
      targetTier: 2,
    });
  });

  test("revertToPreviousEvolutionMilestone steps 30 -> 20 -> 10 -> 1 without spawning gems", () => {
    const origin = { x: -120, y: 0 };
    let state = createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1);

    // Advance all the way to Tier 3 (Lv. 30)
    const to10 = advanceToNextEvolutionMilestone(state, origin);
    state = selectEvolutionChoice(to10.gameplay, "ember", origin).gameplay;
    const t1MoveId = getEquippedMovementAbility(state)?.id;

    const to20 = advanceToNextEvolutionMilestone(state, origin);
    const t2FormId = to20.gameplay.evolutionGemPickups?.[0]?.formId;
    state = selectEvolutionChoice(
      to20.gameplay,
      "ember",
      origin,
      t2FormId,
    ).gameplay;
    const t2MoveId = getEquippedMovementAbility(state)?.id;

    const to30 = advanceToNextEvolutionMilestone(state, origin);
    const t3FormId = to30.gameplay.evolutionGemPickups?.[0]?.formId;
    state = selectEvolutionChoice(
      to30.gameplay,
      "ember",
      origin,
      t3FormId,
    ).gameplay;
    expect(state.level).toBe(30);
    expect(state.evolutionTier).toBe(3);

    // Revert Tier 3 -> Tier 2 (Lv. 20, no gems, E slot cleared)
    const backTo20 = revertToPreviousEvolutionMilestone(state);
    expect(backTo20.targetLevel).toBe(20);
    expect(backTo20.targetTier).toBe(2);
    state = backTo20.gameplay;
    expect(state.level).toBe(20);
    expect(state.evolutionTier).toBe(2);
    expect(state.affinityPath).toBe("ember");
    expect(state.evolutionTier2FormId).toBe(t2FormId);
    expect(state.evolutionTier3FormId).toBeNull();
    expect(state.evolutionFormId).toBe(t2FormId);
    expect(state.pendingEvolutionChoice).toBe(false);
    expect(state.evolutionGemPickups).toHaveLength(0);
    expect(state.unspentStatPoints).toBe(38);
    expect(getEquippedAbilityInSlot(state, 3)).toBeUndefined();
    expect(getEquippedAbilityInSlot(state, 2)).toBeDefined();
    expect(getEquippedMovementAbility(state)?.id).toBe(t2MoveId);

    // Pending-gem undo: Lv. 30 with Tier 2 drops back to Lv. 20 Tier 2 and clears gems
    const pendingTo30 = advanceToNextEvolutionMilestone(state, origin).gameplay;
    expect(pendingTo30.evolutionGemPickups).toHaveLength(3);
    const clearedPending = revertToPreviousEvolutionMilestone(pendingTo30);
    expect(clearedPending.targetLevel).toBe(20);
    expect(clearedPending.targetTier).toBe(2);
    expect(clearedPending.gameplay.pendingEvolutionChoice).toBe(false);
    expect(clearedPending.gameplay.evolutionGemPickups).toHaveLength(0);

    // Revert Tier 2 -> Tier 1 (Lv. 10, no gems, Q slot cleared)
    const backTo10 = revertToPreviousEvolutionMilestone(state);
    expect(backTo10.targetLevel).toBe(10);
    expect(backTo10.targetTier).toBe(1);
    state = backTo10.gameplay;
    expect(state.level).toBe(10);
    expect(state.evolutionTier).toBe(1);
    expect(state.affinityPath).toBe("ember");
    expect(state.evolutionFormId).toBeNull();
    expect(state.evolutionTier2FormId).toBeNull();
    expect(state.pendingEvolutionChoice).toBe(false);
    expect(state.evolutionGemPickups).toHaveLength(0);
    expect(state.unspentStatPoints).toBe(18);
    expect(getEquippedAbilityInSlot(state, 2)).toBeUndefined();
    expect(getEquippedAbilityInSlot(state, 1)).toBeDefined();
    expect(getEquippedMovementAbility(state)?.id).toBe(t1MoveId);

    // Revert Tier 1 -> Base Tier 0 (Lv. 1, no gems, RMB cleared, default Dodge)
    const backTo1 = revertToPreviousEvolutionMilestone(state);
    expect(backTo1.targetLevel).toBe(1);
    expect(backTo1.targetTier).toBe(0);
    state = backTo1.gameplay;
    expect(state.level).toBe(1);
    expect(state.evolutionTier).toBe(0);
    expect(state.affinityPath).toBeNull();
    expect(state.evolutionFormId).toBeNull();
    expect(state.pendingEvolutionChoice).toBe(false);
    expect(state.evolutionGemPickups).toHaveLength(0);
    expect(state.unspentStatPoints).toBe(0);
    expect(getEquippedAbilityInSlot(state, 1)).toBeUndefined();
    expect(getEquippedMovementAbility(state)).toBeUndefined();

    // Advancing again after reverting spawns fresh Tier 1 gems cleanly
    const reAdvance = advanceToNextEvolutionMilestone(state, origin);
    expect(reAdvance.targetLevel).toBe(10);
    expect(reAdvance.gameplay.evolutionGemPickups).toHaveLength(3);
  });

  test("advanceToNextEvolutionMilestone refuses to jump Lv. 10 -> 20 or 20 -> 30 without picking the owed evolution", () => {
    const start = createInitialGameplayState();
    const lv10 = advanceToNextEvolutionMilestone(start, {
      x: 0,
      y: 0,
    }).gameplay;
    expect(lv10.level).toBe(10);
    expect(hasUnpickedEvolutionMilestone(lv10)).toBe(true);

    const blocked10 = advanceToNextEvolutionMilestone(lv10, {
      x: 0,
      y: 0,
    }).gameplay;
    expect(blocked10.level).toBe(10);
    expect(blocked10.pendingEvolutionChoice).toBe(true);
    expect(hasUnpickedEvolutionMilestone(blocked10)).toBe(true);

    const picked1 = selectEvolutionChoice(blocked10, "verdant", {
      x: 0,
      y: 0,
    }).gameplay;
    expect(hasUnpickedEvolutionMilestone(picked1)).toBe(false);
    const lv20 = advanceToNextEvolutionMilestone(picked1, {
      x: 0,
      y: 0,
    }).gameplay;
    expect(lv20.level).toBe(20);
    expect(hasUnpickedEvolutionMilestone(lv20)).toBe(true);

    const blocked20 = advanceToNextEvolutionMilestone(lv20, {
      x: 0,
      y: 0,
    }).gameplay;
    expect(blocked20.level).toBe(20);
    expect(blocked20.pendingEvolutionChoice).toBe(true);
  });
});
