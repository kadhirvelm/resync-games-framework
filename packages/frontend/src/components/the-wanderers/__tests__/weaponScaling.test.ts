import { describe, expect, test } from "bun:test";
import {
  allocateStatPoint,
  castEquippedAbility,
  createInitialGameplayState,
} from "../logic/gameplayLoop";
import { compilePowerRecipe } from "../logic/powerLab/compiler";
import {
  compileWeaponToAbility,
  computeAbilityStatBreakdowns,
  computeDefenseScaledBarrier,
  computeScaledCooldownSeconds,
  computeWeaponDefenseBonus,
  equipWeaponToSlot,
  getEquippedWeaponDefenseBonus,
  grantWeaponToArsenal,
  WEAPON_BASE_LIST,
  type WeaponBaseDefinition,
  type WeaponInstance,
} from "../logic/weaponGems";

/** Builds a clean `WeaponInstance` for unit tests from a catalog definition. */
function makeWeapon(def: WeaponBaseDefinition, id: string): WeaponInstance {
  return {
    baseId: def.id,
    color: def.color,
    equippedSlot: null,
    family: def.family,
    instanceId: id,
    name: def.name,
    sockets: [null, null, null],
    weaponKey: def.weaponKey,
  };
}

/** Allocates `count` points into `stat` by granting level-up points first. */
function withAllocatedStat(
  stat: "attack" | "defense" | "speed",
  count: number,
) {
  let game = {
    ...createInitialGameplayState(),
    unspentStatPoints: count,
  };
  for (let i = 0; i < count; i += 1) {
    game = allocateStatPoint(game, stat).gameplay;
  }
  return game;
}

