import { describe, expect, test } from "bun:test";
import {
  ABILITY_CATALOG,
  getOrbitShieldPositions,
  getTempBuffBonuses,
  isPointInsideShieldArc,
} from "../logic/abilities";
import {
  AURA_CATALOG,
  computeAuraPlayerBonuses,
  stepAuras,
} from "../logic/auras";
import { COOLDOWN_LOOP_CATALOG } from "../logic/cooldownLoops";
import {
  activateAura,
  addAuraModifiers,
  addCooldownRefundRule,
  addPassive,
  addRangedModifiers,
  applyCooldownRefundsForEvent,
  castEquippedAbility,
  createInitialGameplayState,
  equipAbility,
  spawnDebugEnemy,
  stepGameplayLoop,
  summonCompanion,
  triggerBasicAttack,
  triggerRangedAttack,
} from "../logic/gameplayLoop";
import { PASSIVE_CATALOG } from "../logic/passives";
import {
  createInitialPowerLabRuntime,
  createSeededRng,
  draftToPowerRecipe,
  executeRecipeCast,
} from "../logic/powerLab";
import {
  BASE_RANGED_ATTACK_SPEC,
  composeRangedSpec,
  RANGED_MODIFIER_PRESETS,
  recallPlayerProjectiles,
  spawnRangedProjectiles,
  stepPlayerProjectiles,
} from "../logic/rangedProjectiles";
import { createDefaultSandboxDraft } from "../logic/sandboxBuilder";
import { collectPlayerStatusBadges } from "../logic/statusIndicators";

