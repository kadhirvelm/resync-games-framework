import { describe, expect, it } from "bun:test";
import {
  ALL_BOSS_COLOSSAL_SHAPES,
  ALL_BOSS_SIGNATURE_ATTACKS,
  assembleBossFromSpec,
  BOSS_ATTACK_GEOMETRY,
  BOSS_STARTER_PRESETS,
  bossConstructToSpec,
  buildBossTelegraphShape,
  cloneBossConstruct,
  computeBossEncounterSummary,
  createBossDraftSlot,
  createBossSignatureSlot,
  createInitialBossRuntime,
  evaluateBossIncomingHit,
  executeBossAttackSlot,
  getBossLabAgentCatalog,
  projectBossPhaseToEnemyConstruct,
  stepBossEncounter,
  validateBossConstruct,
} from "../logic/bossLab";
import { createInitialBehaviorRuntime } from "../logic/enemyLab";
import {
  createInitialGameplayState,
  getVisibleBoss,
  spawnBossConstruct,
  stepGameplayLoop,
} from "../logic/gameplayLoop";
import { createDefaultSandboxDraft } from "../logic/sandboxBuilder";

const identityResolve = (pt: { x: number; y: number }) => pt;

describe("Boss Lab multi-phase encounters & boss-only signatures", () => {
  it("provides 13 curated starter bosses, 12 colossal forms, and 23 boss-only signature attacks", () => {
    expect(BOSS_STARTER_PRESETS.length).toBe(13);
    expect(ALL_BOSS_COLOSSAL_SHAPES.length).toBe(12);
    expect(ALL_BOSS_SIGNATURE_ATTACKS.length).toBe(23);

    for (const preset of BOSS_STARTER_PRESETS) {
      const summary = computeBossEncounterSummary(preset);
      expect(summary.phaseCount).toBeGreaterThanOrEqual(2);
      expect(summary.effectiveHp).toBeGreaterThanOrEqual(
        preset.stats.maxHealth,
      );
      expect(summary.counterplayHeadline.length).toBeGreaterThan(10);
    }
  });

  it("enforces Tethered Ward Pylon immunity on phase transition and exposes boss (+35% DMG) when pylons break", () => {
    const ermaPreset = BOSS_STARTER_PRESETS.find(
      (p) => p.id === "boss-preset-erma",
    );
    if (!ermaPreset) throw new Error("Missing Erma preset");
    const erma = cloneBossConstruct(ermaPreset);
    const projected = projectBossPhaseToEnemyConstruct(erma, 0);
    const nextIdRef = { value: 1 };

    // Drop HP below 50% -> triggers Phase 2 ("ward-pylons")
    const step1 = stepBossEncounter({
      attackCooldownSeconds: 2,
      behaviorState: createInitialBehaviorRuntime(projected, 1),
      boss: erma,
      bossPos: { x: 2, y: 0 },
      bossRuntime: createInitialBossRuntime(),
      dt: 0.1,
      facing: -1,
      health: Math.floor(erma.stats.maxHealth * 0.45),
      homePoint: { x: 0, y: 0 },
      livingEnemyIds: new Set(),
      maxHealth: erma.stats.maxHealth,
      nextIdRef,
      patrolPhase: 0,
      playerPos: { x: -2, y: 0 },
      resolveCollision: identityResolve,
      speedMult: 1,
      stunRemainingSeconds: 0,
      telegraphRemainingSeconds: 0,
      telegraphTarget: null,
    });
    expect(step1.bossRuntime.activePhaseIndex).toBe(1);
    expect(step1.spawnPylonCount).toBe(2);

    // Attach 2 living pylon IDs -> boss is completely IMMUNE
    const shieldedRuntime = {
      ...step1.bossRuntime,
      pylonEnemyIds: ["pylon-a", "pylon-b"],
    };
    const blockedHit = evaluateBossIncomingHit(erma, shieldedRuntime);
    expect(blockedHit.absorbed).toBe(true);
    expect(blockedHit.feedbackText).toContain("BREAK PYLONS");

    // Both pylons destroyed (livingEnemyIds empty) -> shatters ward & opens +35% Vulnerable window!
    const stepAfterBreak = stepBossEncounter({
      attackCooldownSeconds: 2,
      behaviorState: step1.behaviorState,
      boss: erma,
      bossPos: step1.position,
      bossRuntime: shieldedRuntime,
      dt: 0.1,
      facing: -1,
      health: step1.health,
      homePoint: { x: 0, y: 0 },
      livingEnemyIds: new Set(),
      maxHealth: erma.stats.maxHealth,
      nextIdRef,
      patrolPhase: 0.1,
      playerPos: { x: -2, y: 0 },
      resolveCollision: identityResolve,
      speedMult: 1,
      stunRemainingSeconds: 0,
      telegraphRemainingSeconds: 0,
      telegraphTarget: null,
    });
    expect(stepAfterBreak.bossRuntime.pylonEnemyIds.length).toBe(0);
    expect(
      stepAfterBreak.bossRuntime.vulnerableRemainingSeconds,
    ).toBeGreaterThan(1.5);
    const punishHit = evaluateBossIncomingHit(erma, stepAfterBreak.bossRuntime);
    expect(punishHit.absorbed).toBe(false);
    expect(punishHit.damageMultiplier).toBeCloseTo(1.35, 4);
  });

  it("opens a Wizard-of-Legend vulnerable punish window after completing attacksBeforeRecovery moves", () => {
    const zealPreset = BOSS_STARTER_PRESETS.find(
      (p) => p.id === "boss-preset-zeal",
    );
    if (!zealPreset) throw new Error("Missing Zeal preset");
    const boss = cloneBossConstruct(zealPreset);
    boss.stats.attacksBeforeRecovery = 2;
    boss.stats.recoveryWindowSeconds = 1.9;
    boss.phases[0].attackSlots = [
      createBossDraftSlot({
        ...createDefaultSandboxDraft(),
        abilityFamily: "ranged",
        rangedKeys: ["ringBurst"],
      }),
    ];

    const projected = projectBossPhaseToEnemyConstruct(boss, 0);
    let bState = createInitialBehaviorRuntime(projected, 1);
    let bRuntime = createInitialBossRuntime();
    const nextIdRef = { value: 1 };

    // Fire 2 consecutive telegraphed attacks
    for (let i = 0; i < 2; i += 1) {
      const fin = stepBossEncounter({
        attackCooldownSeconds: 0,
        behaviorState: bState,
        boss,
        bossPos: { x: 2, y: 0 },
        bossRuntime: bRuntime,
        dt: 0.1,
        facing: -1,
        health: boss.stats.maxHealth,
        homePoint: { x: 0, y: 0 },
        livingEnemyIds: new Set(),
        maxHealth: boss.stats.maxHealth,
        nextIdRef,
        patrolPhase: 0,
        playerPos: { x: -2, y: 0 },
        resolveCollision: identityResolve,
        speedMult: 1,
        stunRemainingSeconds: 0,
        telegraphRemainingSeconds: 0.05,
        telegraphTarget: { x: -2, y: 0 },
      });
      bState = fin.behaviorState;
      bRuntime = fin.bossRuntime;
    }

    expect(bRuntime.vulnerableRemainingSeconds).toBeCloseTo(1.9, 4);
    expect(bRuntime.attacksSinceRecovery).toBe(0);
  });

  it("protects players standing inside Safe-Spot Cataclysm's sanctuary and hits players outside", () => {
    const ermaPreset = BOSS_STARTER_PRESETS[1];
    if (!ermaPreset) throw new Error("Missing Erma preset");
    const boss = cloneBossConstruct(ermaPreset);
    const nextIdRef = { value: 1 };
    const exec = executeBossAttackSlot(
      boss,
      createBossSignatureSlot("safe-zone-cataclysm"),
      { x: 0, y: 0 },
      { x: -3, y: 0 },
      nextIdRef,
      0,
    );
    expect(exec.activeMechanic?.kind).toBe("safe-zone-cataclysm");
    if (exec.activeMechanic?.kind !== "safe-zone-cataclysm") {
      throw new Error("Expected safe-zone-cataclysm");
    }

    const projected = projectBossPhaseToEnemyConstruct(boss, 0);
    const baseRuntime = {
      ...createInitialBossRuntime(),
      activeMechanic: { ...exec.activeMechanic, remainingSeconds: 0.05 },
    };

    // 1. Standing INSIDE safeCenter -> 0 damage bursts!
    const safeStep = stepBossEncounter({
      attackCooldownSeconds: 1,
      behaviorState: createInitialBehaviorRuntime(projected, 1),
      boss,
      bossPos: { x: 0, y: 0 },
      bossRuntime: structuredClone(baseRuntime),
      dt: 0.1,
      facing: -1,
      health: boss.stats.maxHealth,
      homePoint: { x: 0, y: 0 },
      livingEnemyIds: new Set(),
      maxHealth: boss.stats.maxHealth,
      nextIdRef,
      patrolPhase: 0,
      playerPos: { ...exec.activeMechanic.safeCenter },
      resolveCollision: identityResolve,
      speedMult: 1,
      stunRemainingSeconds: 0,
      telegraphRemainingSeconds: 0,
      telegraphTarget: null,
    });
    expect(safeStep.aoeBursts.length).toBe(0);

    // 2. Standing OUTSIDE safeCenter (near boss) -> hit by cataclysm!
    const unsafeStep = stepBossEncounter({
      attackCooldownSeconds: 1,
      behaviorState: createInitialBehaviorRuntime(projected, 1),
      boss,
      bossPos: { x: 0, y: 0 },
      bossRuntime: structuredClone(baseRuntime),
      dt: 0.1,
      facing: -1,
      health: boss.stats.maxHealth,
      homePoint: { x: 0, y: 0 },
      livingEnemyIds: new Set(),
      maxHealth: boss.stats.maxHealth,
      nextIdRef,
      patrolPhase: 0,
      playerPos: { x: 0.4, y: 0 },
      resolveCollision: identityResolve,
      speedMult: 1,
      stunRemainingSeconds: 0,
      telegraphRemainingSeconds: 0,
      telegraphTarget: null,
    });
    expect(unsafeStep.aoeBursts.length).toBe(1);
  });

  it("triggers Hades-style Undying Rebirth 2nd Health Bar in live GameplayState and surfaces on Boss HUD", () => {
    const sovPreset = BOSS_STARTER_PRESETS.find(
      (p) => p.id === "boss-preset-sovereign",
    );
    if (!sovPreset) throw new Error("Missing Ashen Sovereign preset");
    const sov = cloneBossConstruct(sovPreset);

    let g = createInitialGameplayState();
    g = { ...g, enemies: [] };
    g = spawnBossConstruct(g, sov, { x: 3, y: 0 });

    const visible = getVisibleBoss(g, { x: 0, y: 0 });
    expect(visible).not.toBeNull();
    expect(visible?.name).toContain("Ashen Sovereign");

    // Bring Sovereign down to 1 HP -> stepGameplayLoop triggers Rebirth to 60% HP & Phase 2!
    const spawnedBoss = g.enemies[0];
    if (!spawnedBoss) throw new Error("Expected spawned boss");
    const nearDeath = { ...spawnedBoss, health: 1 };
    const stepped = stepGameplayLoop(
      { ...g, enemies: [nearDeath] },
      { x: 0, y: 0 },
      false,
      0.05,
      identityResolve,
    );
    const reborn = stepped.gameplay.enemies[0];
    expect(reborn?.bossRuntime?.rebirthTriggered).toBe(true);
    expect(reborn?.bossRuntime?.activePhaseIndex).toBe(1);
    expect(reborn?.health).toBe(Math.round(sov.stats.maxHealth * 0.6));
  });

  it("maintains telegraph-to-hitbox geometry parity for boss-only signatures", () => {
    const boss = cloneBossConstruct(BOSS_STARTER_PRESETS[0]);
    const bossPos = { x: 2, y: 1 };
    const targetPos = { x: -3, y: 1 };

    boss.phases[0].attackSlots = [createBossSignatureSlot("sweeping-lasers")];
    const projected = projectBossPhaseToEnemyConstruct(boss, 0);
    const rt = createInitialBossRuntime();
    const laserShape = buildBossTelegraphShape(
      boss,
      rt,
      projected,
      createInitialBehaviorRuntime(projected, 1),
      bossPos,
      targetPos,
    );
    expect(laserShape.kind).toBe("rays");
    if (laserShape.kind === "rays") {
      expect(laserShape.lines.length).toBe(2);
      expect(laserShape.lines[0]?.width).toBe(BOSS_ATTACK_GEOMETRY.laserWidth);
    }

    boss.phases[0].attackSlots = [createBossSignatureSlot("meteor-cataclysm")];
    const meteorShape = buildBossTelegraphShape(
      boss,
      rt,
      projected,
      undefined,
      bossPos,
      targetPos,
    );
    expect(meteorShape.kind).toBe("multi-circle");
    if (meteorShape.kind === "multi-circle") {
      expect(meteorShape.circles.length).toBe(6);
      expect(meteorShape.circles[0]?.center).toEqual(targetPos);
    }
  });

  it("supports Sekiro Posture Break, Exposed Heart Cycle, Rotating Shields, and new textbook signatures", () => {
    const radiance = BOSS_STARTER_PRESETS.find(
      (p) => p.id === "boss-preset-radiance",
    );
    const eclipse = BOSS_STARTER_PRESETS.find(
      (p) => p.id === "boss-preset-eclipse-stag",
    );
    if (!radiance || !eclipse) throw new Error("Missing new starter bosses");

    // 1. Sekiro Posture Bar breaks at 100 posture -> +50% damage
    const postureBreak = evaluateBossIncomingHit(radiance, {
      ...createInitialBossRuntime(),
      postureMeter: 85,
    });
    expect(postureBreak.postureBroken).toBe(true);
    expect(postureBreak.damageMultiplier).toBeCloseTo(1.5, 4);
    expect(postureBreak.nextPostureMeter).toBe(0);

    // 2. Rotating Guard Shields block angle 0 at t=0, allow gap at PI/3
    const shieldBlocked = evaluateBossIncomingHit(
      radiance,
      createInitialBossRuntime(),
      0,
    );
    expect(shieldBlocked.absorbed).toBe(true);
    const shieldGap = evaluateBossIncomingHit(
      radiance,
      createInitialBossRuntime(),
      Math.PI / 3,
    );
    expect(shieldGap.absorbed).toBe(false);

    // 3. Exposed Heart Cycle: 0.5x armored -> 2.0x vulnerable
    const armoredHit = evaluateBossIncomingHit(
      eclipse,
      createInitialBossRuntime(),
    );
    expect(armoredHit.damageMultiplier).toBeCloseTo(0.5, 4);
    const heartHit = evaluateBossIncomingHit(eclipse, {
      ...createInitialBossRuntime(),
      vulnerableRemainingSeconds: 1.5,
    });
    expect(heartHit.damageMultiplier).toBeCloseTo(2.0, 4);

    // 4. New textbook signatures execute cleanly
    const nextIdRef = { value: 1 };
    const wallExec = executeBossAttackSlot(
      radiance,
      createBossSignatureSlot("arena-wall-sweep"),
      { x: 0, y: 0 },
      { x: -3, y: 0 },
      nextIdRef,
      0,
    );
    expect(wallExec.activeMechanic?.kind).toBe("arena-wall-sweep");

    const echoExec = executeBossAttackSlot(
      eclipse,
      createBossSignatureSlot("echo-afterimage"),
      { x: 0, y: 0 },
      { x: -3, y: 0 },
      nextIdRef,
      0,
    );
    expect(echoExec.activeMechanic?.kind).toBe("echo-afterimage");

    const mirrorExec = executeBossAttackSlot(
      eclipse,
      createBossSignatureSlot("mirror-clones"),
      { x: 0, y: 0 },
      { x: -3, y: 0 },
      nextIdRef,
      0,
    );
    expect(mirrorExec.activeMechanic?.kind).toBe("mirror-clones");

    const volleyExec = executeBossAttackSlot(
      radiance,
      createBossSignatureSlot("volley-orb"),
      { x: 0, y: 0 },
      { x: -3, y: 0 },
      nextIdRef,
      0,
    );
    expect(volleyExec.projectiles.length).toBe(1);
    expect(volleyExec.projectiles[0]?.radius).toBeGreaterThan(0.4);
  });

  it("assembles bosses from concise agent BossSpec, round-trips JSON, and flags design anti-patterns", () => {
    const catalog = getBossLabAgentCatalog();
    expect(catalog.colossalForms.length).toBe(12);
    expect(catalog.monsterForms.length).toBe(24);
    expect(catalog.bossSignatures.length).toBe(23);
    expect(catalog.bossRules.length).toBe(8);

    // Agent assembles a 2-phase dragon boss in ~15 lines with smart defaults
    const dragon = assembleBossFromSpec({
      bossRules: ["posture-bar", "baitable-dash-stun"],
      color: "#dc2626",
      form: "dread-dragon",
      name: "Cinder Wyrm",
      phases: [
        {
          attacks: [
            "triple-dash-chain",
            { family: "ranged", rangedKeys: ["coneTriple"] },
          ],
          movement: "flank",
        },
        {
          attacks: ["meteor-cataclysm", "sweeping-lasers"],
          hpPercent: 50,
          transition: "cataclysm-storm",
        },
      ],
      tier: "council-duelist",
    });

    expect(dragon.name).toBe("Cinder Wyrm");
    expect(dragon.phases.length).toBe(2);
    expect(dragon.phases[0].triggerHpPercent).toBe(100);
    expect(dragon.phases[1]?.triggerHpPercent).toBe(50);
    expect(validateBossConstruct(dragon).diagnostics.length).toBe(0);

    // Round-trip blueprint -> compact spec -> blueprint
    const spec = bossConstructToSpec(dragon);
    const reassembled = assembleBossFromSpec(spec);
    expect(reassembled.name).toBe(dragon.name);
    expect(reassembled.phases.length).toBe(2);

    // Critic flags Baitable Crash Stun without any dash + Spotlight Darkness on 1-phase boss
    const flawed = assembleBossFromSpec({
      bossRules: ["baitable-dash-stun", "spotlight-darkness"],
      form: "abyssal-kraken",
      name: "Flawed Kraken",
      phases: [{ attacks: ["rotating-curtain"], movement: "turret" }],
    });
    const report = validateBossConstruct(flawed);
    expect(report.diagnostics.some((d) => d.code === "dash-stun-synergy")).toBe(
      true,
    );
    expect(
      report.diagnostics.some((d) => d.code === "spotlight-needs-phase2"),
    ).toBe(true);
  });

  it("supports all 10 new boss-only patterns including Donut safe center, Checkerboard tiles, and Wind Pushback", () => {
    const automaton = BOSS_STARTER_PRESETS.find(
      (p) => p.id === "boss-preset-automaton",
    );
    const wyrm = BOSS_STARTER_PRESETS.find(
      (p) => p.id === "boss-preset-elder-wyrm",
    );
    if (!automaton || !wyrm) throw new Error("Missing new starter bosses");

    const nextIdRef = { value: 1 };
    const projected = projectBossPhaseToEnemyConstruct(wyrm, 0);

    // 1. Donut Blast: safe INSIDE innerSafeRadius, damaged OUTSIDE in outer ring
    const donutExec = executeBossAttackSlot(
      wyrm,
      createBossSignatureSlot("donut-ring"),
      { x: 0, y: 0 },
      { x: -4, y: 0 },
      nextIdRef,
      0,
    );
    expect(donutExec.activeMechanic?.kind).toBe("donut-ring");
    if (donutExec.activeMechanic?.kind !== "donut-ring") {
      throw new Error("Expected donut-ring");
    }
    const baseDonutRt = {
      ...createInitialBossRuntime(),
      activeMechanic: { ...donutExec.activeMechanic, remainingSeconds: 0.05 },
    };
    const inSafe = stepBossEncounter({
      attackCooldownSeconds: 1,
      behaviorState: createInitialBehaviorRuntime(projected, 1),
      boss: wyrm,
      bossPos: { x: 0, y: 0 },
      bossRuntime: structuredClone(baseDonutRt),
      dt: 0.1,
      facing: -1,
      health: wyrm.stats.maxHealth,
      homePoint: { x: 0, y: 0 },
      livingEnemyIds: new Set(),
      maxHealth: wyrm.stats.maxHealth,
      nextIdRef,
      patrolPhase: 0,
      playerPos: { x: 1.0, y: 0 },
      resolveCollision: identityResolve,
      speedMult: 1,
      stunRemainingSeconds: 0,
      telegraphRemainingSeconds: 0,
      telegraphTarget: null,
    });
    expect(inSafe.aoeBursts.length).toBe(0);

    const inRing = stepBossEncounter({
      attackCooldownSeconds: 1,
      behaviorState: createInitialBehaviorRuntime(projected, 1),
      boss: wyrm,
      bossPos: { x: 0, y: 0 },
      bossRuntime: structuredClone(baseDonutRt),
      dt: 0.1,
      facing: -1,
      health: wyrm.stats.maxHealth,
      homePoint: { x: 0, y: 0 },
      livingEnemyIds: new Set(),
      maxHealth: wyrm.stats.maxHealth,
      nextIdRef,
      patrolPhase: 0,
      playerPos: { x: 4.5, y: 0 },
      resolveCollision: identityResolve,
      speedMult: 1,
      stunRemainingSeconds: 0,
      telegraphRemainingSeconds: 0,
      telegraphTarget: null,
    });
    expect(inRing.aoeBursts.length).toBe(1);

    // 2. Gale Pushback Wave shoves player away along wind direction
    const windExec = executeBossAttackSlot(
      wyrm,
      createBossSignatureSlot("wind-push-wave"),
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      nextIdRef,
      0,
    );
    expect(windExec.activeMechanic?.kind).toBe("wind-push-wave");
    if (windExec.activeMechanic?.kind === "wind-push-wave") {
      const pushed = stepBossEncounter({
        attackCooldownSeconds: 1,
        behaviorState: createInitialBehaviorRuntime(projected, 1),
        boss: wyrm,
        bossPos: { x: 0, y: 0 },
        bossRuntime: {
          ...createInitialBossRuntime(),
          activeMechanic: {
            ...windExec.activeMechanic,
            remainingSeconds: 0.05,
          },
        },
        dt: 0.1,
        facing: 1,
        health: wyrm.stats.maxHealth,
        homePoint: { x: 0, y: 0 },
        livingEnemyIds: new Set(),
        maxHealth: wyrm.stats.maxHealth,
        nextIdRef,
        patrolPhase: 0,
        playerPos: { x: 2.5, y: 0 },
        resolveCollision: identityResolve,
        speedMult: 1,
        stunRemainingSeconds: 0,
        telegraphRemainingSeconds: 0,
        telegraphTarget: null,
      });
      expect(pushed.playerPullDisplacement.x).toBeGreaterThan(2);
    }

    // 3. Smoke-test all remaining new signatures execute into their expected mechanic kind
    for (const sigId of [
      "checkerboard-blast",
      "pie-sweep",
      "rotating-cross-laser",
      "fissure-lines",
      "minefield-bombs",
      "sniper-lockon",
      "double-helix-spiral",
      "tethered-orb-web",
    ] as const) {
      const exec = executeBossAttackSlot(
        automaton,
        createBossSignatureSlot(sigId),
        { x: 0, y: 0 },
        { x: -3, y: 0 },
        nextIdRef,
        0,
      );
      expect(exec.activeMechanic?.kind).toBe(sigId);
    }
  });

  it("wires sticky webs end-to-end across core slow state, Enemy Lab web-shot, and Brood Matriarch", () => {
    const matriarch = BOSS_STARTER_PRESETS.find(
      (p) => p.id === "boss-preset-brood-matriarch",
    );
    if (!matriarch) throw new Error("Missing Brood Matriarch");
    expect(matriarch.interactionTraits).toContain("sticky-webber");
    expect(matriarch.phases[0]?.attackSlots[0]?.bossSignature).toBe(
      "sticky-web-barrage",
    );

    const nextIdRef = { value: 1 };
    const webExec = executeBossAttackSlot(
      matriarch,
      createBossSignatureSlot("sticky-web-barrage"),
      { x: 0, y: 0 },
      { x: -3, y: 0 },
      nextIdRef,
      0,
    );
    expect(webExec.projectiles.length).toBe(5);
    expect(webExec.projectiles[0]?.slowRatio).toBeCloseTo(0.55, 2);
    expect(webExec.groundHazards.length).toBe(3);
    expect(webExec.groundHazards[0]?.kind).toBe("web");

    // Live gameplay loop: stepping into an enemy web slows the player (-55% speed)
    const g = {
      ...createInitialGameplayState(),
      enemies: [],
      groundHazards: [...webExec.groundHazards],
    };
    const stepped = stepGameplayLoop(
      g,
      { x: -3, y: 0 },
      false,
      0.1,
      identityResolve,
    );
    expect(
      stepped.gameplay.playerDefenseState.slowRemainingSeconds,
    ).toBeGreaterThan(0);
    expect(stepped.gameplay.playerDefenseState.slowRatio).toBeCloseTo(0.55, 2);
  });
});
