import { describe, expect, test } from "bun:test";
import { REGION_ITEMS } from "../data/regionContent";
import {
  allocateStatPoint,
  allocateStatPoints,
  BOSS_DEATH_DURATION_SECONDS,
  BOSS_DEATH_HITSTOP_SECONDS,
  COMBAT_SHARD_KILL_MANA,
  computeDerivedStats,
  createInitialGameplayState,
  EMPTY_ALLOCATED_STATS,
  ENEMY_DEATH_DURATION_SECONDS,
  ENEMY_DEATH_HITSTOP_SECONDS,
  ENEMY_HIT_FLASH_SECONDS,
  grantDebugItem,
  INK_NOVA_MANA_COST,
  isRunControllable,
  PERFECT_DODGE_MANA_REFUND,
  PLAYER_HURT_FLASH_SECONDS,
  PLAYER_HURT_HITSTOP_SECONDS,
  previewStatAllocations,
  previewStatPoint,
  requestBasicAttack,
  resetComboOnDodge,
  STAT_POINTS_PER_LEVEL,
  selectEvolutionChoice,
  stepGameplayLoop,
  triggerBasicAttack,
  triggerInkNova,
} from "../logic/gameplayLoop";
import { nearbyGear, takeGear } from "../logic/weaponGems/loot";