describe("combatFoundations", () => {
  test("1. mark & detonate abilities stack marks on enemies and pop them for scaling burst + heal", () => {
    let state = createInitialGameplayState();
    const boss = state.enemies.find((e) => e.isBoss);
    expect(boss).toBeDefined();
    if (!boss) return;
    state = {
      ...state,
      enemies: state.enemies.map((e) =>
        e.id === boss.id ? { ...e, bossActivated: true } : e,
      ),
    };

    state = equipAbility(state, ABILITY_CATALOG["ink-brand"]);
    state = equipAbility(state, ABILITY_CATALOG["crimson-detonate"]);

    const playerPos = { x: boss.position.x - 1.5, y: boss.position.y };
    // Cast Ink Brand twice (2 charges) -> 4 stacks of ink-mark
    let cast = castEquippedAbility(state, 0, playerPos, { x: 1, y: 0 }, 100);
    state = cast.gameplay;
    cast = castEquippedAbility(state, 0, playerPos, { x: 1, y: 0 }, 100);
    state = cast.gameplay;

    const markedBoss = state.enemies.find((e) => e.id === boss.id);
    expect(markedBoss?.marks[0]?.stacks).toBe(4);
    const hpBeforeDetonate = markedBoss?.health ?? 0;

    // Detonate all 4 stacks with Crimson Detonate -> heavy burst + 16 HP heal + marks cleared
    const det = castEquippedAbility(state, 1, playerPos, { x: 1, y: 0 }, 100);
    expect(det.events).toContain("mark-detonated");
    expect(det.playerHealAmount).toBeGreaterThanOrEqual(16);
    const afterBoss = det.gameplay.enemies.find((e) => e.id === boss.id);
    expect(afterBoss?.marks).toHaveLength(0);
    expect(afterBoss?.health ?? 0).toBeLessThan(hpBeforeDetonate - 35);
  });

  test("2. auras slow & burn enemies, buff companions & player, and scale with size/tick modifiers", () => {
    let state = createInitialGameplayState();
    const slime = state.enemies.find((e) => e.kind === "slime");
    expect(slime).toBeDefined();
    if (!slime) return;

    const playerPos = { x: slime.position.x - 1.8, y: slime.position.y };
    state = summonCompanion(state, "meadow-pup", playerPos);
    state = activateAura(state, "frost-veil-aura");
    state = activateAura(state, "pack-banner-aura");
    state = activateAura(state, "sanctuary-aura");

    const baseRadius = state.activeAuras[0]?.radius ?? 0;
    state = addAuraModifiers(state, [
      { kind: "size", multiplier: 1.5 },
      { kind: "tick-speed", multiplier: 2.0 },
    ]);
    expect(state.activeAuras[0]?.radius ?? 0).toBeGreaterThan(baseRadius);

    const playerBonuses = computeAuraPlayerBonuses(state.activeAuras);
    expect(playerBonuses.speedBonus).toBeGreaterThan(0);
    expect(playerBonuses.defenseBonus).toBeGreaterThan(0);

    // Step enough time for auras to pulse -> slime chilled/damaged, player healed, companion hasted
    let totalHeal = 0;
    for (let i = 0; i < 10; i += 1) {
      const step = stepGameplayLoop(state, playerPos, false, 0.1);
      state = step.gameplay;
      totalHeal += step.playerHealAmount;
    }
    expect(totalHeal).toBeGreaterThan(0);
    const chilledSlime = state.enemies.find((e) => e.id === slime.id);
    expect(chilledSlime?.chillRemainingSeconds ?? 0).toBeGreaterThan(0);
    expect(state.companions[0]?.buffs.some((b) => b.kind === "haste")).toBe(
      true,
    );
  });

  test("3. defensive abilities reflect projectiles, heal + regen, fortify DR, and parry with mana refund", () => {
    // 3a. Mirror Ward reflects enemy projectiles back as homing player projectiles
    let state = createInitialGameplayState();
    state = equipAbility(state, ABILITY_CATALOG["mirror-ward"]);
    state = castEquippedAbility(
      state,
      0,
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      100,
    ).gameplay;
    state = {
      ...state,
      projectiles: [
        {
          color: "#c2410c",
          damage: 16,
          id: "enemy-dart-1",
          position: { x: 0.2, y: 0 },
          radius: 0.24,
          remainingSeconds: 1.2,
          velocity: { x: -6, y: 0 },
        },
      ],
    };
    const reflected = stepGameplayLoop(state, { x: 0, y: 0 }, false, 0.05);
    expect(reflected.playerDamageTaken).toBe(0);
    expect(reflected.events).toContain("player-reflected");
    expect(reflected.gameplay.playerProjectiles).toHaveLength(1);
    expect(reflected.gameplay.playerProjectiles[0]?.damage).toBe(24);

    // 3b. Mending Bloom grants instant heal + regen HoT
    let healState = equipAbility(
      createInitialGameplayState(),
      ABILITY_CATALOG["mending-bloom"],
    );
    const bloom = castEquippedAbility(
      healState,
      0,
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      100,
    );
    expect(bloom.playerHealAmount).toBe(30); // 18 + 12% of 100
    healState = bloom.gameplay;
    const regenStep = stepGameplayLoop(healState, { x: 0, y: 0 }, false, 0.1);
    expect(regenStep.playerHealAmount).toBeGreaterThan(0);

    // 3c. Riposte Guard parries incoming hit, counters, and refunds 20 MP
    let parryState = equipAbility(
      createInitialGameplayState(),
      ABILITY_CATALOG["riposte-guard"],
    );
    parryState = castEquippedAbility(
      parryState,
      0,
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      100,
    ).gameplay;
    parryState = {
      ...parryState,
      projectiles: [
        {
          color: "#c2410c",
          damage: 20,
          id: "parry-dart",
          position: { x: 0.15, y: 0 },
          radius: 0.24,
          remainingSeconds: 1,
          velocity: { x: -5, y: 0 },
        },
      ],
    };
    const parried = stepGameplayLoop(parryState, { x: 0, y: 0 }, false, 0.05);
    expect(parried.playerDamageTaken).toBe(0);
    expect(parried.events).toContain("player-parried");
    expect(parried.playerManaRefund).toBe(20);
  });

  test("4. passives boost crit, status-conditional damage, first-strike, and lifesteal on hits", () => {
    let baseState = createInitialGameplayState();
    const boss = baseState.enemies.find((e) => e.isBoss);
    expect(boss).toBeDefined();
    if (!boss) return;
    baseState = {
      ...baseState,
      enemies: baseState.enemies.map((e) =>
        e.id === boss.id ? { ...e, bossActivated: true } : e,
      ),
    };

    const pos = { x: boss.position.x - 1.2, y: boss.position.y };
    const plainHit = triggerBasicAttack(
      baseState,
      pos,
      { x: 1, y: 0 },
      (p) => p,
      { rng: () => 0.99 },
    );
    const plainDmg =
      boss.maxHealth -
      (plainHit.gameplay.enemies.find((e) => e.id === boss.id)?.health ?? 0);

    // Equip Fiery Presence (+40% vs undamaged) + Keen Edge + Warm Stone + Blood Clemency
    baseState = addPassive(baseState, PASSIVE_CATALOG["fiery-presence"]);
    baseState = addPassive(baseState, PASSIVE_CATALOG["keen-edge"]);
    baseState = addPassive(baseState, PASSIVE_CATALOG["warm-stone"]);
    baseState = addPassive(baseState, PASSIVE_CATALOG["blood-clemency"]);

    const boostedHit = triggerBasicAttack(
      baseState,
      pos,
      { x: 1, y: 0 },
      (p) => p,
      { rng: () => 0.01 },
    );
    const boostedDmg =
      boss.maxHealth -
      (boostedHit.gameplay.enemies.find((e) => e.id === boss.id)?.health ?? 0);
    expect(boostedHit.events).toContain("crit");
    expect(boostedDmg).toBeGreaterThan(plainDmg * 2);
    expect(boostedHit.playerHealAmount).toBeGreaterThan(0);
  });

  test("5. cooldown & charge-refund loops shave cooldowns and restore charges on combat events", () => {
    let state = createInitialGameplayState();
    state = equipAbility(state, ABILITY_CATALOG["ink-brand"]); // 2 charges
    state = equipAbility(state, ABILITY_CATALOG["body-slam"]); // 4.0s CD
    state = addCooldownRefundRule(
      state,
      COOLDOWN_LOOP_CATALOG["shadow-fountain-pen"],
    );
    state = addCooldownRefundRule(
      state,
      COOLDOWN_LOOP_CATALOG["kinetic-recall"],
    );

    // Spend 1 Ink Brand charge, put Body Slam & ranged on cooldown
    state = castEquippedAbility(
      state,
      0,
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      100,
    ).gameplay;
    state = castEquippedAbility(
      state,
      1,
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      100,
    ).gameplay;
    state = { ...state, rangedCooldownSeconds: 0.34 };
    expect(state.abilityCharges["ink-brand"]?.charges).toBe(1);
    expect(state.abilityCooldowns["body-slam"]).toBe(4.0);

    // Perfect dodge refunds 40% off Body Slam & restores +1 Ink Brand charge
    state = applyCooldownRefundsForEvent(state, "on-perfect-dodge");
    expect(state.abilityCharges["ink-brand"]?.charges).toBe(2);
    expect(state.abilityCooldowns["body-slam"]).toBeCloseTo(2.4, 2);

    // Dodge resets ranged cooldown completely via Kinetic Recall
    state = applyCooldownRefundsForEvent(state, "on-dodge");
    expect(state.rangedCooldownSeconds).toBe(0);
  });

  test("6. ranged chain bounces, split-on-hit shards, and recast-to-recall boomerang work cleanly", () => {
    const nextId = { value: 1 };

    // 6a. Chain bounces from enemy A to nearby enemy B
    const chainSpec = composeRangedSpec(BASE_RANGED_ATTACK_SPEC, [
      RANGED_MODIFIER_PRESETS.chainLightning,
    ]);
    let pool = spawnRangedProjectiles(
      chainSpec,
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      0,
      nextId,
    ).projectiles;
    const targets = [
      { id: "a", position: { x: 1.0, y: 0 }, radius: 0.5 },
      { id: "b", position: { x: 1.2, y: 2.2 }, radius: 0.5 },
    ];
    const hitIds = new Set<string>();
    for (let i = 0; i < 12; i += 1) {
      const step = stepPlayerProjectiles(
        pool,
        [],
        targets,
        { x: 0, y: 0 },
        0.06,
        nextId,
      );
      for (const h of step.hits) hitIds.add(h.enemyId);
      pool = step.nextProjectiles;
    }
    expect(hitIds.has("a")).toBe(true);
    expect(hitIds.has("b")).toBe(true);

    // 6b. Split spawns 3 non-recursive child shards on impact
    const splitSpec = composeRangedSpec(BASE_RANGED_ATTACK_SPEC, [
      RANGED_MODIFIER_PRESETS.splitShards,
    ]);
    const splitPool = spawnRangedProjectiles(
      splitSpec,
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      0,
      nextId,
    ).projectiles;
    const afterImpact = stepPlayerProjectiles(
      splitPool,
      [],
      [{ id: "a", position: { x: 0.6, y: 0 }, radius: 0.5 }],
      { x: 0, y: 0 },
      0.06,
      nextId,
    );
    expect(afterImpact.hits).toHaveLength(1);
    expect(afterImpact.nextProjectiles).toHaveLength(3);
    expect(afterImpact.nextProjectiles.every((p) => p.isSplitChild)).toBe(true);

    // 6c. Recall pulls active outbound projectiles back toward player on recast
    let recallState = addRangedModifiers(createInitialGameplayState(), [
      RANGED_MODIFIER_PRESETS.recallBlade,
    ]);
    recallState = triggerRangedAttack(
      recallState,
      { x: 0, y: 0 },
      { x: 1, y: 0 },
    ).gameplay;
    expect(recallState.playerProjectiles[0]?.phase).toBe("outbound");
    const rec = recallPlayerProjectiles(recallState.playerProjectiles, {
      x: 0,
      y: 0,
    });
    expect(rec.recalledCount).toBe(1);
    expect(rec.projectiles[0]?.phase).toBe("returning");
  });

  test("7. all 12 defense modes compile faithfully via recipes and produce expected buffs, knockback, chill, immunity, death ward, and mana shield", () => {
    const rng = createSeededRng(23);
    const castDefense = (
      mode: ReturnType<typeof createDefaultSandboxDraft>["defenseMode"],
      baseGame = createInitialGameplayState(),
    ) => {
      const draft = {
        ...createDefaultSandboxDraft(),
        abilityFamily: "defense" as const,
        defenseMode: mode,
      };
      const recipe = draftToPowerRecipe(draft, `def-${mode}`);
      return executeRecipeCast(
        baseGame,
        createInitialPowerLabRuntime(),
        recipe,
        "player",
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        0,
        (p) => p,
        rng,
      );
    };

    // Existing 5 fixed: heal grants regen, fortify grants barrier, reflect is 1.5x, barrier is >=35 w/ 10 thorns
    const healRes = castDefense("heal");
    expect(healRes.playerHealAmount).toBeGreaterThanOrEqual(25);
    expect(healRes.gameplay.playerDefenseState.regenPerSecond).toBeGreaterThan(
      0,
    );
    expect(
      healRes.gameplay.playerDefenseState.regenRemainingSeconds,
    ).toBeGreaterThan(0);

    const fortifyRes = castDefense("fortify");
    expect(fortifyRes.gameplay.playerDefenseState.fortifyDamageReduction).toBe(
      0.45,
    );
    expect(fortifyRes.gameplay.playerBarrier.amount).toBeGreaterThanOrEqual(20);

    const reflectRes = castDefense("reflect-ward");
    expect(reflectRes.gameplay.playerDefenseState.reflectDamageMultiplier).toBe(
      1.5,
    );

    const barrierRes = castDefense("barrier");
    expect(barrierRes.gameplay.playerBarrier.amount).toBeGreaterThanOrEqual(35);
    expect(
      barrierRes.gameplay.playerBarrier.thornsDamage,
    ).toBeGreaterThanOrEqual(10);

    // 7 new defense modes
    const cleanseRes = castDefense("cleanse");
    expect(
      cleanseRes.gameplay.playerDefenseState.ailmentImmuneRemainingSeconds,
    ).toBeGreaterThan(0);
    expect(cleanseRes.playerHealAmount).toBeGreaterThan(0);

    const aegisRes = castDefense("invulnerability");
    expect(
      aegisRes.gameplay.playerDefenseState.invulnRemainingSeconds,
    ).toBeGreaterThan(0);
    expect(
      collectPlayerStatusBadges(aegisRes.gameplay).some(
        (b) => b.id === "crystal-aegis",
      ),
    ).toBe(true);

    const frostBase = spawnDebugEnemy(
      { ...createInitialGameplayState(), enemies: [] },
      "slime",
      { x: 1.5, y: 0 },
    );
    const frostRes = castDefense("frost-armor", frostBase);
    expect(frostRes.gameplay.playerBarrier.amount).toBeGreaterThanOrEqual(25);
    expect(
      frostRes.gameplay.playerDefenseState.frostArmorRemainingSeconds,
    ).toBeGreaterThan(0);
    expect(frostRes.gameplay.enemies[0]?.chillRemainingSeconds).toBeGreaterThan(
      0,
    );

    const denialBase = spawnDebugEnemy(
      {
        ...createInitialGameplayState(),
        enemies: [],
        projectiles: [
          {
            color: "#ef4444",
            damage: 10,
            id: "e-shot",
            position: { x: 2, y: 0 },
            radius: 0.25,
            remainingSeconds: 2,
            velocity: { x: -4, y: 0 },
          },
        ],
      },
      "slime",
      { x: 1.5, y: 0 },
    );
    const denialRes = castDefense("denial-wave", denialBase);
    expect(denialRes.gameplay.enemies[0]?.position.x ?? 0).toBeGreaterThan(3.0);
    expect(denialRes.gameplay.projectiles).toHaveLength(0);
    expect(denialRes.gameplay.playerBarrier.amount).toBeGreaterThanOrEqual(15);

    const wardRes = castDefense("death-ward");
    expect(
      wardRes.gameplay.playerDefenseState.deathWardRemainingSeconds,
    ).toBeGreaterThan(0);
    expect(
      collectPlayerStatusBadges(wardRes.gameplay).some(
        (b) => b.id === "death-ward",
      ),
    ).toBe(true);

    const veilRes = castDefense("evasion-veil");
    expect(
      veilRes.gameplay.playerDefenseState.evasionBonusRatio,
    ).toBeGreaterThanOrEqual(0.5);
    expect(
      veilRes.gameplay.playerDefenseState.evasionRemainingSeconds,
    ).toBeGreaterThan(0);

    const cloakRes = castDefense("mana-shield");
    expect(
      cloakRes.gameplay.playerDefenseState.manaShieldRatio,
    ).toBeGreaterThanOrEqual(0.5);
    expect(
      cloakRes.gameplay.playerDefenseState.manaShieldRemainingSeconds,
    ).toBeGreaterThan(0);

    // Live Crystal Aegis blocks lethal incoming projectile completely
    const hitAegis = stepGameplayLoop(
      {
        ...aegisRes.gameplay,
        enemies: [],
        projectiles: [
          {
            color: "#ef4444",
            damage: 999,
            id: "lethal-shot",
            position: { x: 0.1, y: 0 },
            radius: 0.3,
            remainingSeconds: 1,
            velocity: { x: -1, y: 0 },
          },
        ],
      },
      { x: 0, y: 0 },
      false,
      1 / 30,
      (p) => p,
      rng,
    );
    expect(hitAegis.playerDamageTaken).toBe(0);
  });

  test("8. temporary stat buffs (Max HP, Move Speed, Attack Speed, ATK/Crit, DEF, Heroic Tonic) modify live combat & expire cleanly", () => {
    const rng = createSeededRng(31);
    const castDefense = (
      mode: ReturnType<typeof createDefaultSandboxDraft>["defenseMode"],
      baseGame = createInitialGameplayState(),
    ) => {
      const draft = {
        ...createDefaultSandboxDraft(),
        abilityFamily: "defense" as const,
        defenseMode: mode,
      };
      const recipe = draftToPowerRecipe(draft, `buff-${mode}`);
      return executeRecipeCast(
        baseGame,
        createInitialPowerLabRuntime(),
        recipe,
        "player",
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        0,
        (p) => p,
        rng,
      );
    };

    const hpBuff = castDefense("temp-max-hp");
    expect(
      getTempBuffBonuses(hpBuff.gameplay.playerDefenseState).maxHealthBonus,
    ).toBeGreaterThanOrEqual(40);
    expect(hpBuff.playerHealAmount).toBeGreaterThanOrEqual(40);
    expect(
      collectPlayerStatusBadges(hpBuff.gameplay).some(
        (b) => b.id === "temp-max-hp",
      ),
    ).toBe(true);

    const hasteBuff = castDefense("haste");
    expect(
      getTempBuffBonuses(hasteBuff.gameplay.playerDefenseState)
        .moveSpeedMultiplier,
    ).toBe(1.5);

    const aspdBuff = castDefense("attack-haste");
    expect(
      getTempBuffBonuses(aspdBuff.gameplay.playerDefenseState)
        .attackSpeedMultiplier,
    ).toBe(1.5);
    const normalSwing = triggerBasicAttack(
      createInitialGameplayState(),
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      (p) => p,
    );
    const hastedSwing = triggerBasicAttack(
      aspdBuff.gameplay,
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      (p) => p,
    );
    expect(hastedSwing.gameplay.attackCooldownSeconds).toBeLessThan(
      normalSwing.gameplay.attackCooldownSeconds,
    );

    const berserkBuff = castDefense("berserk");
    const bBonuses = getTempBuffBonuses(
      berserkBuff.gameplay.playerDefenseState,
    );
    expect(bBonuses.attackMultiplier).toBe(1.4);
    expect(bBonuses.critChanceBonus).toBe(0.2);

    const ironBuff = castDefense("iron-skin");
    expect(
      getTempBuffBonuses(ironBuff.gameplay.playerDefenseState).defenseBonus,
    ).toBe(12);

    const tonicBuff = castDefense("heroic-tonic");
    const tBonuses = getTempBuffBonuses(tonicBuff.gameplay.playerDefenseState);
    expect(tBonuses.maxHealthBonus).toBe(25);
    expect(tBonuses.moveSpeedMultiplier).toBe(1.25);
    expect(tBonuses.attackSpeedMultiplier).toBe(1.25);
    expect(tBonuses.attackMultiplier).toBe(1.2);
    expect(tBonuses.defenseBonus).toBe(6);

    // Stepping past duration (60 * 0.1s = 6.0s, respecting dt clamp) cleanly expires all temporary buffs
    let cur = tonicBuff.gameplay;
    for (let i = 0; i < 60; i += 1) {
      cur = stepGameplayLoop(
        cur,
        { x: 0, y: 0 },
        false,
        0.1,
        (p) => p,
        rng,
      ).gameplay;
    }
    const after = getTempBuffBonuses(cur.playerDefenseState);
    expect(after.maxHealthBonus).toBe(0);
    expect(after.moveSpeedMultiplier).toBe(1);
    expect(after.attackSpeedMultiplier).toBe(1);
    expect(after.attackMultiplier).toBe(1);
    expect(after.defenseBonus).toBe(0);
  });

  test("9. directional Vanguard Shield & Orbiting Shields move/rotate, block frontal shots, and let rear shots pass", () => {
    const rng = createSeededRng(37);
    const castDefense = (
      mode: ReturnType<typeof createDefaultSandboxDraft>["defenseMode"],
    ) =>
      executeRecipeCast(
        createInitialGameplayState(),
        createInitialPowerLabRuntime(),
        draftToPowerRecipe(
          {
            ...createDefaultSandboxDraft(),
            abilityFamily: "defense",
            defenseMode: mode,
          },
          `shield-${mode}`,
        ),
        "player",
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        0,
        (p) => p,
        rng,
      );

    // 1. Directional Vanguard Shield facing +X blocks frontal shot, lets rear shot hit
    const vanguard = castDefense("directional-shield");
    expect(
      vanguard.gameplay.playerDefenseState.directionalShieldHp,
    ).toBeGreaterThanOrEqual(60);
    expect(
      isPointInsideShieldArc({ x: 0, y: 0 }, 0, 2.1, { x: 1.0, y: 0 }),
    ).toBe(true);
    expect(
      isPointInsideShieldArc({ x: 0, y: 0 }, 0, 2.1, { x: -1.0, y: 0 }),
    ).toBe(false);
    expect(
      collectPlayerStatusBadges(vanguard.gameplay).some(
        (b) => b.id === "directional-shield",
      ),
    ).toBe(true);

    const blockedShot = stepGameplayLoop(
      {
        ...vanguard.gameplay,
        enemies: [],
        projectiles: [
          {
            color: "#ef4444",
            damage: 20,
            id: "front-shot",
            position: { x: 0.9, y: 0 },
            radius: 0.2,
            remainingSeconds: 1,
            velocity: { x: -3, y: 0 },
          },
        ],
      },
      { x: 0, y: 0 },
      false,
      1 / 30,
      (p) => p,
      rng,
    );
    expect(blockedShot.playerDamageTaken).toBe(0);
    expect(blockedShot.gameplay.projectiles).toHaveLength(0);
    expect(blockedShot.gameplay.playerDefenseState.directionalShieldHp).toBe(
      40,
    );

    const rearShot = stepGameplayLoop(
      {
        ...vanguard.gameplay,
        enemies: [],
        projectiles: [
          {
            color: "#ef4444",
            damage: 20,
            id: "rear-shot",
            position: { x: -0.3, y: 0 },
            radius: 0.2,
            remainingSeconds: 1,
            velocity: { x: 3, y: 0 },
          },
        ],
      },
      { x: 0, y: 0 },
      false,
      1 / 30,
      (p) => p,
      rng,
    );
    expect(rearShot.playerDamageTaken).toBeGreaterThan(0);

    // 2. Orbiting Shields revolve and consume 1 plate to shatter a colliding projectile
    const orbit = castDefense("orbiting-shields");
    const plates0 = getOrbitShieldPositions(
      { x: 0, y: 0 },
      orbit.gameplay.playerDefenseState,
    );
    expect(plates0).toHaveLength(3);
    expect(
      collectPlayerStatusBadges(orbit.gameplay).some(
        (b) => b.id === "orbiting-shields",
      ),
    ).toBe(true);

    const hitPlate = plates0[0] ?? { x: 1.25, y: 0 };
    const intercepted = stepGameplayLoop(
      {
        ...orbit.gameplay,
        enemies: [],
        projectiles: [
          {
            color: "#ef4444",
            damage: 18,
            id: "orbit-shot",
            position: { ...hitPlate },
            radius: 0.25,
            remainingSeconds: 1,
            velocity: { x: 0, y: 0 },
          },
        ],
      },
      { x: 0, y: 0 },
      false,
      1 / 30,
      (p) => p,
      rng,
    );
    expect(intercepted.playerDamageTaken).toBe(0);
    expect(intercepted.gameplay.projectiles).toHaveLength(0);
    expect(intercepted.gameplay.playerDefenseState.orbitShieldCount).toBe(2);
    expect(
      intercepted.gameplay.playerDefenseState.orbitShieldAngleRad ?? 0,
    ).toBeGreaterThan(
      orbit.gameplay.playerDefenseState.orbitShieldAngleRad ?? 0,
    );
  });

  test("expanded aura catalog (12 auras) covers knockback, pull, projectile clear, barrier, proximity lightning, drain, ramp, and cooldown haste", () => {
    expect(Object.keys(AURA_CATALOG)).toHaveLength(12);
    const cleanState = () => ({
      ...createInitialGameplayState(),
      enemies: createInitialGameplayState().enemies.slice(0, 0),
    });

    const stepSecs = (state: typeof repulse, seconds: number) => {
      let cur = state;
      let totalHeal = 0;
      const steps = Math.ceil(seconds * 30);
      for (let i = 0; i < steps; i += 1) {
        const res = stepGameplayLoop(
          cur,
          { x: 0, y: 0 },
          false,
          1 / 30,
          (p) => p,
        );
        cur = res.gameplay;
        totalHeal += res.playerHealAmount;
      }
      return { gameplay: cur, playerHealAmount: totalHeal };
    };

    // Repulsion Ring pushes enemies outward; Pull Field drags them inward
    let repulse = cleanState();
    repulse = spawnDebugEnemy(repulse, "slime", { x: 2.0, y: 0 });
    if (repulse.enemies[0]) {
      repulse.enemies[0] = { ...repulse.enemies[0], stunRemainingSeconds: 5 };
    }
    repulse = activateAura(repulse, "repulsion-aura");
    const repBeforeX = repulse.enemies[0]?.position.x ?? 2;
    repulse = stepSecs(repulse, 0.9).gameplay;
    expect(repulse.enemies[0]?.position.x).toBeGreaterThan(repBeforeX);

    let pull = cleanState();
    pull = spawnDebugEnemy(pull, "slime", { x: 3.0, y: 0 });
    if (pull.enemies[0]) {
      pull.enemies[0] = { ...pull.enemies[0], stunRemainingSeconds: 5 };
    }
    pull = activateAura(pull, "pull-field-aura");
    const pullBeforeX = pull.enemies[0]?.position.x ?? 3;
    pull = stepSecs(pull, 0.95).gameplay;
    expect(pull.enemies[0]?.position.x).toBeLessThan(pullBeforeX);

    // Deflect Field deletes incoming enemy projectiles and grants barrier
    let deflect = cleanState();
    deflect = activateAura(deflect, "deflect-aura");
    deflect = {
      ...deflect,
      projectiles: [
        {
          color: "#ef4444",
          damage: 10,
          id: "enemy-bolt",
          position: { x: 1.5, y: 0 },
          radius: 0.25,
          remainingSeconds: 2,
          velocity: { x: -4, y: 0 },
        },
      ],
    };
    const deflectRes = stepSecs(deflect, 1.2);
    expect(deflectRes.gameplay.projectiles).toHaveLength(0);
    expect(deflectRes.gameplay.playerBarrier.amount).toBeGreaterThan(0);

    // Drain Tether heals player on enemy pulse
    let drain = cleanState();
    drain = spawnDebugEnemy(drain, "slime", { x: 2.0, y: 0 });
    if (drain.enemies[0]) {
      drain.enemies[0] = { ...drain.enemies[0], stunRemainingSeconds: 5 };
    }
    drain = activateAura(drain, "drain-tether-aura");
    const drainRes = stepSecs(drain, 0.85);
    expect(drainRes.playerHealAmount).toBeGreaterThan(0);

    // Tempo Ring speeds up active ability cooldown recovery
    let tempo = cleanState();
    tempo = { ...tempo, abilityCooldowns: { "test-skill": 5.0 } };
    tempo = activateAura(tempo, "tempo-aura");
    const tempoRes = stepSecs(tempo, 1.0);
    expect(tempoRes.gameplay.abilityCooldowns["test-skill"]).toBeLessThan(3.9);

    // Rising Pulse ramps damage per tick; Static Field scales up close and caps at 2 targets
    let rising = activateAura(cleanState(), "rising-pulse-aura");
    rising = spawnDebugEnemy(rising, "slime", { x: 2.0, y: 0 });
    const p1 = stepAuras(
      rising.activeAuras,
      { x: 0, y: 0 },
      [{ id: "e1", position: { x: 2, y: 0 }, radius: 0.4 }],
      0.75,
    );
    const p2 = stepAuras(
      p1.nextAuras,
      { x: 0, y: 0 },
      [{ id: "e1", position: { x: 2, y: 0 }, radius: 0.4 }],
      0.75,
    );
    expect(p2.enemyHits[0]?.damageScale).toBeGreaterThan(
      p1.enemyHits[0]?.damageScale ?? 0,
    );

    const staticAura = activateAura(cleanState(), "static-field-aura");
    const staticStep = stepAuras(
      staticAura.activeAuras,
      { x: 0, y: 0 },
      [
        { id: "near", position: { x: 0.5, y: 0 }, radius: 0.4 },
        { id: "mid", position: { x: 3.0, y: 0 }, radius: 0.4 },
        { id: "far", position: { x: 3.4, y: 0 }, radius: 0.4 },
      ],
      0.75,
    );
    expect(staticStep.enemyHits).toHaveLength(2);
    expect(staticStep.enemyHits[0]?.damageScale).toBeGreaterThan(
      staticStep.enemyHits[1]?.damageScale ?? 0,
    );
  });
});
