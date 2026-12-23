import { describe, expect, test } from "bun:test";
import { ABILITY_CATALOG } from "../logic/abilities";
import {
  BASE_MAX_COMPANIONS,
  COMPANION_ARCHETYPES,
  COMPANION_MODIFIER_PRESETS,
  type CompanionArchetype,
  composeCompanionConfig,
  computeMaxCompanions,
  getCompanionFormationAnchor,
  PACK_FORMATION_CATALOG,
} from "../logic/companions";
import {
  addCompanionModifiers,
  applyCompanionBuff,
  castEquippedAbility,
  commandCompanions,
  createInitialGameplayState,
  fuseActiveCompanions,
  type GameplayState,
  infuseCompanions,
  possessTargetEnemy,
  rallyCompanions,
  sacrificeWeakestCompanion,
  setEquippedAbilityAtSlot,
  setPackFormation,
  spawnDebugEnemy,
  stepGameplayLoop,
  summonCompanion,
} from "../logic/gameplayLoop";
import { buildPowerStudy } from "../logic/powerStudy";
import {
  buildCustomAbilityFromDraft,
  createDefaultSandboxDraft,
} from "../logic/sandboxBuilder";

describe("companions", () => {
  test("1. enforces max companion capacity (1 base, 2 with +1 Slot) and scales cleanly without stacking on recast", () => {
    let state = createInitialGameplayState();
    expect(BASE_MAX_COMPANIONS).toBe(1);
    expect(state.maxCompanions).toBe(1);

    state = summonCompanion(state, "meadow-pup", { x: 0, y: 0 });
    // Second summon is blocked while at base cap (1)
    state = summonCompanion(state, "ember-wisp", { x: 0, y: 0 });
    expect(state.companions).toHaveLength(1);

    // Adding a +1 Slot capacity modifier unlocks the second slot (1 -> 2)
    state = addCompanionModifiers(state, [
      COMPANION_MODIFIER_PRESETS.extraCompanionSlot,
    ]);
    expect(state.maxCompanions).toBe(2);

    state = summonCompanion(state, "ember-wisp", { x: 0, y: 0 });
    expect(state.companions).toHaveLength(2);
    // Third summon is still blocked
    state = summonCompanion(state, "frost-owl", { x: 0, y: 0 });
    expect(state.companions).toHaveLength(2);

    // Adding 2 more slots scales cleanly to 4
    state = addCompanionModifiers(state, [{ bonusSlots: 2, kind: "capacity" }]);
    expect(state.maxCompanions).toBe(4);
    expect(computeMaxCompanions(state.companionModifiers)).toBe(4);

    state = summonCompanion(state, "frost-owl", { x: 0, y: 0 });
    expect(state.companions).toHaveLength(3);

    // Formation anchors spread companions evenly around the player
    const anchorA = getCompanionFormationAnchor({ x: 0, y: 0 }, 0, 3, "melee");
    const anchorB = getCompanionFormationAnchor({ x: 0, y: 0 }, 1, 3, "melee");
    expect(
      Math.hypot(anchorA.x - anchorB.x, anchorA.y - anchorB.y),
    ).toBeGreaterThan(1);
  });

  test("1b. repeatedly casting a +1 Slot summon ability never stacks slots or exceeds cap of 2", () => {
    const summonAbility = buildCustomAbilityFromDraft(
      {
        ...createDefaultSandboxDraft(),
        abilityFamily: "companion-skill",
        companionModKeys: ["extraCompanionSlot", "packPower"],
        companionSkillMode: "summon",
        root: "ability",
        summonId: "ember-wisp",
      },
      "slot-cap-test",
    );
    let state = setEquippedAbilityAtSlot(
      createInitialGameplayState(),
      1,
      summonAbility,
    );
    expect(state.maxCompanions).toBe(2);

    for (let i = 0; i < 20; i += 1) {
      const readyState: GameplayState = {
        ...state,
        abilityCooldowns: {},
      };
      state = castEquippedAbility(
        readyState,
        1,
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        999,
      ).gameplay;
    }

    expect(state.maxCompanions).toBe(2);
    expect(state.companions).toHaveLength(2);
    expect(state.companionModifiers).toHaveLength(0);

    // Removing the +1 Slot ability drops the effective cap back to 1
    state = setEquippedAbilityAtSlot(
      state,
      1,
      buildCustomAbilityFromDraft(
        {
          ...createDefaultSandboxDraft(),
          abilityFamily: "companion-skill",
          companionModKeys: [],
          companionSkillMode: "summon",
          root: "ability",
          summonId: "ember-wisp",
        },
        "no-slot-test",
      ),
    );
    expect(state.maxCompanions).toBe(1);
  });

  test("1c. every archetype has tuned HP or duration, enemies damage companions, and non-rebirth companions vanish on death", () => {
    const archetypes: readonly CompanionArchetype[] =
      Object.values(COMPANION_ARCHETYPES);
    expect(archetypes.length).toBeGreaterThanOrEqual(14);
    const styles = new Set(archetypes.map((a) => a.attackStyle));
    expect(styles.has("ranged-boomerang")).toBe(true);
    expect(styles.has("ranged-cone")).toBe(true);
    expect(archetypes.every((a) => a.stats.maxHealth > 0)).toBe(true);
    expect(archetypes.some((a) => (a.lifetimeSeconds ?? 0) > 0)).toBe(true);
    expect(archetypes.some((a) => a.lifetimeSeconds === undefined)).toBe(true);

    // Health-based companion vanishes permanently when killed by an enemy projectile
    let hpState: GameplayState = {
      ...createInitialGameplayState(),
      enemies: [],
    };
    hpState = summonCompanion(hpState, "meadow-pup", { x: 0, y: 0 });
    const pup = hpState.companions[0];
    expect(pup).toBeDefined();
    expect(pup?.remainingLifetimeSeconds).toBeUndefined();
    if (!pup) return;
    hpState = {
      ...hpState,
      projectiles: [
        {
          color: "#ef4444",
          damage: pup.stats.maxHealth + 50,
          id: "lethal-eproj",
          position: { ...pup.position },
          radius: 0.4,
          remainingSeconds: 1,
          velocity: { x: 0, y: 0 },
        },
      ],
    };
    const afterHit = stepGameplayLoop(
      hpState,
      { x: 10, y: 10 },
      false,
      0.05,
    ).gameplay;
    expect(afterHit.companions).toHaveLength(0);

    // Duration-based companion fades out after its dialed lifetimeSeconds
    let durState: GameplayState = {
      ...createInitialGameplayState(),
      enemies: [],
    };
    durState = summonCompanion(durState, "shadow-lynx", { x: 0, y: 0 });
    const lynx = durState.companions[0];
    expect(lynx?.maxLifetimeSeconds).toBe(
      COMPANION_ARCHETYPES["shadow-lynx"].lifetimeSeconds,
    );
    const lifetime = COMPANION_ARCHETYPES["shadow-lynx"].lifetimeSeconds ?? 11;
    for (let i = 0; i < Math.ceil((lifetime + 0.5) / 0.1); i += 1) {
      durState = stepGameplayLoop(
        durState,
        { x: 0, y: 0 },
        false,
        0.1,
      ).gameplay;
    }
    expect(durState.companions).toHaveLength(0);

    // Breeder companion respects maxCompanions cap during combat
    let breederState: GameplayState = {
      ...createInitialGameplayState(),
      enemies: [],
    };
    breederState = spawnDebugEnemy(breederState, "slime", { x: 2.5, y: 0 });
    breederState = summonCompanion(breederState, "cinder-brood", {
      x: 0,
      y: 0,
    });
    expect(breederState.maxCompanions).toBe(1);
    for (let i = 0; i < 60; i += 1) {
      breederState = stepGameplayLoop(
        breederState,
        { x: 0, y: 0 },
        false,
        0.1,
      ).gameplay;
      expect(breederState.companions.length).toBeLessThanOrEqual(
        breederState.maxCompanions,
      );
    }
  });

  test("2. supports status effects on companion attacks AND timed buffs/debuffs directly on companions", () => {
    let state = createInitialGameplayState();
    state = summonCompanion(state, "meadow-pup", { x: 0, y: 0 });
    state = addCompanionModifiers(state, [
      {
        effect: { durationSeconds: 2, kind: "stun", magnitude: 1 },
        kind: "status",
      },
    ]);

    const pup = state.companions[0];
    expect(pup).toBeDefined();
    expect(pup?.statusEffects.map((s) => s.kind).sort()).toEqual([
      "bleed",
      "stun",
    ]);

    // Apply haste + frenzy buffs directly onto the companion
    state = applyCompanionBuff(state, {
      durationSeconds: 3,
      kind: "haste",
      magnitude: 0.5,
    });
    state = applyCompanionBuff(state, {
      durationSeconds: 2,
      kind: "frenzy",
      magnitude: 0.4,
    });
    expect(state.companions[0]?.buffs).toHaveLength(2);

    // Buffs decay cleanly over time
    const stepped = stepGameplayLoop(state, { x: 0, y: 0 }, false, 0.1);
    expect(
      stepped.gameplay.companions[0]?.buffs[0]?.remainingSeconds,
    ).toBeLessThan(3);
  });

  test("3. composes companion attack stats, speed, crit, and ranged projectile modifiers", () => {
    const base = COMPANION_ARCHETYPES["ember-wisp"];
    const upgraded = composeCompanionConfig(base, [
      COMPANION_MODIFIER_PRESETS.packPower,
      COMPANION_MODIFIER_PRESETS.packFury,
      { bonusChance: 0.25, bonusMultiplier: 0.5, kind: "crit" },
      COMPANION_MODIFIER_PRESETS.rangedMultiShot,
    ]);

    expect(upgraded.stats.attackDamage).toBeGreaterThan(
      base.stats.attackDamage,
    );
    expect(upgraded.stats.attackCooldownSeconds).toBeLessThan(
      base.stats.attackCooldownSeconds,
    );
    expect(upgraded.stats.critChance).toBeCloseTo(
      base.stats.critChance + 0.25,
      5,
    );
    expect(upgraded.rangedModifiers.some((m) => m.kind === "multi-shot")).toBe(
      true,
    );
  });

  test("4. close-up melee companions pursue and strike enemies with status effects while ranged companions fire projectiles", () => {
    let state = addCompanionModifiers(createInitialGameplayState(), [
      COMPANION_MODIFIER_PRESETS.extraCompanionSlot,
    ]);
    const boss = state.enemies.find((e) => e.isBoss);
    expect(boss).toBeDefined();
    if (!boss) return;

    // Place player near boss and summon both a close-up melee pup and a ranged ember wisp
    const playerPos = { x: boss.position.x - 2.6, y: boss.position.y };
    state = summonCompanion(state, "meadow-pup", playerPos);
    state = summonCompanion(state, "ember-wisp", playerPos);
    expect(state.companions[0]?.combatRole).toBe("melee");
    expect(state.companions[1]?.combatRole).toBe("ranged");

    // Step past the boss intro cutscene so melee pup closes in to bite and ranged wisp fires a bolt
    let sawProjectile = false;
    const bossHealthBefore = boss.health;
    for (let i = 0; i < 48; i += 1) {
      const res = stepGameplayLoop(state, playerPos, false, 0.08);
      state = res.gameplay;
      if (state.playerProjectiles.length > 0) {
        sawProjectile = true;
      }
    }

    const updatedBoss = state.enemies.find((e) => e.id === boss.id);
    expect(sawProjectile).toBe(true);
    expect(updatedBoss ? updatedBoss.health : 0).toBeLessThan(bossHealthBefore);
    expect(
      (updatedBoss?.bleedRemainingSeconds ?? 0) > 0 ||
        (updatedBoss?.burnRemainingSeconds ?? 0) > 0,
    ).toBe(true);
  });

  test("ranged companion projectiles apply ongoing statuses including stacking poison and confusion buildup", () => {
    let state = addCompanionModifiers(createInitialGameplayState(), [
      {
        effect: { durationSeconds: 4.0, kind: "poison", magnitude: 4 },
        kind: "status",
      },
      {
        effect: { durationSeconds: 3.5, kind: "confusion", magnitude: 55 },
        kind: "status",
      },
      { kind: "attack-speed", multiplier: 2.2 },
    ]);
    const slime = state.enemies.find((e) => !e.isBoss);
    expect(slime).toBeDefined();
    if (!slime) return;

    // Make slime tanky enough to survive multiple hits while stacking poison & confusion
    state = {
      ...state,
      enemies: state.enemies.map((e) =>
        e.id === slime.id ? { ...e, health: 400, maxHealth: 400 } : e,
      ),
    };

    const playerPos = { x: slime.position.x - 2.4, y: slime.position.y };
    state = summonCompanion(state, "ember-wisp", playerPos);
    expect(state.companions[0]?.combatRole).toBe("ranged");

    let maxPoisonStacks = 0;
    let sawConfused = false;
    let sawBurn = false;

    for (let i = 0; i < 45; i += 1) {
      const res = stepGameplayLoop(state, playerPos, false, 0.08);
      state = res.gameplay;
      const target = state.enemies.find((e) => e.id === slime.id);
      if (!target) break;
      if (target.poisonStacks > maxPoisonStacks) {
        maxPoisonStacks = target.poisonStacks;
      }
      if (target.confusionRemainingSeconds > 0) {
        sawConfused = true;
      }
      if (target.burnRemainingSeconds > 0) {
        sawBurn = true;
      }
    }

    expect(sawBurn).toBe(true);
    expect(maxPoisonStacks).toBeGreaterThanOrEqual(2);
    expect(sawConfused).toBe(true);
  });

  test("specialist companion archetypes hydrate innate relations, carried auras, and link beams", () => {
    expect(Object.keys(COMPANION_ARCHETYPES).length).toBeGreaterThanOrEqual(8);
    let state = addCompanionModifiers(createInitialGameplayState(), [
      { bonusSlots: 4, kind: "capacity" },
    ]);

    state = summonCompanion(state, "moss-mender", { x: 0, y: 0 });
    state = summonCompanion(state, "iron-bulwark", { x: 0, y: 0 });
    state = summonCompanion(state, "cinder-brood", { x: 0, y: 0 });
    state = summonCompanion(state, "storm-moth", { x: 0, y: 0 });

    const mender = state.companions.find(
      (c) => c.archetypeId === "moss-mender",
    );
    expect(mender?.relations).toContain("medic");
    expect(mender?.relations).toContain("carrier");
    expect(mender?.carriedAura).toBeDefined();

    const bulwark = state.companions.find(
      (c) => c.archetypeId === "iron-bulwark",
    );
    expect(bulwark?.relations).toContain("bodyguard");
    expect(bulwark?.relations).toContain("link");
    expect(
      state.powerLab?.companionRelationState?.links.some(
        (l) => l.companionId === bulwark?.id,
      ),
    ).toBe(true);

    const brood = state.companions.find(
      (c) => c.archetypeId === "cinder-brood",
    );
    expect(brood?.relations).toContain("breeder");
    expect(brood?.relations).toContain("pack-tactics");

    const moth = state.companions.find((c) => c.archetypeId === "storm-moth");
    expect(moth?.rangedModifiers.some((m) => m.kind === "chain")).toBe(true);
  });

  test("pack formations position companions distinctly (vanguard ahead, orbit rotates, ring widens)", () => {
    expect(Object.keys(PACK_FORMATION_CATALOG)).toEqual([
      "flank",
      "orbit",
      "ring",
      "vanguard",
    ]);
    const vanguard = getCompanionFormationAnchor(
      { x: 0, y: 0 },
      0,
      1,
      "melee",
      "vanguard",
      0,
      { x: 1, y: 0 },
    );
    expect(vanguard.x).toBeGreaterThan(1.5);

    const orbitA = getCompanionFormationAnchor(
      { x: 0, y: 0 },
      0,
      2,
      "melee",
      "orbit",
      0,
    );
    const orbitB = getCompanionFormationAnchor(
      { x: 0, y: 0 },
      0,
      2,
      "melee",
      "orbit",
      1,
    );
    expect(
      Math.hypot(orbitA.x - orbitB.x, orbitA.y - orbitB.y),
    ).toBeGreaterThan(1);

    const ring = getCompanionFormationAnchor(
      { x: 0, y: 0 },
      0,
      2,
      "ranged",
      "ring",
    );
    expect(Math.hypot(ring.x, ring.y)).toBeGreaterThan(2.5);
  });

  test("tactical Pack Skills execute command, rally, elemental infusion, sacrifice, fusion, and possess", () => {
    expect(ABILITY_CATALOG["pack-command"]).toBeDefined();
    expect(ABILITY_CATALOG["pack-rally"]).toBeDefined();
    expect(ABILITY_CATALOG["pack-sacrifice"]).toBeDefined();
    expect(ABILITY_CATALOG["pack-fuse"]).toBeDefined();
    expect(ABILITY_CATALOG["pack-possess"]).toBeDefined();

    let state: GameplayState = addCompanionModifiers(
      {
        ...createInitialGameplayState(),
        enemies: [],
      },
      [COMPANION_MODIFIER_PRESETS.extraCompanionSlot],
    );
    state = spawnDebugEnemy(state, "slime", { x: 2.5, y: 0 });
    state = summonCompanion(state, "meadow-pup", { x: 0, y: 0 });
    state = summonCompanion(state, "ember-wisp", { x: 0, y: 0 });

    // 1. Pack Command marks target, issues focus-target orders, and grants haste
    state = commandCompanions(state, { x: 0, y: 0 }, { x: 1, y: 0 });
    expect(state.enemies[0]?.marks.length).toBeGreaterThan(0);
    expect(
      state.powerLab?.companionRelationState?.commands.every(
        (c) => c.kind === "focus-target",
      ),
    ).toBe(true);
    expect(
      state.companions.every((c) => c.buffs.some((b) => b.kind === "haste")),
    ).toBe(true);

    // 2. Rally & Recall heals, cleanses stun, grants shield, and switches formation
    state = {
      ...state,
      companions: state.companions.map((c) => ({
        ...c,
        buffs: [
          ...c.buffs,
          {
            durationSeconds: 2,
            kind: "stun",
            magnitude: 1,
            remainingSeconds: 2,
          },
        ],
        health: Math.max(1, Math.floor(c.stats.maxHealth * 0.4)),
      })),
    };
    state = rallyCompanions(state, { x: 0, y: 0 }, { formation: "orbit" });
    expect(state.packFormation).toBe("orbit");
    expect(
      state.companions.every(
        (c) =>
          !c.buffs.some((b) => b.kind === "stun") &&
          c.buffs.some((b) => b.kind === "shield") &&
          c.health > Math.floor(c.stats.maxHealth * 0.4),
      ),
    ).toBe(true);

    // 3. Buff + Elemental Infusion merges chosen status onto active pack
    state = infuseCompanions(
      state,
      { durationSeconds: 4, kind: "frenzy", magnitude: 0.45 },
      [{ durationSeconds: 2.5, kind: "chill", magnitude: 0.4 }],
    );
    expect(
      state.companions.every((c) =>
        c.statusEffects.some((s) => s.kind === "chill"),
      ),
    ).toBe(true);

    // 4. Possess charms targeted enemy
    state = possessTargetEnemy(state, { x: 0, y: 0 }, { x: 1, y: 0 });
    expect(
      state.powerLab?.companionRelationState?.possessions.length,
    ).toBeGreaterThan(0);

    // 5. Fuse merges 2+ companions into an Alpha Fused Giant
    const fusedState = fuseActiveCompanions(state, { x: 0, y: 0 }, 1.3);
    expect(fusedState.companions).toHaveLength(1);
    expect(fusedState.companions[0]?.isFused).toBe(true);

    // 6. Sacrifice detonates lowest-HP companion, damages nearby enemy, and heals player
    const enemyHpBefore = state.enemies[0]?.health ?? 0;
    const sac = sacrificeWeakestCompanion(
      state,
      { x: 0, y: 0 },
      { blastRadius: 5.5 },
    );
    expect(sac.playerHealAmount).toBeGreaterThan(0);
    const enemyAfter = sac.gameplay.enemies[0];
    expect(!enemyAfter || enemyAfter.health < enemyHpBefore).toBe(true);

    // Formation setter helper works cleanly
    state = setPackFormation(state, "vanguard");
    expect(state.packFormation).toBe("vanguard");
  });

  test("PowerStudy previews every Pack Skill mode without error", () => {
    const modes = [
      "summon",
      "command",
      "rally",
      "buff",
      "sacrifice",
      "fuse",
      "possess",
    ] as const;
    for (const mode of modes) {
      const draft = {
        ...createDefaultSandboxDraft(),
        abilityFamily: "companion-skill" as const,
        companionSkillMode: mode,
        packFormation: "orbit" as const,
        root: "ability" as const,
        summonId: "iron-bulwark" as const,
      };
      const study = buildPowerStudy(draft, { seed: 7 });
      expect(study.frames.length).toBeGreaterThan(10);
    }
  });

  test("companion attacks record attack animation angle/duration and emit visible slash + hit-spark on melee contact", () => {
    let state: GameplayState = {
      ...createInitialGameplayState(),
      enemies: [],
    };
    state = spawnDebugEnemy(state, "slime", { x: 1.1, y: 0 });
    state = summonCompanion(state, "meadow-pup", { x: 0, y: 0 });

    let sawFlash = false;
    let sawAngle = false;
    let sawSlashEffect = false;
    for (let i = 0; i < 20; i += 1) {
      const res = stepGameplayLoop(state, { x: 0, y: 0 }, false, 0.08);
      state = res.gameplay;
      const pup = state.companions[0];
      if (pup && pup.attackFlashSeconds > 0) {
        sawFlash = true;
        if (typeof pup.lastAttackAngle === "number") sawAngle = true;
      }
      if (state.activeEffects.some((fx) => fx.id.startsWith("comp-slash-"))) {
        sawSlashEffect = true;
      }
    }
    expect(sawFlash).toBe(true);
    expect(sawAngle).toBe(true);
    expect(sawSlashEffect).toBe(true);
  });
});