describe("gameplayLoop", () => {
  test("previews match each upgrade with gear and Ember rounding", () => {
    const initial = createInitialGameplayState();
    const state = {
      ...initial,
      affinityPath: "ember" as const,
      collectedItems: Object.values(REGION_ITEMS),
      level: 3,
      unspentStatPoints: 1,
    };
    for (const key of [
      "health",
      "mana",
      "defense",
      "attack",
      "speed",
    ] as const) {
      const preview = previewStatPoint(state, key);
      expect(state.unspentStatPoints).toBe(1);
      expect(state.allocatedStats[key]).toBe(0);
      expect(allocateStatPoint(state, key).gameplay.stats).toEqual(
        preview.nextStats,
      );
    }
    expect(
      previewStatPoint({ ...state, collectedItems: [] }, "speed").nextStats
        .moveSpeed,
    ).toBeCloseTo(computeDerivedStats(3, [], "ember").moveSpeed + 0.35);

    // High-speed builds smoothly soft-cap at 7.2 u/s and hard-cap at 8.8 u/s
    const maxedSpeed = computeDerivedStats(
      30,
      Object.values(REGION_ITEMS),
      "frost",
      undefined,
      { attack: 0, defense: 0, health: 0, mana: 0, speed: 30 },
    );
    expect(maxedSpeed.moveSpeed).toBeLessThanOrEqual(8.8);
    expect(maxedSpeed.moveSpeed).toBeGreaterThan(7.2);
  });

  test("stages and commits batched stat allocations without allowing refund of confirmed stats", () => {
    const initial = createInitialGameplayState();
    const state = { ...initial, unspentStatPoints: 5 };
    const draft = {
      ...EMPTY_ALLOCATED_STATS,
      attack: 2,
      health: 2,
      mana: 1,
    };

    const preview = previewStatAllocations(state, draft);
    expect(preview.totalPending).toBe(5);
    expect(preview.healAmount).toBe(24);
    expect(preview.manaAmount).toBe(25);
    expect(state.unspentStatPoints).toBe(5);
    expect(state.allocatedStats).toEqual(EMPTY_ALLOCATED_STATS);

    const confirmed = allocateStatPoints(state, draft);
    expect(confirmed.gameplay.unspentStatPoints).toBe(0);
    expect(confirmed.gameplay.allocatedStats).toEqual(draft);
    expect(confirmed.gameplay.stats).toEqual(preview.nextStats);
    expect(confirmed.healAmount).toBe(24);
    expect(confirmed.manaAmount).toBe(25);

    // Rejects empty batches, overspending, and negative entries (no undo after confirm)
    expect(
      allocateStatPoints(confirmed.gameplay, EMPTY_ALLOCATED_STATS).gameplay,
    ).toBe(confirmed.gameplay);
    expect(
      allocateStatPoints(
        { ...confirmed.gameplay, unspentStatPoints: 1 },
        { ...EMPTY_ALLOCATED_STATS, attack: -1, health: 1 },
      ).gameplay.allocatedStats,
    ).toEqual(draft);
    expect(
      allocateStatPoints(
        { ...confirmed.gameplay, unspentStatPoints: 2 },
        { ...EMPTY_ALLOCATED_STATS, defense: 3 },
      ).gameplay.unspentStatPoints,
    ).toBe(2);
    expect(
      allocateStatPoints(
        { ...state, runStatus: "dead" },
        { ...EMPTY_ALLOCATED_STATS, attack: 1 },
      ).gameplay.unspentStatPoints,
    ).toBe(5);
  });

  test("scales base stats from level and scales boost strength off base stats", () => {
    const lv1Ember = computeDerivedStats(1, [], "ember");
    const lv3Ember = computeDerivedStats(3, [], "ember");
    expect(lv3Ember.base.baseAttack).toBeGreaterThan(lv1Ember.base.baseAttack);
    expect(lv3Ember.base.baseMaxHealth).toBeGreaterThan(
      lv1Ember.base.baseMaxHealth,
    );
    expect(lv3Ember.burnDamagePerSecond).toBeGreaterThan(
      lv1Ember.burnDamagePerSecond,
    );
    expect(lv3Ember.inkNovaDamage).toBeGreaterThan(lv1Ember.inkNovaDamage);

    // Items add fixed flat upgrades
    const rod = REGION_ITEMS["iron-rebar-blade"];
    const withRod = computeDerivedStats(1, rod ? [rod] : [], "ember");
    expect(withRod.attackDamage).toBe(lv1Ember.attackDamage + 7);
    expect(withRod.characterScale).toBe(1);
  });

  test("picks up fixed world items and applies their flat stat upgrades", () => {
    const initial = createInitialGameplayState();
    const firstItem = initial.itemPickups[0];
    expect(firstItem).toBeDefined();
    if (!firstItem) return;

    const result = stepGameplayLoop(initial, firstItem.point, false, 0.05);
    expect(result.events).toContain("pickup");
    expect(result.gameplay.collectedItems).toHaveLength(1);
    expect(result.gameplay.itemPickups).toHaveLength(
      initial.itemPickups.length - 1,
    );
    expect(result.gameplay.stats.attackDamage).toBe(
      initial.stats.attackDamage + firstItem.item.attackBonus,
    );
  });

  test("removes the Sanctum evolution gem at start while Evolution Altar boosts still apply choices when placed", () => {
    let state = createInitialGameplayState();
    // Origin Clearing no longer spawns a free Evolution Gem at the start of runs
    expect(
      state.boostPickups.find((b) => b.boost.kind === "evolution"),
    ).toBeUndefined();

    // Placing an Evolution Altar boost explicitly still opens the 1-of-3 choice cleanly
    const altarPoint = { x: -230, y: 2 };
    state = {
      ...state,
      boostPickups: [
        ...state.boostPickups,
        {
          boost: {
            color: "#eab308",
            description: "Choose an evolution",
            id: "wild-evolution",
            kind: "evolution",
            name: "Evolution Altar",
            shortTag: "Choose Evolution",
          },
          id: "test-evo-altar",
          point: altarPoint,
        },
      ],
    };

    state = stepGameplayLoop(state, altarPoint, false, 0.05).gameplay;
    expect(state.pendingEvolutionChoice).toBe(true);
    expect(state.affinityPath).toBeNull();

    // Choosing Verdant Warden applies its path, +25 Max HP, zero basic-attack leech, and clears pending choice
    const chosen = selectEvolutionChoice(state, "verdant", altarPoint);
    expect(chosen.gameplay.pendingEvolutionChoice).toBe(false);
    expect(chosen.gameplay.affinityPath).toBe("verdant");
    expect(chosen.healAmount).toBe(25);
    expect(chosen.gameplay.stats.maxHealth).toBe(state.stats.maxHealth + 25);
    expect(chosen.gameplay.stats.leechHealPerHit).toBe(0);
    expect(chosen.gameplay.stats.characterScale).toBeGreaterThan(1);
  });

  test("basic attack damages enemies, grants XP on kill, and levels up", () => {
    let state = createInitialGameplayState();
    const slime = state.enemies.find((e) => e.kind === "slime");
    expect(slime).toBeDefined();
    if (!slime) return;

    // Position player right next to the slime and follow it as punches knock it back
    let totalHealed = 0;
    for (let i = 0; i < 8; i += 1) {
      const target = state.enemies.find((e) => e.id === slime.id);
      if (!target) break;
      const playerPos = { x: target.position.x - 1, y: target.position.y };
      state = { ...state, attackCooldownSeconds: 0 };
      const atk = triggerBasicAttack(state, playerPos, { x: 1, y: 0 });
      state = atk.gameplay;
      totalHealed += atk.playerHealAmount;
    }

    expect(state.enemies.some((e) => e.id === slime.id)).toBe(false);
    expect(state.runStats.enemiesDefeated).toBe(1);
    expect(state.xp).toBeGreaterThan(0);

    // Defeat one more slime to cross the 50 XP Level-2 threshold
    const slime2 = state.enemies.find((e) => e.kind === "slime");
    expect(slime2).toBeDefined();
    if (!slime2) return;
    for (let i = 0; i < 8; i += 1) {
      const target = state.enemies.find((e) => e.id === slime2.id);
      if (!target) break;
      const pos2 = { x: target.position.x - 1, y: target.position.y };
      state = { ...state, attackCooldownSeconds: 0 };
      const atk = triggerBasicAttack(state, pos2, { x: 1, y: 0 });
      state = atk.gameplay;
      totalHealed += atk.playerHealAmount;
    }

    expect(state.level).toBeGreaterThanOrEqual(2);
    expect(state.stats.visualStage).toBeGreaterThanOrEqual(2);
    expect(state.unspentStatPoints).toBeGreaterThanOrEqual(
      STAT_POINTS_PER_LEVEL,
    );
    expect(totalHealed).toBeGreaterThan(0);

    // Allocating directly into Attack raises Attack Damage and scales Ink Nova
    const beforeAtk = state.stats.attackDamage;
    const beforeNova = state.stats.inkNovaDamage;
    const allocAtk = allocateStatPoint(state, "attack");
    expect(allocAtk.gameplay.unspentStatPoints).toBe(
      state.unspentStatPoints - 1,
    );
    expect(allocAtk.gameplay.stats.attackDamage).toBe(
      Math.round(beforeAtk + 2.5),
    );
    expect(allocAtk.gameplay.stats.inkNovaDamage).toBeGreaterThan(beforeNova);

    // Allocating directly into Health raises Max HP and heals immediately
    const allocHealth = allocateStatPoint(allocAtk.gameplay, "health");
    expect(allocHealth.healAmount).toBe(12);
    expect(allocHealth.gameplay.stats.maxHealth).toBe(
      allocAtk.gameplay.stats.maxHealth + 12,
    );

    // Allocating Mana, Defense, and Speed all produce immediate combat changes
    const withPoints = { ...allocHealth.gameplay, unspentStatPoints: 3 };
    const allocMana = allocateStatPoint(withPoints, "mana");
    expect(allocMana.manaAmount).toBe(25);
    expect(allocMana.gameplay.stats.maxMana).toBe(
      withPoints.stats.maxMana + 25,
    );
    expect(allocMana.gameplay.stats.manaRegenPerSecond).toBeGreaterThan(
      withPoints.stats.manaRegenPerSecond,
    );

    const allocDef = allocateStatPoint(allocMana.gameplay, "defense");
    expect(allocDef.gameplay.stats.defense).toBe(
      allocMana.gameplay.stats.defense + 2,
    );

    const allocSpeed = allocateStatPoint(allocDef.gameplay, "speed");
    expect(allocSpeed.gameplay.stats.moveSpeed).toBeGreaterThan(
      allocDef.gameplay.stats.moveSpeed,
    );
    expect(allocSpeed.gameplay.stats.attackCooldownMultiplier).toBeLessThan(1);
  });

  test("unlocks Ink Nova from its wild boost and spends mana to deal radial damage", () => {
    let state = createInitialGameplayState();
    const novaShrine = state.boostPickups.find(
      (b) => b.boost.abilityId === "ink-nova",
    );
    expect(novaShrine).toBeDefined();
    if (!novaShrine) return;

    // Cannot cast before unlocking
    const lockedAttempt = triggerInkNova(state, { x: 0, y: 0 }, 100);
    expect(lockedAttempt.manaSpent).toBe(0);

    // Walking onto the Ink Nova shrine does NOT auto-pick it up or auto-equip it
    state = stepGameplayLoop(state, novaShrine.point, false, 0.05).gameplay;
    expect(state.unlockedAbilities).not.toContain("ink-nova");
    expect(state.boostPickups.some((b) => b.id === novaShrine.id)).toBe(true);

    // Inspect via [G] (`nearbyGear`) and explicitly drag/equip onto LMB (slot 0)
    const finds = nearbyGear(state, novaShrine.point);
    const novaFind = finds.find((f) => f.id === novaShrine.id);
    expect(novaFind?.kind).toBe("ability");
    const equip = takeGear(state, novaShrine.point, novaShrine.id, {
      kind: "equip",
      slot: 0,
    });
    expect(equip.ok).toBe(true);
    state = equip.gameplay;
    expect(state.unlockedAbilities).toContain("ink-nova");
    expect(state.boostPickups.some((b) => b.id === novaShrine.id)).toBe(false);

    const slime = state.enemies.find((e) => e.kind === "slime");
    expect(slime).toBeDefined();
    if (!slime) return;

    const cast = triggerInkNova(state, slime.position, 100);
    expect(cast.manaSpent).toBe(INK_NOVA_MANA_COST);
    expect(cast.gameplay.novaCooldownSeconds).toBeGreaterThan(0);
    const updatedSlime = cast.gameplay.enemies.find((e) => e.id === slime.id);
    expect(updatedSlime ? updatedSlime.health : 0).toBeLessThan(slime.health);
    expect(cast.gameplay.activeEffects.at(-1)?.color).toBe("#a855f7");
    expect(cast.gameplay.activeEffects.at(-1)?.visualParticleSlot).toBe(
      "ink-nova-ring",
    );

    // Even on a Frost evolution, Ink Nova stays purple instead of turning into a blue frost ring
    const frostCast = triggerInkNova(
      { ...state, affinityPath: "frost", novaCooldownSeconds: 0 },
      slime.position,
      100,
    );
    expect(frostCast.gameplay.activeEffects.at(-1)?.color).toBe("#a855f7");
    expect(frostCast.gameplay.activeEffects.at(-1)?.visualParticleSlot).toBe(
      "ink-nova-ring",
    );
  });

  test("dodge i-frames negate incoming enemy slam damage", () => {
    const initial = createInitialGameplayState();
    const slime = initial.enemies.find((e) => e.kind === "slime");
    expect(slime).toBeDefined();
    if (!slime) return;

    const primedSlime = {
      ...slime,
      telegraphRemainingSeconds: 0.02,
      telegraphTarget: { ...slime.position },
    };
    const primedState = {
      ...initial,
      enemies: initial.enemies.map((e) =>
        e.id === slime.id ? primedSlime : e,
      ),
    };

    const dodged = stepGameplayLoop(primedState, slime.position, true, 0.05);
    expect(dodged.playerDamageTaken).toBe(0);
    expect(dodged.events).toContain("player-dodged");

    const hit = stepGameplayLoop(primedState, slime.position, false, 0.05);
    expect(hit.playerDamageTaken).toBeGreaterThan(0);
    expect(hit.events).toContain("player-hurt");
  });

  test("defeating the Astral Archon final boss transitions runStatus to victory while Act 1–3 bosses unseal gates", () => {
    const initial = createInitialGameplayState();
    const stage1Boss = initial.enemies.find(
      (e) => e.id === "boss-meadow-golem",
    );
    const stage3Boss = initial.enemies.find(
      (e) => e.id === "zone-boss-ember-wyrm",
    );
    const finalBoss = initial.enemies.find(
      (e) => e.id === "zone-boss-final-archon",
    );
    expect(stage1Boss).toBeDefined();
    expect(stage3Boss).toBeDefined();
    expect(finalBoss).toBeDefined();
    if (!stage1Boss || !stage3Boss || !finalBoss) return;

    // Defeating Act 1 boss unseals Gate 1 without ending the run
    const weakenedStage1 = {
      ...initial,
      enemies: initial.enemies.map((e) =>
        e.id === stage1Boss.id ? { ...e, health: 5 } : e,
      ),
    };
    const stage1Finish = triggerBasicAttack(
      weakenedStage1,
      { x: stage1Boss.position.x - 1, y: stage1Boss.position.y },
      { x: 1, y: 0 },
    );
    expect(stage1Finish.gameplay.runStatus).toBe("playing");
    expect(stage1Finish.gameplay.runStats.bossDefeated).toBe(false);
    expect(stage1Finish.gameplay.defeatedEncounterIds).toContain(
      "boss-meadow-golem",
    );

    // Defeating Act 3 boss (Cinder Wyrm) unseals the Astral Threshold without ending the run
    const weakenedStage3 = {
      ...initial,
      enemies: initial.enemies.map((e) =>
        e.id === stage3Boss.id ? { ...e, health: 5 } : e,
      ),
    };
    const stage3Finish = triggerBasicAttack(
      weakenedStage3,
      { x: stage3Boss.position.x - 1, y: stage3Boss.position.y },
      { x: 1, y: 0 },
    );
    expect(stage3Finish.gameplay.runStatus).toBe("playing");
    expect(stage3Finish.gameplay.runStats.bossDefeated).toBe(false);
    expect(stage3Finish.gameplay.defeatedEncounterIds).toContain(
      "boss-ember-wyrm",
    );

    // Defeating Pinnacle Final Boss (Astral Archon, after Rebirth Bar triggers) transitions runStatus to victory
    const weakened = {
      ...initial,
      enemies: initial.enemies.map((e) =>
        e.id === finalBoss.id
          ? {
              ...e,
              bossActivated: true,
              bossRuntime: e.bossRuntime
                ? { ...e.bossRuntime, rebirthTriggered: true }
                : undefined,
              health: 5,
            }
          : e,
      ),
    };
    const finish = triggerBasicAttack(
      weakened,
      { x: finalBoss.position.x - 1, y: finalBoss.position.y },
      { x: 1, y: 0 },
    );
    expect(finish.gameplay.runStatus).toBe("victory");
    expect(finish.gameplay.runStats.bossDefeated).toBe(true);
    expect(finish.events).toContain("boss-defeated");
    expect(finish.gameplay.dyingEnemies).toHaveLength(1);
    expect(finish.gameplay.dyingEnemies[0]?.durationSeconds).toBe(
      BOSS_DEATH_DURATION_SECONDS,
    );
    expect(finish.gameplay.hitStopSeconds).toBe(BOSS_DEATH_HITSTOP_SECONDS);
    expect(
      finish.gameplay.activeEffects.some((fx) => fx.kind === "death"),
    ).toBe(true);

    // After winning ("Keep Wandering"), attacks and Ink Nova remain usable for free-roam testing
    const postVictoryState = {
      ...finish.gameplay,
      attackCooldownSeconds: 0,
      hitStopSeconds: 0,
      unlockedAbilities: ["ink-nova" as const],
    };
    const freeRoamPunch = requestBasicAttack(
      postVictoryState,
      { x: 0, y: 0 },
      { x: 1, y: 0 },
    );
    expect(freeRoamPunch.events).toContain("attack");
    const freeRoamNova = triggerInkNova(postVictoryState, { x: 0, y: 0 }, 100);
    expect(freeRoamNova.events).toContain("nova");

    // Buffered basic attacks still fire after victory in solo free-roam
    const bufferedPostVictory = {
      ...postVictoryState,
      attackBufferSeconds: 0.15,
      attackCooldownSeconds: 0.01,
      bufferedAttackAim: { x: 1, y: 0 },
    };
    const bufferedStep = stepGameplayLoop(
      bufferedPostVictory,
      { x: 0, y: 0 },
      false,
      0.02,
    );
    expect(bufferedStep.events).toContain("attack");
    expect(bufferedStep.gameplay.runStatus).toBe("victory");
  });

  test("isRunControllable keeps solo victory playable while keeping online victory terminal", () => {
    expect(isRunControllable("playing", false)).toBe(true);
    expect(isRunControllable("victory", false)).toBe(true);
    expect(isRunControllable("downed", false)).toBe(false);
    expect(isRunControllable("dead", false)).toBe(false);

    expect(isRunControllable("playing", true)).toBe(true);
    expect(isRunControllable("victory", true)).toBe(false);
    expect(isRunControllable("downed", true)).toBe(false);
    expect(isRunControllable("dead", true)).toBe(false);
  });

  test("regular enemy kill triggers hit-stop, knockback slide, death burst, and cleanup", () => {
    const initial = createInitialGameplayState();
    const slime = initial.enemies.find((e) => e.kind === "slime");
    expect(slime).toBeDefined();
    if (!slime) return;

    const weakened = {
      ...initial,
      enemies: initial.enemies.map((e) =>
        e.id === slime.id ? { ...e, health: 1 } : e,
      ),
    };
    const kill = triggerBasicAttack(
      weakened,
      { x: slime.position.x - 1, y: slime.position.y },
      { x: 1, y: 0 },
    );
    const dying = kill.gameplay.dyingEnemies[0];
    expect(dying).toBeDefined();
    if (!dying) return;
    expect(dying.durationSeconds).toBe(ENEMY_DEATH_DURATION_SECONDS);
    expect(kill.gameplay.hitStopSeconds).toBe(ENEMY_DEATH_HITSTOP_SECONDS);
    expect(kill.gameplay.screenShakeSeconds).toBeGreaterThan(0);
    expect(kill.gameplay.activeEffects.some((fx) => fx.kind === "death")).toBe(
      true,
    );

    // During hit-stop the dying enemy holds its impact frame
    const duringFreeze = stepGameplayLoop(
      kill.gameplay,
      { x: slime.position.x - 1, y: slime.position.y },
      false,
      0.04,
    );
    expect(duringFreeze.gameplay.hitStopSeconds).toBeGreaterThan(0);
    expect(duringFreeze.gameplay.dyingEnemies[0]?.position.x).toBe(
      dying.position.x,
    );

    // Once hit-stop ends the dying enemy slides away in the knockback direction
    let state = stepGameplayLoop(
      duringFreeze.gameplay,
      { x: slime.position.x - 1, y: slime.position.y },
      false,
      0.05,
    ).gameplay;
    state = stepGameplayLoop(
      state,
      { x: slime.position.x - 1, y: slime.position.y },
      false,
      0.08,
    ).gameplay;
    expect(state.dyingEnemies[0]?.position.x).toBeGreaterThan(dying.position.x);

    // Advancing past the death duration clears the corpse record cleanly
    for (let i = 0; i < 12; i += 1) {
      state = stepGameplayLoop(
        state,
        { x: slime.position.x - 1, y: slime.position.y },
        false,
        0.08,
      ).gameplay;
    }
    expect(state.dyingEnemies).toHaveLength(0);
  });

  test("burn DoT kill also spawns a dying enemy record and death effect", () => {
    const initial = createInitialGameplayState();
    const slime = initial.enemies.find((e) => e.kind === "slime");
    expect(slime).toBeDefined();
    if (!slime) return;

    const burningState = {
      ...initial,
      affinityPath: "ember" as const,
      enemies: initial.enemies.map((e) =>
        e.id === slime.id
          ? {
              ...e,
              burnRemainingSeconds: 2,
              burnTickAccumulator: 0.48,
              health: 1,
            }
          : e,
      ),
      stats: computeDerivedStats(1, [], "ember"),
    };

    const result = stepGameplayLoop(burningState, { x: 0, y: 0 }, false, 0.05);
    expect(result.events).toContain("enemy-killed");
    expect(result.gameplay.dyingEnemies).toHaveLength(1);
    expect(result.gameplay.dyingEnemies[0]?.kind).toBe("slime");
    expect(
      result.gameplay.activeEffects.some((fx) => fx.kind === "death"),
    ).toBe(true);
  });

  test("chains 3-hit combo, buffers early swings, cancels into Dash-Strike, and skips hitstop on whiff", () => {
    let state = createInitialGameplayState();

    // Whiffing in open space triggers 0ms hitstop so air swings feel brisk
    const whiff1 = requestBasicAttack(state, { x: 0, y: 0 }, { x: 1, y: 0 });
    expect(whiff1.gameplay.hitStopSeconds).toBe(0);
    expect(whiff1.lungeDistance).toBeGreaterThan(0);
    expect(whiff1.gameplay.comboStep).toBe(2);

    // Pressing attack slightly before cooldown finishes buffers the input
    const almostReady = { ...whiff1.gameplay, attackCooldownSeconds: 0.04 };
    const buffered = requestBasicAttack(
      almostReady,
      { x: 0, y: 0 },
      { x: 1, y: 0 },
    );
    expect(buffered.events).toHaveLength(0);
    expect(buffered.gameplay.attackBufferSeconds).toBeGreaterThan(0);

    // Stepping past the remaining 0.04s cooldown fires combo hit 2 automatically!
    const autoSwing2 = stepGameplayLoop(
      buffered.gameplay,
      { x: 0, y: 0 },
      false,
      0.05,
    );
    expect(autoSwing2.events).toContain("attack");
    expect(autoSwing2.gameplay.comboStep).toBe(3);
    expect(autoSwing2.lungeDistance).toBeGreaterThan(0);

    // Third swing within combo window unleashes the heavier Combo Finisher
    const readyForFinisher = {
      ...autoSwing2.gameplay,
      attackCooldownSeconds: 0,
    };
    const finisher = requestBasicAttack(
      readyForFinisher,
      { x: 0, y: 0 },
      { x: 1, y: 0 },
    );
    expect(finisher.events).toContain("combo-finisher");
    expect(finisher.gameplay.comboStep).toBe(1);

    // Dodging cancels attack recovery cooldown immediately; attacking late-dodge fires Dash-Strike
    state = resetComboOnDodge(finisher.gameplay);
    expect(state.attackCooldownSeconds).toBe(0);

    const slime = state.enemies.find((e) => e.kind === "slime");
    expect(slime).toBeDefined();
    if (!slime) return;

    const dashStrike = requestBasicAttack(
      state,
      { x: slime.position.x - 1.2, y: slime.position.y },
      { x: 1, y: 0 },
      (p) => p,
      { dodgeRemainingSeconds: 0.1, isDodging: true },
    );
    expect(dashStrike.cancelledDodge).toBe(true);
    expect(dashStrike.events).toContain("dash-strike");
    expect(dashStrike.gameplay.hitStopSeconds).toBeGreaterThan(0);
    expect(
      dashStrike.gameplay.activeEffects.some((fx) => fx.kind === "hit-spark"),
    ).toBe(true);
    const struckSlime = dashStrike.gameplay.enemies.find(
      (e) => e.id === slime.id,
    );
    expect(struckSlime?.hitFlashSeconds).toBe(ENEMY_HIT_FLASH_SECONDS);
    expect(struckSlime?.hitRecoilDir.x).toBeGreaterThan(0.5);
  });

  test("enemy hits on the player trigger red hurt flash, impact burst, hit-stop, and camera shake", () => {
    const initial = createInitialGameplayState();
    const slime = initial.enemies.find((e) => e.kind === "slime");
    expect(slime).toBeDefined();
    if (!slime) return;

    const primedState = {
      ...initial,
      enemies: initial.enemies.map((e) =>
        e.id === slime.id
          ? {
              ...e,
              telegraphRemainingSeconds: 0.02,
              telegraphTarget: {
                x: slime.position.x + 0.5,
                y: slime.position.y,
              },
            }
          : e,
      ),
    };

    const hit = stepGameplayLoop(
      primedState,
      { x: slime.position.x + 0.5, y: slime.position.y },
      false,
      0.05,
    );
    expect(hit.events).toContain("player-hurt");
    expect(hit.gameplay.playerHurtFlashSeconds).toBe(PLAYER_HURT_FLASH_SECONDS);
    expect(hit.gameplay.playerHurtDir.x).toBeGreaterThan(0.5);
    expect(hit.gameplay.hitStopSeconds).toBe(PLAYER_HURT_HITSTOP_SECONDS);
    expect(hit.gameplay.screenShakeSeconds).toBeGreaterThan(0);
    expect(
      hit.gameplay.activeEffects.some((fx) => fx.kind === "player-hit"),
    ).toBe(true);
    expect(
      hit.gameplay.floatingTexts.some((ft) => ft.emphasis === "player-hurt"),
    ).toBe(true);

    // Hurt flash decays smoothly even during hit-stop
    const decayed = stepGameplayLoop(
      hit.gameplay,
      { x: slime.position.x + 0.5, y: slime.position.y },
      false,
      0.03,
    );
    expect(decayed.gameplay.playerHurtFlashSeconds).toBeLessThan(
      PLAYER_HURT_FLASH_SECONDS,
    );
  });

  test("foraging heals and grants XP, idle enemies patrol, and Alpha predator grants a bonus stat point", () => {
    const initial = createInitialGameplayState();
    const forage = initial.foragePickups.find((f) => f.id === "forage-earth-1");
    expect(forage).toBeDefined();
    if (!forage) return;

    // 1. Stepping onto a Mossberry cluster heals and awards safe forage XP (60 XP -> Lv. 2 + 10 XP)
    const foraged = stepGameplayLoop(initial, forage.point, false, 0.08);
    expect(foraged.playerHealAmount).toBeGreaterThanOrEqual(forage.healAmount);
    expect(foraged.gameplay.level).toBe(2);
    expect(foraged.gameplay.xp).toBe(10);

    // 1b. Stepping onto a Healing Fountain restores full HP and Mana
    const fountain = initial.foragePickups.find((f) => f.kind === "fountain");
    expect(fountain).toBeDefined();
    if (fountain) {
      const healed = stepGameplayLoop(initial, fountain.point, false, 0.08);
      expect(healed.playerHealAmount).toBeGreaterThanOrEqual(
        fountain.healAmount,
      );
      expect(healed.playerManaRefund ?? 0).toBeGreaterThanOrEqual(
        fountain.manaAmount ?? 0,
      );
    }
    expect(foraged.gameplay.foragePickups).toHaveLength(
      initial.foragePickups.length - 1,
    );

    // 2. Distant enemies gently patrol around their curated home territory
    const slimeBefore = initial.enemies.find((e) => e.id === "slime-1");
    const slimeAfter = foraged.gameplay.enemies.find((e) => e.id === "slime-1");
    expect(slimeBefore).toBeDefined();
    expect(slimeAfter).toBeDefined();
    if (slimeBefore && slimeAfter) {
      expect(
        Math.hypot(
          slimeAfter.position.x - slimeBefore.position.x,
          slimeAfter.position.y - slimeBefore.position.y,
        ),
      ).toBeGreaterThan(0);
    }

    // 3. Slaying the curated Alpha creature awards double XP + 1 bonus stat point
    const alpha = initial.enemies.find((e) => e.isAlpha);
    expect(alpha).toBeDefined();
    if (!alpha) return;
    const weakenedAlpha = {
      ...initial,
      enemies: initial.enemies.map((e) =>
        e.id === alpha.id ? { ...e, health: 1 } : e,
      ),
    };
    const slain = triggerBasicAttack(
      weakenedAlpha,
      { x: alpha.position.x - 1, y: alpha.position.y },
      { x: 1, y: 0 },
    );
    expect(slain.gameplay.unspentStatPoints).toBeGreaterThanOrEqual(3);
  });

  test("basic punch concentrates strictly along the aimed cursor vector instead of a wide arc", () => {
    const initial = createInitialGameplayState();
    const baseSlime = initial.enemies.find((e) => e.kind === "slime");
    expect(baseSlime).toBeDefined();
    if (!baseSlime) return;

    const twoTargets = {
      ...initial,
      enemies: [
        { ...baseSlime, id: "front-target", position: { x: 1.4, y: 0 } },
        { ...baseSlime, id: "side-target", position: { x: 1.1, y: 1.35 } },
      ],
    };

    const punch = triggerBasicAttack(
      twoTargets,
      { x: 0, y: 0 },
      { x: 1, y: 0 },
    );
    const front = punch.gameplay.enemies.find((e) => e.id === "front-target");
    const side = punch.gameplay.enemies.find((e) => e.id === "side-target");
    expect(front?.health).toBeLessThan(baseSlime.maxHealth);
    expect(side?.health).toBe(baseSlime.maxHealth);
  });

  test("Perfect Dodge refunds mana, empowers the next melee strike (+35%), and consumes empower on hit", () => {
    const initial = createInitialGameplayState();
    const slime = initial.enemies.find((e) => e.kind === "slime");
    expect(slime).toBeDefined();
    if (!slime) return;

    const aboutToSlam = {
      ...initial,
      enemies: initial.enemies.map((e) =>
        e.id === slime.id
          ? {
              ...e,
              telegraphRemainingSeconds: 0.05,
              telegraphTarget: { ...e.position },
            }
          : e,
      ),
    };

    const dodged = stepGameplayLoop(
      aboutToSlam,
      { x: slime.position.x + 0.8, y: slime.position.y },
      true,
      0.1,
    );
    expect(dodged.playerDamageTaken).toBe(0);
    expect(dodged.events).toContain("player-dodged");
    expect(dodged.playerManaRefund).toBeGreaterThanOrEqual(
      PERFECT_DODGE_MANA_REFUND,
    );
    expect(dodged.gameplay.perfectDodgeEmpowerSeconds ?? 0).toBeGreaterThan(0);

    // Compare empowered strike damage vs normal strike damage
    const targetPos = { x: slime.position.x - 1, y: slime.position.y };

    const normalHit = triggerBasicAttack(
      initial,
      targetPos,
      { x: 1, y: 0 },
      (p) => p,
      { rng: () => 0.99 },
    );
    const empoweredHit = triggerBasicAttack(
      { ...initial, perfectDodgeEmpowerSeconds: 2.0 },
      targetPos,
      { x: 1, y: 0 },
      (p) => p,
      { rng: () => 0.99 },
    );
    const normalRemaining =
      normalHit.gameplay.enemies.find((e) => e.id === slime.id)?.health ?? 0;
    const empoweredRemaining =
      empoweredHit.gameplay.enemies.find((e) => e.id === slime.id)?.health ?? 0;
    expect(empoweredRemaining).toBeLessThan(normalRemaining);
    expect(empoweredHit.gameplay.perfectDodgeEmpowerSeconds).toBe(0);
    expect(
      empoweredHit.gameplay.floatingTexts.some(
        (t) => t.text === "FATED STRIKE!",
      ),
    ).toBe(true);
  });

  test("dodging mid-combo preserves combo step so Hit 1 -> Hit 2 -> Dodge -> Finisher flows", () => {
    const initial = createInitialGameplayState();
    const hit1 = triggerBasicAttack(initial, { x: 0, y: 0 }, { x: 1, y: 0 });
    expect(hit1.gameplay.comboStep).toBe(2);

    const hit2 = triggerBasicAttack(
      { ...hit1.gameplay, attackCooldownSeconds: 0 },
      { x: 0, y: 0 },
      { x: 1, y: 0 },
    );
    expect(hit2.gameplay.comboStep).toBe(3);

    const afterDodge = resetComboOnDodge(hit2.gameplay);
    expect(afterDodge.attackCooldownSeconds).toBe(0);
    expect(afterDodge.comboStep).toBe(3);
    expect(afterDodge.comboResetSeconds).toBeGreaterThan(0);

    const finisher = triggerBasicAttack(
      afterDodge,
      { x: 0, y: 0 },
      { x: 1, y: 0 },
    );
    expect(finisher.events).toContain("combo-finisher");
  });

  test("non-lethal punches (including finishers) do not knock out shards or grant XP", () => {
    const initial = createInitialGameplayState();
    const slime = initial.enemies.find((e) => e.kind === "slime");
    expect(slime).toBeDefined();
    if (!slime) return;

    let state = {
      ...initial,
      enemies: initial.enemies.map((e) =>
        e.id === slime.id ? { ...e, health: 1000, maxHealth: 1000 } : e,
      ),
    };
    const startXp = state.xp;
    const startLevel = state.level;

    for (let i = 0; i < 3; i += 1) {
      const target = state.enemies.find((e) => e.id === slime.id);
      expect(target).toBeDefined();
      if (!target) return;
      const hit = triggerBasicAttack(
        { ...state, attackCooldownSeconds: 0 },
        { x: target.position.x - 1, y: target.position.y },
        { x: 1, y: 0 },
      );
      state = hit.gameplay;
      expect((state.combatShards ?? []).length).toBe(0);
      expect(state.xp).toBe(startXp);
      expect(state.level).toBe(startLevel);
    }
  });

  test("killing an enemy bursts Ink Shards that magnetically pull into the player and refill mana", () => {
    const initial = createInitialGameplayState();
    const slime = initial.enemies.find((e) => e.kind === "slime");
    expect(slime).toBeDefined();
    if (!slime) return;

    const weakened = {
      ...initial,
      enemies: initial.enemies.map((e) =>
        e.id === slime.id ? { ...e, health: 1 } : e,
      ),
    };
    const kill = triggerBasicAttack(
      weakened,
      { x: slime.position.x - 1, y: slime.position.y },
      { x: 1, y: 0 },
    );
    expect((kill.gameplay.combatShards ?? []).length).toBeGreaterThanOrEqual(2);

    // Step with the player standing near the shards so magnetic pull collects them
    let state = { ...kill.gameplay, hitStopSeconds: 0 };
    let totalCollectedMana = 0;
    let sawPickupEvent = false;
    for (let i = 0; i < 12; i += 1) {
      const stepped = stepGameplayLoop(state, slime.position, false, 0.1);
      state = stepped.gameplay;
      totalCollectedMana += stepped.playerManaRefund ?? 0;
      if (stepped.events.includes("pickup")) sawPickupEvent = true;
    }

    expect(sawPickupEvent).toBe(true);
    expect(totalCollectedMana).toBeGreaterThanOrEqual(
      COMBAT_SHARD_KILL_MANA * 2,
    );
    expect((state.combatShards ?? []).length).toBe(0);
  });

  test("preserves Worldtree characterScale when picking up Ironbark Rod or granting relics", () => {
    const rod = REGION_ITEMS["ironbark-rod"];
    if (!rod) throw new Error("Missing ironbark-rod fixture");
    const base = createInitialGameplayState();
    const tier1 = selectEvolutionChoice(
      { ...base, level: 10, pendingEvolutionChoice: true },
      "verdant",
    ).gameplay;
    const tier2 = selectEvolutionChoice(
      { ...tier1, level: 20, pendingEvolutionChoice: true },
      "verdant",
      { x: 0, y: 0 },
      "verdant-elder",
    ).gameplay;
    const worldtree = selectEvolutionChoice(
      { ...tier2, level: 30, pendingEvolutionChoice: true },
      "verdant",
      { x: 0, y: 0 },
      "verdant-worldtree",
    ).gameplay;

    const expectedScale = worldtree.stats.characterScale;
    expect(expectedScale).toBeGreaterThan(1.5);

    const pickupState = {
      ...worldtree,
      itemPickups: [
        {
          hidden: false,
          id: "test-ironbark-rod",
          item: rod,
          point: { x: 0, y: 0 },
        },
      ],
    };
    const pickedUp = stepGameplayLoop(
      pickupState,
      { x: 0, y: 0 },
      false,
      1 / 60,
    ).gameplay;
    expect(pickedUp.collectedItems.some((item) => item.id === rod.id)).toBe(
      true,
    );
    expect(pickedUp.stats.characterScale).toBe(expectedScale);

    const granted = grantDebugItem(worldtree, rod).gameplay;
    expect(granted.stats.characterScale).toBe(expectedScale);
  });
});
