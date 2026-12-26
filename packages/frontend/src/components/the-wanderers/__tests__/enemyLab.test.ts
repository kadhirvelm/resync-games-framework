import { describe, expect, it } from "bun:test";
import {
  ALL_ENEMY_BODY_SHAPES,
  ALL_ENEMY_STAT_PROFILES,
  buildEnemyTelegraphShape,
  cloneEnemyConstruct,
  computeEnemyThreatSummary,
  createEnemyPowerSlotFromDraft,
  createEnemySignatureSlot,
  createInitialBehaviorRuntime,
  ENEMY_ATTACK_GEOMETRY,
  ENEMY_BODY_SHAPE_CATALOG,
  ENEMY_STARTER_PRESETS,
  ENEMY_STAT_PROFILE_CATALOG,
  evaluateIncomingDamageTraits,
  executeEnemyPowerSlot,
  stepEnemyConstructBehavior,
} from "../logic/enemyLab";
import {
  createInitialGameplayState,
  spawnEnemyConstruct,
  stepGameplayLoop,
} from "../logic/gameplayLoop";
import { createDefaultSandboxDraft } from "../logic/sandboxBuilder";

const identityResolve = (pt: { x: number; y: number }) => pt;

describe("Enemy Lab composable enemy constructs", () => {
  it("provides 11 distinct roguelike starter presets (including Training Dummy) with valid threat summaries", () => {
    expect(ENEMY_STARTER_PRESETS.length).toBe(11);
    for (const preset of ENEMY_STARTER_PRESETS) {
      const threat = computeEnemyThreatSummary(preset);
      expect(threat.threatScore).toBeGreaterThan(0);
      expect(threat.counterplayTip.length).toBeGreaterThan(10);
      if (preset.id !== "preset-target-dummy") {
        expect(preset.powerSlots.length).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it("runs the full Burrow -> Emerge -> Erupt -> Recover lifecycle and makes burrowing untargetable", () => {
    const mole = cloneEnemyConstruct(ENEMY_STARTER_PRESETS[0]);
    expect(mole.movementBehavior).toBe("burrow");
    let runtime = createInitialBehaviorRuntime(mole, 1);
    runtime.abilityCooldownSeconds = 0;

    const nextIdRef = { value: 1 };
    let pos = { x: 4, y: 0 };
    const playerPos = { x: 0, y: 0 };
    let telegraphRemaining = 0;
    let telegraphTarget = null;
    let attackCooldown = 0;

    // Step 1: initiates burrowing
    const s1 = stepEnemyConstructBehavior({
      attackCooldownSeconds: attackCooldown,
      blueprint: mole,
      dt: 0.1,
      enemyPos: pos,
      facing: -1,
      health: mole.stats.maxHealth,
      homePoint: { x: 0, y: 0 },
      maxHealth: mole.stats.maxHealth,
      nextIdRef,
      patrolPhase: 0,
      playerPos,
      resolveCollision: identityResolve,
      runtime,
      speedMult: 1,
      telegraphRemainingSeconds: telegraphRemaining,
      telegraphTarget,
    });
    expect(s1.runtime.phase).toBe("burrowing");
    expect(s1.runtime.isUntargetable).toBe(true);

    // Incoming player damage is ignored while burrowing underground
    const hitWhileBurrowed = evaluateIncomingDamageTraits(
      mole,
      s1.runtime,
      20,
      playerPos,
      s1.position,
      false,
    );
    expect(hitWhileBurrowed.absorbed).toBe(true);
    expect(hitWhileBurrowed.finalDamage).toBe(0);
    expect(hitWhileBurrowed.feedbackText).toBe("UNDERGROUND");

    // Advance until emergence & eruption
    runtime = s1.runtime;
    pos = s1.position;
    let sawEmerging = false;
    let sawEruptionBurst = false;
    let sawGroundHazard = false;

    const escapedPlayer = { x: 8, y: 6 };
    for (let i = 0; i < 40; i += 1) {
      const activePlayerPos = sawEmerging ? escapedPlayer : playerPos;
      const step = stepEnemyConstructBehavior({
        attackCooldownSeconds: attackCooldown,
        blueprint: mole,
        dt: 0.08,
        enemyPos: pos,
        facing: -1,
        health: mole.stats.maxHealth,
        homePoint: { x: 0, y: 0 },
        maxHealth: mole.stats.maxHealth,
        nextIdRef,
        patrolPhase: i * 0.08,
        playerPos: activePlayerPos,
        resolveCollision: identityResolve,
        runtime,
        speedMult: 1,
        telegraphRemainingSeconds: telegraphRemaining,
        telegraphTarget,
      });
      if (step.runtime.phase === "emerging" && step.telegraphTarget) {
        const emergeShape = buildEnemyTelegraphShape(
          mole,
          step.runtime,
          step.position,
          step.telegraphTarget,
        );
        expect(emergeShape.kind).toBe("circle");
        if (emergeShape.kind === "circle") {
          expect(emergeShape.radius).toBe(
            ENEMY_ATTACK_GEOMETRY.burrowEruptRadius,
          );
          expect(emergeShape.center).toEqual(step.position);
        }
      }
      if (sawEmerging && step.aoeBursts.length > 0) {
        // Both burrow eruption AND equipped Power Lab burst must land at the indicator (not the escaped player)
        for (const burst of step.aoeBursts) {
          expect(
            Math.hypot(
              burst.center.x - step.position.x,
              burst.center.y - step.position.y,
            ),
          ).toBeLessThan(0.05);
        }
        for (const hz of step.groundHazards) {
          expect(
            Math.hypot(
              hz.position.x - step.position.x,
              hz.position.y - step.position.y,
            ),
          ).toBeLessThan(0.05);
        }
      }
      pos = step.position;
      runtime = step.runtime;
      telegraphRemaining = step.telegraphRemainingSeconds;
      telegraphTarget = step.telegraphTarget;
      attackCooldown = step.attackCooldownSeconds;
      if (runtime.phase === "emerging") sawEmerging = true;
      if (step.aoeBursts.length > 0) sawEruptionBurst = true;
      if (step.groundHazards.some((h) => h.ownerTeam === "enemy")) {
        sawGroundHazard = true;
      }
      if (runtime.phase === "recovering") break;
    }

    expect(sawEmerging).toBe(true);
    expect(sawEruptionBurst).toBe(true);
    expect(sawGroundHazard).toBe(true);
    expect(runtime.phase).toBe("recovering");
    expect(runtime.isUntargetable).toBe(false);
  });

  it("enforces directional shield frontal blocking vs. flanking backstabs and armor plates", () => {
    const presetAegis = ENEMY_STARTER_PRESETS[2];
    if (!presetAegis) throw new Error("Missing Aegis preset");
    const aegis = cloneEnemyConstruct(presetAegis);
    // Facing right (angle 0)
    const runtime = {
      ...createInitialBehaviorRuntime(aegis, 1),
      shieldAngleRad: 0,
    };

    // Hit from front (+x): blocked by directional shield AND first armor plate
    const frontHit = evaluateIncomingDamageTraits(
      aegis,
      runtime,
      20,
      { x: 2, y: 0 },
      { x: 0, y: 0 },
      false,
    );
    expect(frontHit.finalDamage).toBeLessThan(6);
    expect(frontHit.knockbackMult).toBeLessThan(0.5);
    expect(frontHit.nextRuntime.armorPlatesRemaining).toBe(2);

    // Hit from behind (-x) with no armor plates left: full damage!
    const noPlatesRuntime = { ...runtime, armorPlatesRemaining: 0 };
    const backHit = evaluateIncomingDamageTraits(
      aegis,
      noPlatesRuntime,
      20,
      { x: -2, y: 0 },
      { x: 0, y: 0 },
      false,
    );
    expect(backHit.finalDamage).toBe(20);
    expect(backHit.knockbackMult).toBe(1);
  });

  it("reuses Power Lab drafts across ranged, beam, burst-zone, and defense families", () => {
    const nextIdRef = { value: 1 };

    const rangedSlot = createEnemyPowerSlotFromDraft({
      ...createDefaultSandboxDraft(),
      abilityFamily: "ranged",
      rangedKeys: ["coneTriple", "homing"],
    });
    const rangedOut = executeEnemyPowerSlot(
      rangedSlot,
      { x: 0, y: 0 },
      { x: 5, y: 0 },
      12,
      "#15803d",
      nextIdRef,
    );
    expect(rangedOut.projectiles.length).toBe(3);
    expect(rangedOut.projectiles[0]?.homingTurnRate).toBeGreaterThan(0);

    const beamSlot = createEnemyPowerSlotFromDraft({
      ...createDefaultSandboxDraft(),
      abilityFamily: "beam",
      beamKeys: ["multiCone"],
    });
    const beamOut = executeEnemyPowerSlot(
      beamSlot,
      { x: 0, y: 0 },
      { x: 5, y: 0 },
      12,
      "#0e7490",
      nextIdRef,
    );
    expect(beamOut.beamStrikes.length).toBe(2);

    const defSlot = createEnemyPowerSlotFromDraft({
      ...createDefaultSandboxDraft(),
      abilityFamily: "defense",
    });
    const defOut = executeEnemyPowerSlot(
      defSlot,
      { x: 0, y: 0 },
      { x: 5, y: 0 },
      12,
      "#1d4ed8",
      nextIdRef,
    );
    expect(defOut.barrierGain).toBeGreaterThan(0);
  });

  it("spawns custom constructs into GameplayState and triggers Splitter on death", () => {
    const presetShade = ENEMY_STARTER_PRESETS[3];
    if (!presetShade) throw new Error("Missing Shade preset");
    const shade = cloneEnemyConstruct(presetShade);
    expect(shade.interactionTraits).toContain("splitter");
    let g = createInitialGameplayState();
    g = { ...g, enemies: [] };
    g = spawnEnemyConstruct(g, shade, { x: 2, y: 0 });
    expect(g.enemies.length).toBe(1);
    const first = g.enemies[0];
    if (!first) throw new Error("Expected spawned enemy");
    expect(first.construct?.name).toBe(shade.name);

    // Kill the splitter construct via burn DoT in stepGameplayLoop
    const doomed = {
      ...first,
      burnDamagePerSecond: 200,
      burnRemainingSeconds: 2,
      burnTickAccumulator: 0.49,
      health: 1,
    };
    const stepped = stepGameplayLoop(
      { ...g, enemies: [doomed] },
      { x: -3, y: 0 },
      false,
      0.05,
      identityResolve,
    );
    // Original died and split into 2 mini constructs!
    expect(stepped.gameplay.enemies.length).toBe(2);
    expect(stepped.gameplay.enemies[0]?.name).toBe(`Mini ${shade.name}`);
    expect(stepped.gameplay.enemies[0]?.behaviorState?.splitGeneration).toBe(1);
  });

  it("supports enemy-only signature attacks: spiral-barrage, cross-volley, mortar-lob, and summon-adds", () => {
    const nextIdRef = { value: 1 };

    const spiralOut = executeEnemyPowerSlot(
      createEnemySignatureSlot("spiral-barrage"),
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      10,
      "#be185d",
      nextIdRef,
      1,
    );
    expect(spiralOut.projectiles.length).toBe(8);

    const crossPlus = executeEnemyPowerSlot(
      createEnemySignatureSlot("cross-volley"),
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      10,
      "#0e7490",
      nextIdRef,
      0,
    );
    const crossX = executeEnemyPowerSlot(
      createEnemySignatureSlot("cross-volley"),
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      10,
      "#0e7490",
      nextIdRef,
      1,
    );
    expect(crossPlus.projectiles.length).toBe(4);
    expect(crossX.projectiles.length).toBe(4);
    // Alternating + vs × angles differ by PI/4
    expect(crossPlus.projectiles[0]?.velocity.y).toBeCloseTo(0, 4);
    expect(Math.abs(crossX.projectiles[0]?.velocity.y ?? 0)).toBeGreaterThan(2);

    const mortarOut = executeEnemyPowerSlot(
      createEnemySignatureSlot("mortar-lob"),
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      10,
      "#dc2626",
      nextIdRef,
    );
    expect(mortarOut.aoeBursts.length).toBe(3);
    expect(mortarOut.groundHazards.length).toBe(3);

    const summonOut = executeEnemyPowerSlot(
      createEnemySignatureSlot("summon-adds"),
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      10,
      "#15803d",
      nextIdRef,
    );
    expect(summonOut.summonedAdds).toBe(2);
  });

  it("supports sticky web-shot volleys and sticky-webber trailing cobwebs", () => {
    const nextIdRef = { value: 1 };
    const webOut = executeEnemyPowerSlot(
      createEnemySignatureSlot("web-shot"),
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      10,
      "#6d28d9",
      nextIdRef,
    );
    expect(webOut.projectiles.length).toBe(3);
    expect(webOut.projectiles[0]?.slowRatio).toBeCloseTo(0.5, 2);
    expect(webOut.projectiles[0]?.spawnWebOnHit).toBe(true);

    const spider = cloneEnemyConstruct(ENEMY_STARTER_PRESETS[0]);
    spider.movementBehavior = "chase";
    spider.interactionTraits = ["sticky-webber"];
    const step = stepEnemyConstructBehavior({
      attackCooldownSeconds: 5,
      blueprint: spider,
      dt: 0.25,
      enemyPos: { x: 0, y: 0 },
      facing: 1,
      health: spider.stats.maxHealth,
      homePoint: { x: 0, y: 0 },
      maxHealth: spider.stats.maxHealth,
      nextIdRef,
      patrolPhase: 0,
      playerPos: { x: 4, y: 0 },
      resolveCollision: identityResolve,
      runtime: {
        ...createInitialBehaviorRuntime(spider, 1),
        hazardTrailCooldownSeconds: 0,
      },
      speedMult: 1,
      telegraphRemainingSeconds: 0,
      telegraphTarget: null,
    });
    expect(step.groundHazards.length).toBeGreaterThanOrEqual(1);
    expect(step.groundHazards[0]?.kind).toBe("web");
    expect(step.groundHazards[0]?.slowRatio).toBeCloseTo(0.5, 2);
  });

  it("enforces Stone Shell invulnerability and Mirror Carapace projectile reflection", () => {
    const voidstone = ENEMY_STARTER_PRESETS.find(
      (p) => p.id === "preset-voidstone-warden",
    );
    const mimic = ENEMY_STARTER_PRESETS.find(
      (p) => p.id === "preset-chest-mimic",
    );
    if (!voidstone || !mimic) throw new Error("Missing enemy-only presets");

    const shellRuntime = {
      ...createInitialBehaviorRuntime(voidstone, 1),
      isInvulnerableShell: true,
    };
    const shellHit = evaluateIncomingDamageTraits(
      voidstone,
      shellRuntime,
      30,
      { x: 2, y: 0 },
      { x: 0, y: 0 },
      false,
    );
    expect(shellHit.absorbed).toBe(true);
    expect(shellHit.finalDamage).toBe(0);
    expect(shellHit.feedbackText).toBe("STONE SHELL!");

    const mimicRuntime = createInitialBehaviorRuntime(mimic, 1);
    const reflHit = evaluateIncomingDamageTraits(
      mimic,
      mimicRuntime,
      15,
      { x: 3, y: 0 },
      { x: 0, y: 0 },
      false,
      true,
    );
    expect(reflHit.reflectedProjectile).toBe(true);
    expect(reflHit.absorbed).toBe(true);
  });

  it("runs Kamikaze self-destruct and Avenger ally-death escalation", () => {
    const bomber = ENEMY_STARTER_PRESETS.find(
      (p) => p.id === "preset-fuse-bomber",
    );
    const caller = ENEMY_STARTER_PRESETS.find(
      (p) => p.id === "preset-brood-caller",
    );
    if (!bomber || !caller) throw new Error("Missing presets");

    // 1. Kamikaze arms detonation when near player and self-destructs
    let runtime = createInitialBehaviorRuntime(bomber, 1);
    const nextIdRef = { value: 1 };
    const armStep = stepEnemyConstructBehavior({
      attackCooldownSeconds: 0,
      blueprint: bomber,
      dt: 0.1,
      enemyPos: { x: 1.2, y: 0 },
      facing: -1,
      health: bomber.stats.maxHealth,
      homePoint: { x: 0, y: 0 },
      maxHealth: bomber.stats.maxHealth,
      nextIdRef,
      patrolPhase: 0,
      playerPos: { x: 0, y: 0 },
      resolveCollision: identityResolve,
      runtime,
      speedMult: 1,
      telegraphRemainingSeconds: 0,
      telegraphTarget: null,
    });
    expect(armStep.runtime.phase).toBe("arming-detonate");
    runtime = armStep.runtime;
    const boomStep = stepEnemyConstructBehavior({
      attackCooldownSeconds: 0,
      blueprint: bomber,
      dt: 1.0,
      enemyPos: armStep.position,
      facing: -1,
      health: bomber.stats.maxHealth,
      homePoint: { x: 0, y: 0 },
      maxHealth: bomber.stats.maxHealth,
      nextIdRef,
      patrolPhase: 1,
      playerPos: { x: 0, y: 0 },
      resolveCollision: identityResolve,
      runtime,
      speedMult: 1,
      telegraphRemainingSeconds: armStep.telegraphRemainingSeconds,
      telegraphTarget: armStep.telegraphTarget,
    });
    expect(boomStep.runtime.selfDestructed).toBe(true);
    expect(boomStep.aoeBursts.length).toBe(1);

    // 2. Avenger escalates when a nearby ally dies
    let g = createInitialGameplayState();
    g = { ...g, enemies: [] };
    g = spawnEnemyConstruct(g, caller, { x: 2, y: 0 });
    g = spawnEnemyConstruct(g, bomber, { x: 3, y: 0 });
    const avenger = g.enemies[0];
    const ally = g.enemies[1];
    if (!avenger || !ally) throw new Error("Expected 2 enemies");
    const stepped = stepGameplayLoop(
      {
        ...g,
        enemies: [
          { ...avenger, health: 20 },
          {
            ...ally,
            burnDamagePerSecond: 200,
            burnRemainingSeconds: 2,
            burnTickAccumulator: 0.49,
            health: 1,
          },
        ],
      },
      { x: -5, y: 0 },
      false,
      0.05,
      identityResolve,
    );
    const survivingAvenger = stepped.gameplay.enemies[0];
    expect(survivingAvenger?.behaviorState?.avengerStacks).toBe(1);
    expect(survivingAvenger?.health).toBeGreaterThan(20);
  });

  it("forces spawned Enemy Lab constructs to immediately attack and rotate patterns", async () => {
    const { triggerEnemyConstructAttack } = await import(
      "../logic/gameplayLoop"
    );
    const { createEnemySignatureSlot } = await import("../logic/enemyLab");
    const preset = ENEMY_STARTER_PRESETS[0];
    if (!preset) throw new Error("Missing starter preset");
    const spiralBp = {
      ...cloneEnemyConstruct(preset),
      powerSlots: [createEnemySignatureSlot("spiral-barrage")],
    };
    let g = createInitialGameplayState();
    g = { ...g, enemies: [] };
    g = spawnEnemyConstruct(g, spiralBp, { x: 3, y: 0 });
    expect(g.projectiles).toHaveLength(0);

    const firstCast = triggerEnemyConstructAttack(g, { x: 0, y: 0 });
    expect(firstCast.triggeredCount).toBe(1);
    expect(firstCast.gameplay.projectiles).toHaveLength(8);
    expect(firstCast.gameplay.enemies[0]?.behaviorState?.patternStep).toBe(1);

    const secondCast = triggerEnemyConstructAttack(firstCast.gameplay, {
      x: 0,
      y: 0,
    });
    expect(secondCast.gameplay.projectiles).toHaveLength(16);
    expect(secondCast.gameplay.enemies[0]?.behaviorState?.patternStep).toBe(2);
  });

  it("exposes all 24 monster body silhouettes and 10 quick stat profiles", () => {
    expect(ALL_ENEMY_BODY_SHAPES.length).toBe(24);
    for (const shapeId of ALL_ENEMY_BODY_SHAPES) {
      const meta = ENEMY_BODY_SHAPE_CATALOG[shapeId];
      expect(meta.label.length).toBeGreaterThan(0);
      expect(meta.hint.length).toBeGreaterThan(0);
    }
    expect(ALL_ENEMY_STAT_PROFILES.length).toBe(10);
    for (const profId of ALL_ENEMY_STAT_PROFILES) {
      const prof = ENEMY_STAT_PROFILE_CATALOG[profId];
      expect(prof.stats.maxHealth).toBeGreaterThan(0);
      expect(prof.stats.attackDamage).toBeGreaterThan(0);
      expect(prof.scale).toBeGreaterThanOrEqual(0.7);
    }
  });

  it("honors movementTuning dials (chaseSpeedMult, moveWhileTelegraphing, patrolSpeedMult)", async () => {
    const { ENEMY_TEMPERAMENT_PRESETS, resolveMovementTuning } = await import(
      "../logic/enemyLab"
    );
    const preset = ENEMY_STARTER_PRESETS[0];
    if (!preset) throw new Error("Missing starter preset");

    const cautious = {
      ...cloneEnemyConstruct(preset),
      movementBehavior: "chase" as const,
      movementTuning: {
        ...ENEMY_TEMPERAMENT_PRESETS.cautious.tuning,
        patrolSpeedMult: 0,
      },
    };
    const relentless = {
      ...cloneEnemyConstruct(preset),
      movementBehavior: "chase" as const,
      movementTuning: { ...ENEMY_TEMPERAMENT_PRESETS.relentless.tuning },
    };
    expect(resolveMovementTuning(relentless).chaseSpeedMult).toBeGreaterThan(
      resolveMovementTuning(cautious).chaseSpeedMult,
    );

    const cautiousStep = stepEnemyConstructBehavior({
      attackCooldownSeconds: 5,
      blueprint: cautious,
      dt: 0.25,
      enemyPos: { x: 6, y: 0 },
      facing: -1,
      health: cautious.stats.maxHealth,
      homePoint: { x: 6, y: 0 },
      maxHealth: cautious.stats.maxHealth,
      nextIdRef: { value: 1 },
      patrolPhase: 0,
      playerPos: { x: 0, y: 0 },
      resolveCollision: identityResolve,
      runtime: createInitialBehaviorRuntime(cautious, 1, 0),
      speedMult: 1,
      telegraphRemainingSeconds: 0.5,
      telegraphTarget: { x: 0, y: 0 },
    });
    const relentlessStep = stepEnemyConstructBehavior({
      attackCooldownSeconds: 5,
      blueprint: relentless,
      dt: 0.25,
      enemyPos: { x: 6, y: 0 },
      facing: -1,
      health: relentless.stats.maxHealth,
      homePoint: { x: 6, y: 0 },
      maxHealth: relentless.stats.maxHealth,
      nextIdRef: { value: 1 },
      patrolPhase: 0,
      playerPos: { x: 0, y: 0 },
      resolveCollision: identityResolve,
      runtime: createInitialBehaviorRuntime(relentless, 1, 0),
      speedMult: 1,
      telegraphRemainingSeconds: 0.5,
      telegraphTarget: { x: 0, y: 0 },
    });
    expect(cautiousStep.position.x).toBe(6);
    expect(relentlessStep.position.x).toBeLessThan(6);

    const guardStep = stepEnemyConstructBehavior({
      attackCooldownSeconds: 0,
      blueprint: cautious,
      dt: 0.25,
      enemyPos: { x: 0, y: 0 },
      facing: 1,
      health: cautious.stats.maxHealth,
      homePoint: { x: 0, y: 0 },
      maxHealth: cautious.stats.maxHealth,
      nextIdRef: { value: 1 },
      patrolPhase: 1,
      playerPos: { x: 50, y: 0 },
      resolveCollision: identityResolve,
      runtime: createInitialBehaviorRuntime(cautious, 1, 0),
      speedMult: 1,
      telegraphRemainingSeconds: 0,
      telegraphTarget: null,
    });
    expect(guardStep.position).toEqual({ x: 0, y: 0 });
  });

  it("retains aggro through pursuitMemorySeconds, disengages past let-go range, and walks back home", () => {
    const preset = ENEMY_STARTER_PRESETS[0];
    if (!preset) throw new Error("Missing starter preset");
    const bp = {
      ...cloneEnemyConstruct(preset),
      movementBehavior: "chase" as const,
      movementTuning: {
        disengageRadius: 8,
        pursuitMemorySeconds: 2.0,
        returnHomeOnDisengage: true,
      },
      stats: {
        ...preset.stats,
        aggroRadius: 5,
        leashRadius: 12,
      },
    };

    // 1. Spot the player inside aggroRadius (4u <= 5u)
    const spotted = stepEnemyConstructBehavior({
      attackCooldownSeconds: 5,
      blueprint: bp,
      dt: 0.25,
      enemyPos: { x: 0, y: 0 },
      facing: 1,
      health: bp.stats.maxHealth,
      homePoint: { x: 0, y: 0 },
      maxHealth: bp.stats.maxHealth,
      nextIdRef: { value: 1 },
      patrolPhase: 0,
      playerPos: { x: 4, y: 0 },
      resolveCollision: identityResolve,
      runtime: createInitialBehaviorRuntime(bp, 1, 0),
      speedMult: 1,
      telegraphRemainingSeconds: 0,
      telegraphTarget: null,
    });
    expect(spotted.runtime.isAggroed).toBe(true);

    // 2. Player steps slightly outside aggroRadius (6.5u, inside disengageRadius 8u) — stays aggroed!
    const chasing = stepEnemyConstructBehavior({
      attackCooldownSeconds: 5,
      blueprint: bp,
      dt: 0.5,
      enemyPos: spotted.position,
      facing: 1,
      health: bp.stats.maxHealth,
      homePoint: { x: 0, y: 0 },
      maxHealth: bp.stats.maxHealth,
      nextIdRef: { value: 1 },
      patrolPhase: 0,
      playerPos: { x: 6.5, y: 0 },
      resolveCollision: identityResolve,
      runtime: spotted.runtime,
      speedMult: 1,
      telegraphRemainingSeconds: 0,
      telegraphTarget: null,
    });
    expect(chasing.runtime.isAggroed).toBe(true);

    // 3. After pursuitMemorySeconds elapses (2.0s total), drops aggro & walks back home
    const gaveUp = stepEnemyConstructBehavior({
      attackCooldownSeconds: 5,
      blueprint: bp,
      dt: 2.0,
      enemyPos: { x: 3, y: 0 },
      facing: 1,
      health: bp.stats.maxHealth,
      homePoint: { x: 0, y: 0 },
      maxHealth: bp.stats.maxHealth,
      nextIdRef: { value: 1 },
      patrolPhase: 0,
      playerPos: { x: 9.5, y: 0 },
      resolveCollision: identityResolve,
      runtime: chasing.runtime,
      speedMult: 1,
      telegraphRemainingSeconds: 0,
      telegraphTarget: null,
    });
    expect(gaveUp.runtime.isAggroed).toBe(false);
    expect(gaveUp.runtime.returningHome).toBe(true);

    const returning = stepEnemyConstructBehavior({
      attackCooldownSeconds: 5,
      blueprint: bp,
      dt: 0.25,
      enemyPos: gaveUp.position,
      facing: 1,
      health: bp.stats.maxHealth,
      homePoint: { x: 0, y: 0 },
      maxHealth: bp.stats.maxHealth,
      nextIdRef: { value: 1 },
      patrolPhase: 0,
      playerPos: { x: 15, y: 0 },
      resolveCollision: identityResolve,
      runtime: gaveUp.runtime,
      speedMult: 1,
      telegraphRemainingSeconds: 0,
      telegraphTarget: null,
    });
    expect(Math.abs(returning.position.x)).toBeLessThan(
      Math.abs(gaveUp.position.x),
    );
  });

  it("aligns telegraph geometry with actual attack hitboxes for every family and signature attack", () => {
    const base = cloneEnemyConstruct(ENEMY_STARTER_PRESETS[0]);
    base.movementBehavior = "chase";
    const enemyPos = { x: 3, y: 1 };
    const targetPos = { x: -2, y: 1 };

    // Pulse (aura-cast): centered on ENEMY, not player
    const pulseBp = {
      ...base,
      powerSlots: [
        createEnemyPowerSlotFromDraft({
          ...createDefaultSandboxDraft(),
          abilityFamily: "aura-cast",
          auraSizeMult: 1.2,
        }),
      ],
    };
    const pulseShape = buildEnemyTelegraphShape(
      pulseBp,
      createInitialBehaviorRuntime(pulseBp, 1),
      enemyPos,
      targetPos,
    );
    expect(pulseShape.kind).toBe("circle");
    if (pulseShape.kind === "circle") {
      expect(pulseShape.center).toEqual(enemyPos);
      expect(pulseShape.radius).toBeCloseTo(3.0, 4);
      expect(pulseShape.style).toBe("danger");
    }

    // Ward (defense): shield ring centered on ENEMY
    const wardBp = {
      ...base,
      powerSlots: [
        createEnemyPowerSlotFromDraft({
          ...createDefaultSandboxDraft(),
          abilityFamily: "defense",
        }),
      ],
    };
    const wardShape = buildEnemyTelegraphShape(
      wardBp,
      createInitialBehaviorRuntime(wardBp, 1),
      enemyPos,
      targetPos,
    );
    expect(wardShape.kind).toBe("circle");
    if (wardShape.kind === "circle") {
      expect(wardShape.center).toEqual(enemyPos);
      expect(wardShape.radius).toBe(ENEMY_ATTACK_GEOMETRY.defenseRadius);
      expect(wardShape.style).toBe("shield");
    }

    // Melee cleave: offset forward along aim direction; whirlwind: centered on ENEMY
    const meleeCleaveBp = {
      ...base,
      powerSlots: [
        createEnemyPowerSlotFromDraft({
          ...createDefaultSandboxDraft(),
          abilityFamily: "melee",
          meleeKeys: [],
        }),
      ],
    };
    const cleaveShape = buildEnemyTelegraphShape(
      meleeCleaveBp,
      createInitialBehaviorRuntime(meleeCleaveBp, 1),
      enemyPos,
      targetPos,
    );
    expect(cleaveShape.kind).toBe("circle");
    if (cleaveShape.kind === "circle") {
      expect(cleaveShape.center.x).toBeCloseTo(
        enemyPos.x - ENEMY_ATTACK_GEOMETRY.meleeForwardOffset,
        4,
      );
      expect(cleaveShape.radius).toBe(ENEMY_ATTACK_GEOMETRY.meleeRadius);
    }

    const meleeRingBp = {
      ...base,
      powerSlots: [
        createEnemyPowerSlotFromDraft({
          ...createDefaultSandboxDraft(),
          abilityFamily: "melee",
          meleeKeys: ["ringWhirlwind"],
        }),
      ],
    };
    const ringShape = buildEnemyTelegraphShape(
      meleeRingBp,
      createInitialBehaviorRuntime(meleeRingBp, 1),
      enemyPos,
      targetPos,
    );
    expect(ringShape.kind).toBe("circle");
    if (ringShape.kind === "circle") {
      expect(ringShape.center).toEqual(enemyPos);
      expect(ringShape.radius).toBe(ENEMY_ATTACK_GEOMETRY.meleeRingRadius);
    }

    // Burst-zone (area): centered on targetPos with exact burstRadius
    const areaBp = {
      ...base,
      powerSlots: [
        createEnemyPowerSlotFromDraft({
          ...createDefaultSandboxDraft(),
          abilityFamily: "burst-zone",
          burstRadius: 3.1,
        }),
      ],
    };
    const areaShape = buildEnemyTelegraphShape(
      areaBp,
      createInitialBehaviorRuntime(areaBp, 1),
      enemyPos,
      targetPos,
    );
    expect(areaShape.kind).toBe("circle");
    if (areaShape.kind === "circle") {
      expect(areaShape.center).toEqual(targetPos);
      expect(areaShape.radius).toBeCloseTo(3.1, 4);
    }

    // Beam twin cone: 2 full-length beam corridors from enemyPos
    const beamBp = {
      ...base,
      powerSlots: [
        createEnemyPowerSlotFromDraft({
          ...createDefaultSandboxDraft(),
          abilityFamily: "beam",
          beamKeys: ["multiCone"],
          beamWidth: 0.7,
        }),
      ],
    };
    const beamShape = buildEnemyTelegraphShape(
      beamBp,
      createInitialBehaviorRuntime(beamBp, 1),
      enemyPos,
      targetPos,
    );
    expect(beamShape.kind).toBe("rays");
    if (beamShape.kind === "rays") {
      expect(beamShape.style).toBe("beam");
      expect(beamShape.lines.length).toBe(2);
      expect(beamShape.lines[0]?.width).toBeCloseTo(0.7, 4);
      const len = Math.hypot(
        (beamShape.lines[0]?.to.x ?? 0) - enemyPos.x,
        (beamShape.lines[0]?.to.y ?? 0) - enemyPos.y,
      );
      expect(len).toBeCloseTo(ENEMY_ATTACK_GEOMETRY.beamRange, 4);
    }

    // Ranged coneTriple (3 rays)
    const coneBp = {
      ...base,
      powerSlots: [
        createEnemyPowerSlotFromDraft({
          ...createDefaultSandboxDraft(),
          abilityFamily: "ranged",
          rangedKeys: ["coneTriple"],
        }),
      ],
    };
    const coneShape = buildEnemyTelegraphShape(
      coneBp,
      createInitialBehaviorRuntime(coneBp, 1),
      enemyPos,
      targetPos,
    );
    expect(coneShape.kind).toBe("rays");
    if (coneShape.kind === "rays") expect(coneShape.lines.length).toBe(3);

    // Enemy-only signatures + alternating 2nd slot
    const multiBp = {
      ...base,
      powerSlots: [
        createEnemySignatureSlot("spiral-barrage"),
        createEnemySignatureSlot("mortar-lob"),
      ],
    };
    const rt0 = createInitialBehaviorRuntime(multiBp, 1);
    const s0 = buildEnemyTelegraphShape(multiBp, rt0, enemyPos, targetPos);
    expect(s0.kind).toBe("rays");
    if (s0.kind === "rays") expect(s0.lines.length).toBe(8);

    const s1 = buildEnemyTelegraphShape(
      multiBp,
      { ...rt0, nextPowerSlotIndex: 1 },
      enemyPos,
      targetPos,
    );
    expect(s1.kind).toBe("multi-circle");
    if (s1.kind === "multi-circle") {
      expect(s1.circles.length).toBe(3);
      expect(s1.circles[0]?.center).toEqual(targetPos);
    }

    // Cross volley rotates between + and ×
    const crossBp = {
      ...base,
      powerSlots: [createEnemySignatureSlot("cross-volley")],
    };
    const cPlus = buildEnemyTelegraphShape(
      crossBp,
      { ...rt0, patternStep: 0 },
      enemyPos,
      targetPos,
    );
    const cX = buildEnemyTelegraphShape(
      crossBp,
      { ...rt0, patternStep: 1 },
      enemyPos,
      targetPos,
    );
    expect(cPlus.kind).toBe("rays");
    expect(cX.kind).toBe("rays");
    if (cPlus.kind === "rays" && cX.kind === "rays") {
      expect(cPlus.lines[0]?.to.y).toBeCloseTo(enemyPos.y, 4);
      expect(Math.abs((cX.lines[0]?.to.y ?? 0) - enemyPos.y)).toBeGreaterThan(
        2,
      );
    }

    // Summon adds: purple circle centered on ENEMY
    const summonBp = {
      ...base,
      powerSlots: [createEnemySignatureSlot("summon-adds")],
    };
    const summonShape = buildEnemyTelegraphShape(
      summonBp,
      rt0,
      enemyPos,
      targetPos,
    );
    expect(summonShape.kind).toBe("circle");
    if (summonShape.kind === "circle") {
      expect(summonShape.center).toEqual(enemyPos);
      expect(summonShape.style).toBe("summon");
    }

    // Leap slam overrides power slot with landing zone circle
    const leapBp = { ...coneBp, movementBehavior: "leap-slam" as const };
    const leapShape = buildEnemyTelegraphShape(
      leapBp,
      { ...rt0, phase: "leaping", phaseTargetPos: { x: 0, y: 2 } },
      enemyPos,
      targetPos,
    );
    expect(leapShape.kind).toBe("circle");
    if (leapShape.kind === "circle") {
      expect(leapShape.center).toEqual({ x: 0, y: 2 });
      expect(leapShape.radius).toBe(ENEMY_ATTACK_GEOMETRY.leapSlamRadius);
    }
  });

  it("Training Dummy uses its visual set, never dies, holds damage until 3s idle, then reports total & resets", () => {
    const dummy = ENEMY_STARTER_PRESETS.find(
      (p) => p.id === "preset-target-dummy",
    );
    expect(dummy).toBeDefined();
    if (!dummy) return;

    let g = createInitialGameplayState();
    g = { ...g, enemies: [] };
    g = spawnEnemyConstruct(g, dummy, { x: 2, y: 0 }, 0);
    expect(g.enemies).toHaveLength(1);
    const spawned = g.enemies[0];
    expect(spawned?.maxHealth).toBe(2000);
    expect(spawned?.visualSet?.id).toBe("the-wanderers-enemy-training-dummy");

    // Lethal burn/damage clamps at 1 HP, never kills the dummy, and accumulates total damage
    g = {
      ...g,
      enemies: g.enemies.map((e) => ({
        ...e,
        burnDamagePerSecond: 5000,
        burnRemainingSeconds: 2,
        health: 10,
      })),
    };
    let stepped = stepGameplayLoop(g, { x: 0, y: 0 }, false, 0.1);
    for (let i = 0; i < 5; i += 1) {
      stepped = stepGameplayLoop(stepped.gameplay, { x: 0, y: 0 }, false, 0.1);
    }
    expect(stepped.gameplay.enemies).toHaveLength(1);
    expect(stepped.gameplay.enemies[0]?.health).toBeGreaterThanOrEqual(1);
    const trackedTotal =
      stepped.gameplay.enemies[0]?.behaviorState?.dummyTotalDamage ?? 0;
    expect(trackedTotal).toBeGreaterThan(0);

    // Does NOT heal while still inside the 3s damage window
    g = {
      ...stepped.gameplay,
      enemies: stepped.gameplay.enemies.map((e) => ({
        ...e,
        burnDamagePerSecond: 0,
        burnRemainingSeconds: 0,
        health: 500,
      })),
    };
    stepped = stepGameplayLoop(g, { x: 0, y: 0 }, false, 0.5);
    expect(stepped.gameplay.enemies[0]?.health).toBe(500);

    // After 3s without taking damage, reports cumulative damage, clears counter, and resets to full HP
    let cur = stepped.gameplay;
    let sawSummaryText = false;
    for (let i = 0; i < 35; i += 1) {
      cur = stepGameplayLoop(cur, { x: 0, y: 0 }, false, 0.1).gameplay;
      if (cur.floatingTexts.some((ft) => ft.text.startsWith("TOTAL "))) {
        sawSummaryText = true;
      }
    }
    expect(sawSummaryText).toBe(true);
    expect(cur.enemies[0]?.health).toBe(2000);
    expect(cur.enemies[0]?.behaviorState?.dummyTotalDamage ?? 0).toBe(0);
  });
});