describe("Weapon & Character Stat Scaling", () => {
  test("every weapon scales Damage with Character Attack and matches breakdown totals", () => {
    const baseGame = withAllocatedStat("attack", 0);
    const highAtkGame = withAllocatedStat("attack", 5);
    expect(highAtkGame.stats.attackDamage).toBeGreaterThan(
      baseGame.stats.attackDamage,
    );

    for (const def of WEAPON_BASE_LIST) {
      const inst = makeWeapon(def, `test-${def.id}`);
      const ability = compileWeaponToAbility(inst);
      expect(ability.powerRecipe).toBeDefined();
      if (!ability.powerRecipe) continue;

      const baseCompiled = compilePowerRecipe(ability.powerRecipe, baseGame);
      const scaledCompiled = compilePowerRecipe(
        ability.powerRecipe,
        highAtkGame,
      );
      expect(scaledCompiled.modifiedDamage).toBeGreaterThan(
        baseCompiled.modifiedDamage,
      );

      const summary = computeAbilityStatBreakdowns(ability, highAtkGame, inst);
      const shots = Math.max(1, Math.round(scaledCompiled.shotCount || 1));
      const expectedTotal =
        Math.max(1, Math.round(scaledCompiled.modifiedDamage)) * shots;

      expect(summary.effectiveDamage).toBe(expectedTotal);
      expect(summary.weaponBaseDamage).toBeLessThan(expectedTotal);
      expect(summary.breakdowns.primary.rows.length).toBeGreaterThanOrEqual(2);
      expect(summary.breakdowns.primary.totalValue).toContain(
        `${expectedTotal} dmg`,
      );
    }
  });

  test("multi-hit weapons display per-hit ×count and total damage in practice", () => {
    const highAtkGame = withAllocatedStat("attack", 4);
    const daggersDef = WEAPON_BASE_LIST.find(
      (w) => w.id === "melee:twin-daggers",
    );
    expect(daggersDef).toBeDefined();
    if (!daggersDef) return;
    const daggers = makeWeapon(daggersDef, "daggers-1");

    const ability = compileWeaponToAbility(daggers);
    const summary = computeAbilityStatBreakdowns(ability, highAtkGame, daggers);
    expect(summary.primaryValue).toContain("×2");
    expect(summary.breakdowns.primary.totalLabel).toBe(
      "In practice (all hits)",
    );
  });

  test("every weapon scales Defense with Character Defense and contributes to equipped loadout", () => {
    const baseGame = withAllocatedStat("defense", 0);
    const highDefGame = withAllocatedStat("defense", 5);
    expect(highDefGame.stats.defense).toBe(15);

    for (const def of WEAPON_BASE_LIST) {
      const inst = makeWeapon(def, `def-${def.id}`);

      const baseEval = computeWeaponDefenseBonus(inst, baseGame.stats);
      const scaledEval = computeWeaponDefenseBonus(inst, highDefGame.stats);
      expect(baseEval.baseDefense).toBeGreaterThanOrEqual(1);
      expect(scaledEval.fromCharacterDefense).toBeGreaterThan(0);
      expect(scaledEval.effectiveDefense).toBe(
        baseEval.baseDefense + scaledEval.fromCharacterDefense,
      );

      const ability = compileWeaponToAbility(inst);
      const summary = computeAbilityStatBreakdowns(ability, highDefGame, inst);
      expect(summary.defenseValue).toBe(`+${scaledEval.effectiveDefense}`);
      expect(summary.breakdowns.defense?.totalValue).toBe(
        `+${scaledEval.effectiveDefense} DEF`,
      );
    }

    // Equipping a Shield raises active loadout defense bonus above starter Punch
    const starterBonus = getEquippedWeaponDefenseBonus(highDefGame);
    const granted = grantWeaponToArsenal(highDefGame, "melee:shield");
    expect(granted.weapon).not.toBeNull();
    if (!granted.weapon) return;
    const equipped = equipWeaponToSlot(
      granted.gameplay,
      granted.weapon.instanceId,
      2,
    );
    expect(getEquippedWeaponDefenseBonus(equipped)).toBeGreaterThan(
      starterBonus,
    );

    // Barrier abilities scale with Defense
    expect(computeDefenseScaledBarrier(20, highDefGame.stats)).toBeGreaterThan(
      computeDefenseScaledBarrier(20, baseGame.stats),
    );
  });

  test("every weapon scales Cooldown with Character Speed in compiler, combat cast, and breakdown", () => {
    const baseGame = withAllocatedStat("speed", 0);
    const fastGame = withAllocatedStat("speed", 4);
    expect(fastGame.stats.attackCooldownMultiplier).toBeLessThan(
      baseGame.stats.attackCooldownMultiplier,
    );

    const granted = grantWeaponToArsenal(fastGame, "melee:greatsword");
    const greatsword = granted.weapon;
    expect(greatsword).not.toBeNull();
    if (!greatsword) return;

    const ability = compileWeaponToAbility(greatsword);
    expect(ability.powerRecipe).toBeDefined();
    if (!ability.powerRecipe) return;

    const baseCompiled = compilePowerRecipe(ability.powerRecipe, baseGame);
    const fastCompiled = compilePowerRecipe(ability.powerRecipe, fastGame);
    expect(fastCompiled.cooldownSeconds).toBeLessThan(
      baseCompiled.cooldownSeconds,
    );

    const baseSummary = computeAbilityStatBreakdowns(
      ability,
      baseGame,
      greatsword,
    );
    const fastSummary = computeAbilityStatBreakdowns(
      ability,
      fastGame,
      greatsword,
    );
    expect(fastSummary.cooldownSeconds).toBeLessThan(
      baseSummary.cooldownSeconds,
    );
    expect(fastSummary.cooldown).toBe(
      `${computeScaledCooldownSeconds(ability.cooldownSeconds, fastGame.stats).toFixed(2)}s`,
    );

    // Casting the equipped weapon applies the Speed-scaled cooldown
    const slottedFast = equipWeaponToSlot(
      granted.gameplay,
      greatsword.instanceId,
      2,
    );
    const castResult = castEquippedAbility(
      slottedFast,
      2,
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      100,
      (p) => p,
      () => 0.5,
    );
    expect(castResult.gameplay.abilityCooldowns[ability.id]).toBe(
      computeScaledCooldownSeconds(ability.cooldownSeconds, fastGame.stats),
    );
  });
});
