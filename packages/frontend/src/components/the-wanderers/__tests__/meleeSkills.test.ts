import { describe, expect, test } from "bun:test";
import {
  addMeleeModifiers,
  BASIC_ATTACK_COOLDOWN_SECONDS,
  createInitialGameplayState,
  stepGameplayLoop,
  triggerBasicAttack,
} from "../logic/gameplayLoop";
import {
  advanceMeleeCharge,
  applyChargeToMeleeSpec,
  BASE_MELEE_SKILL_SPEC,
  beginMeleeCharge,
  composeMeleeSpec,
  computeMeleeStrikeOffsets,
  getMeleeChargeRatio,
  MELEE_MODIFIER_PRESETS,
  resolveMeleeSpecFromRecipeNodes,
  rollCriticalHit,
} from "../logic/meleeSkills";

describe("meleeSkills", () => {
  test("1. hold-to-charge is opt-in via Charge Strike modifier and scales damage, reach, knockback, and crit", () => {
    expect(BASE_MELEE_SKILL_SPEC.charge).toBeNull();
    const chargeableSpec = composeMeleeSpec(BASE_MELEE_SKILL_SPEC, [
      MELEE_MODIFIER_PRESETS.chargeStrike,
    ]);
    const start = beginMeleeCharge(chargeableSpec, { x: 1, y: 0 });
    expect(getMeleeChargeRatio(start)).toBe(0);

    const full = advanceMeleeCharge(start, 1.0, { x: 1, y: 0 });
    expect(getMeleeChargeRatio(full)).toBe(1);

    const charged = applyChargeToMeleeSpec(
      chargeableSpec,
      getMeleeChargeRatio(full),
    );
    expect(charged.damageMultiplier).toBeGreaterThan(
      chargeableSpec.damageMultiplier,
    );
    expect(charged.rangeMultiplier).toBeGreaterThan(
      chargeableSpec.rangeMultiplier,
    );
    expect(charged.knockbackMultiplier).toBeGreaterThan(
      chargeableSpec.knockbackMultiplier,
    );
    expect(charged.critChance).toBeGreaterThan(chargeableSpec.critChance);
    expect(charged.fullCircle).toBe(false);
  });

  test("2. multi-strike supports cone, cross, ring, and staggered flurry patterns", () => {
    const cone = computeMeleeStrikeOffsets(
      { count: 3, pattern: "cone", spreadRad: 0.8, staggerSeconds: 0.08 },
      0,
    );
    expect(cone).toHaveLength(3);
    expect(cone[0]?.angle).toBeCloseTo(-0.4, 5);
    expect(cone[2]?.angle).toBeCloseTo(0.4, 5);

    const cross = computeMeleeStrikeOffsets(
      { count: 2, pattern: "cross", spreadRad: 0.8, staggerSeconds: 0.08 },
      0,
    );
    expect(cross).toHaveLength(2);
    expect(cross[0]?.sweepDirection).toBe(1);
    expect(cross[1]?.sweepDirection).toBe(-1);

    const ring = computeMeleeStrikeOffsets(
      { count: 4, pattern: "ring", spreadRad: 0, staggerSeconds: 0 },
      0,
    );
    expect(ring).toHaveLength(4);
    expect(ring[2]?.angle).toBeCloseTo(Math.PI, 5);

    const flurry = computeMeleeStrikeOffsets(
      { count: 3, pattern: "flurry", spreadRad: 0, staggerSeconds: 0.075 },
      0,
    );
    expect(flurry[0]?.delaySeconds).toBe(0);
    expect(flurry[1]?.delaySeconds).toBeCloseTo(0.075, 5);
    expect(flurry[2]?.delaySeconds).toBeCloseTo(0.15, 5);
  });

  test("3-8. composes range, speed, power, crit, status effects, and knockback cleanly", () => {
    const spec = composeMeleeSpec(BASE_MELEE_SKILL_SPEC, [
      MELEE_MODIFIER_PRESETS.wideCleave,
      MELEE_MODIFIER_PRESETS.fastSwings,
      MELEE_MODIFIER_PRESETS.greatswordPower,
      MELEE_MODIFIER_PRESETS.critEdge,
      MELEE_MODIFIER_PRESETS.bleedEdge,
      MELEE_MODIFIER_PRESETS.stunSlam,
      MELEE_MODIFIER_PRESETS.heavyKnockback,
    ]);

    expect(spec.rangeMultiplier).toBeCloseTo(1.45, 5);
    expect(spec.speedMultiplier).toBeCloseTo(1.35, 5);
    expect(spec.damageMultiplier).toBeCloseTo(1.45, 5);
    expect(spec.flatDamageBonus).toBe(4);
    expect(spec.critChance).toBeCloseTo(
      BASE_MELEE_SKILL_SPEC.critChance + 0.25,
      5,
    );
    expect(spec.critMultiplier).toBeCloseTo(
      BASE_MELEE_SKILL_SPEC.critMultiplier + 0.4,
      5,
    );
    expect(spec.statusEffects.map((s) => s.kind).sort()).toEqual([
      "bleed",
      "stun",
    ]);
    expect(spec.knockbackMultiplier).toBeCloseTo(1.85, 5);

    const guaranteedCrit = rollCriticalHit(20, 0.5, 2.0, () => 0.1);
    expect(guaranteedCrit.isCrit).toBe(true);
    expect(guaranteedCrit.damage).toBe(40);
  });

  test("gameplayLoop applies crit, bleed, stun telegraph interrupt, knockback, speed, and flurry", () => {
    let state = addMeleeModifiers(createInitialGameplayState(), [
      { kind: "range", multiplier: 1.5 },
      { kind: "speed", multiplier: 1.5 },
      { bonusChance: 1.0, bonusMultiplier: 0.5, kind: "crit" },
      {
        effect: { durationSeconds: 2.5, kind: "bleed", magnitude: 10 },
        kind: "status",
      },
      {
        effect: { durationSeconds: 1.2, kind: "stun", magnitude: 1 },
        kind: "status",
      },
      { kind: "knockback", multiplier: 2.0 },
      {
        count: 2,
        kind: "multi-strike",
        pattern: "flurry",
        staggerSeconds: 0.06,
      },
    ]);

    const boss = state.enemies.find((e) => e.isBoss);
    expect(boss).toBeDefined();
    if (!boss) return;

    // Prime boss telegraph so we can confirm stun cancels it
    state = {
      ...state,
      enemies: state.enemies.map((e) =>
        e.id === boss.id
          ? {
              ...e,
              telegraphRemainingSeconds: 0.4,
              telegraphTarget: { ...boss.position },
            }
          : e,
      ),
    };

    const playerPos = { x: boss.position.x - 2.2, y: boss.position.y };
    const atk = triggerBasicAttack(state, playerPos, { x: 1, y: 0 }, (p) => p, {
      rng: () => 0.01,
    });
    expect(atk.events).toContain("crit");
    expect(atk.gameplay.pendingMeleeStrikes).toHaveLength(1);
    expect(atk.gameplay.attackCooldownSeconds).toBeLessThan(
      BASIC_ATTACK_COOLDOWN_SECONDS,
    );

    const hitBoss = atk.gameplay.enemies.find((e) => e.id === boss.id);
    expect(hitBoss).toBeDefined();
    if (!hitBoss) return;
    expect(hitBoss.bleedRemainingSeconds).toBeGreaterThan(0);
    expect(hitBoss.stunRemainingSeconds).toBeGreaterThan(0);
    expect(hitBoss.telegraphRemainingSeconds).toBe(0);
    expect(hitBoss.position.x).toBeGreaterThan(boss.position.x);

    // First step clears the crit hit-stop, second step fires the follow-up flurry strike
    const afterFreeze = stepGameplayLoop(atk.gameplay, playerPos, false, 0.06);
    const step = stepGameplayLoop(afterFreeze.gameplay, playerPos, false, 0.08);
    expect(step.gameplay.pendingMeleeStrikes).toHaveLength(0);
    expect(step.events).toContain("attack");
  });

  test("composes weapon archetypes (spear, nunchucks, scythe) with attributes and status on hit", () => {
    const spear = composeMeleeSpec(BASE_MELEE_SKILL_SPEC, [
      { kind: "weapon", weaponKind: "spear" },
      MELEE_MODIFIER_PRESETS.wideCleave,
      {
        effect: { durationSeconds: 2.5, kind: "burn", magnitude: 6 },
        kind: "status",
      },
    ]);
    expect(spear.weaponKind).toBe("spear");
    expect(spear.rangeMultiplier).toBeGreaterThan(2.0);
    expect(spear.widthMultiplier).toBeLessThan(1.0);
    expect(spear.statusEffects.map((s) => s.kind)).toEqual(["burn"]);

    const nunchucks = composeMeleeSpec(BASE_MELEE_SKILL_SPEC, [
      { kind: "weapon", weaponKind: "nunchucks" },
    ]);
    expect(nunchucks.weaponKind).toBe("nunchucks");
    expect(nunchucks.multiStrike.pattern).toBe("flurry");
    expect(nunchucks.multiStrike.count).toBe(3);

    const scythe = composeMeleeSpec(BASE_MELEE_SKILL_SPEC, [
      { kind: "weapon", weaponKind: "scythe" },
      MELEE_MODIFIER_PRESETS.heavyKnockback,
    ]);
    expect(scythe.weaponKind).toBe("scythe");
    expect(scythe.knockbackMultiplier).toBeLessThan(0);

    // Verify scythe actually pulls an enemy closer toward the player
    const baseState = addMeleeModifiers(createInitialGameplayState(), [
      { kind: "weapon", weaponKind: "scythe" },
    ]);
    const boss = baseState.enemies.find((e) => e.isBoss);
    expect(boss).toBeDefined();
    if (!boss) return;
    const state = {
      ...baseState,
      enemies: baseState.enemies.map((e) =>
        e.id === boss.id ? { ...e, bossActivated: true } : e,
      ),
    };
    const playerPos = { x: boss.position.x - 2.2, y: boss.position.y };
    const atk = triggerBasicAttack(state, playerPos, { x: 1, y: 0 }, (p) => p);
    const pulledBoss = atk.gameplay.enemies.find((e) => e.id === boss.id);
    expect(pulledBoss).toBeDefined();
    if (!pulledBoss) return;
    expect(pulledBoss.position.x).toBeLessThan(boss.position.x);
    expect(
      atk.gameplay.activeEffects.some((e) => e.weaponKind === "scythe"),
    ).toBe(true);
  });

  test("resolves per-weapon melee spec and charge timing from recipe nodes", () => {
    expect(resolveMeleeSpecFromRecipeNodes(BASE_MELEE_SKILL_SPEC)).toBe(
      BASE_MELEE_SKILL_SPEC,
    );
    const resolved = resolveMeleeSpecFromRecipeNodes(BASE_MELEE_SKILL_SPEC, [
      { featureId: "melee-weapon:scythe" },
      { featureId: "melee-preset:chargeStrike" },
    ]);
    expect(resolved.weaponKind).toBe("scythe");
    expect(resolved.charge).not.toBeNull();
    expect(resolved.charge?.maxChargeSeconds).toBe(
      MELEE_MODIFIER_PRESETS.chargeStrike.maxChargeSeconds,
    );
    expect(resolved.charge?.minChargeSeconds).toBe(
      MELEE_MODIFIER_PRESETS.chargeStrike.minChargeSeconds,
    );
    const charge = beginMeleeCharge(resolved, { x: 1, y: 0 });
    expect(charge.maxChargeSeconds).toBe(
      MELEE_MODIFIER_PRESETS.chargeStrike.maxChargeSeconds,
    );
  });
});
