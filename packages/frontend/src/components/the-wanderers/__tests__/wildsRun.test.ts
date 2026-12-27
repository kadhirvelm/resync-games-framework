import { expect, test } from "bun:test";
import { createFogOfWar } from "../logic/fogOfWar";
import {
  createInitialGameplayState,
  type EnemyInstance,
  getXpForNextLevel,
  setEquippedAbilityAtSlot,
  stepGameplayLoop,
} from "../logic/gameplayLoop";
import {
  hydrateActiveRunSnapshot,
  serializeActiveRunSnapshot,
} from "../logic/homeTown";
import { castLivePower } from "../logic/livePower";
import { ELEMENTAL_REACTIONS } from "../logic/statusReactions";
import { createInitialWandererState } from "../logic/wandererSimulation";
import {
  checkGemCompatibilityForWeapon,
  compileWeaponToAbility,
  getWeaponGemById,
  grantWeaponToArsenal,
} from "../logic/weaponGems";
import {
  damageAfterArmor,
  enemyKillXp,
  relicDamageMultiplier,
  rollWildsCombatGearDrops,
} from "../logic/wildsRun";
import { generateSketchWorld, getRoomAtPoint } from "../logic/worldMap";

const world = generateSketchWorld();
/** Create a fresh solo deal with no gear carried from Haven. */
function run(seed: number) {
  return createInitialGameplayState(undefined, 1, null, seed);
}

/** Strike a single target via the same forged slot path used by live input. */
function spearHit(enemy: EnemyInstance) {
  const { gameplay, weapon } = grantWeaponToArsenal(run(42), "melee:spear");
  if (!weapon) throw new Error("Missing spear");
  const game = setEquippedAbilityAtSlot(
    { ...gameplay, enemies: [enemy] },
    0,
    compileWeaponToAbility(weapon),
  );
  const actor = {
    ...createInitialWandererState(world.bounds),
    position: { x: enemy.position.x - 1, y: enemy.position.y },
  };
  return castLivePower(game, actor, 0, { x: 1, y: 0 }, world).gameplay;
}

test("seeded acts keep Stage 1 gear rare (1 weapon + 1 compatible gem), escalate across Acts 2–3, and scale cleanly in co-op", () => {
  const openings = new Set<string>();
  const layouts = new Set<string>();
  const seenTrickKinds = new Set<string>();
  const seenPassiveIds = new Set<string>();
  for (let seed = 1; seed <= 64; seed++) {
    const game = run(seed);
    const weapons = game.weaponPickups ?? [];
    const gems = game.gemPickups ?? [];
    const ids = weapons.map((w) => w.baseId);
    // 5 distinct solo map weapons & 5 gems total: Act 1 (1+1), Act 2 (2+2), Act 3 (2+2)
    expect(new Set(ids).size).toBe(5);
    expect(gems).toHaveLength(5);
    expect(ids).not.toContain("melee:punch");
    openings.add(ids[0] ?? "");
    layouts.add(game.enemies.map((e) => e.construct?.id).join());

    // Act 1: 1 weapon in Root Armory + 1 compatible modifier gem in Spring of Roots
    const act1Weapons = weapons.filter((w) =>
      w.id.startsWith("zone-wpn-earth-"),
    );
    const act1Gems = gems.filter((g) => g.id.startsWith("zone-gem-earth-"));
    expect(act1Weapons).toHaveLength(1);
    expect(act1Gems).toHaveLength(1);
    const starterFamily = act1Weapons[0]?.baseId.split(":")[0] as
      | "beam"
      | "melee"
      | "ranged";
    const trick = getWeaponGemById(act1Gems[0]?.gemId ?? "");
    expect(trick).toBeDefined();
    expect(trick?.kind).not.toBe("status");
    expect(trick?.compatibleFamilies).toContain(starterFamily);
    if (trick) seenTrickKinds.add(trick.kind);

    // Acts 1 + 2 together cover all 3 weapon families
    expect(
      ids
        .slice(0, 3)
        .map((id) => id.split(":")[0])
        .sort(),
    ).toEqual(["beam", "melee", "ranged"]);

    // Acts 2 & 3 each deal an elemental reaction pair
    for (const [start, end] of [
      [1, 3],
      [3, 5],
    ] as const) {
      const keys = gems
        .slice(start, end)
        .map((g) => getWeaponGemById(g.gemId)?.key);
      expect(
        ELEMENTAL_REACTIONS.some(
          (r) => r.primary === keys[0] && r.secondary === keys[1],
        ),
      ).toBe(true);
    }

    // Pre-forged weapons scale across acts and every pre-installed gem is standalone-compatible
    expect(weapons[0]?.preInstalledGemIds).toBeUndefined();
    expect(weapons[2]?.preInstalledGemIds?.length).toBe(1);
    expect(weapons[3]?.preInstalledGemIds?.length).toBe(1);
    expect(weapons[4]?.preInstalledGemIds?.length).toBe(2);
    for (const wpn of weapons) {
      if (!wpn.preInstalledGemIds?.length) continue;
      const granted = grantWeaponToArsenal(game, wpn.baseId).weapon;
      expect(granted).toBeDefined();
      if (!granted) continue;
      for (const gemId of wpn.preInstalledGemIds) {
        const gemDef = getWeaponGemById(gemId);
        expect(gemDef).toBeDefined();
        if (gemDef) {
          expect(checkGemCompatibilityForWeapon(granted, gemDef).allowed).toBe(
            true,
          );
        }
      }
    }
    const caches = game.itemPickups.filter((i) => i.guardianId);
    expect(new Set(caches.map((c) => c.item.wildsTrait)).size).toBe(3);
    for (const c of caches) {
      const guard = game.enemies.find((e) => e.id === c.guardianId);
      expect(guard?.isAlpha).toBe(true);
      if (guard)
        expect(getRoomAtPoint(guard.position)).toBe(getRoomAtPoint(c.point));
    }
    const armories = game.itemPickups.filter((i) => !i.guardianId);
    expect(armories).toHaveLength(3);
    const armoryPassiveIds = armories.flatMap((a) =>
      (a.onPickup?.passives ?? []).map((p) => p.id),
    );
    expect(new Set(armoryPassiveIds).size).toBe(3);
    for (const pid of armoryPassiveIds) seenPassiveIds.add(pid);

    // Every initial Wilds loot deal contains all 3 Pack categories (consumable, valuable, ingredient)
    const lootCats = new Set(
      (game.lootPickups ?? []).map((l) => l.definition.category),
    );
    expect(lootCats.has("consumable")).toBe(true);
    expect(lootCats.has("valuable")).toBe(true);
    expect(lootCats.has("ingredient")).toBe(true);

    const coop = createInitialGameplayState(undefined, 4, null, seed);
    const coopPeer = createInitialGameplayState(undefined, 4, null, seed);
    // 4-player co-op preserves all 5 baseline slots + scales +3 single-copy weapons/gems per extra player (14 total)
    expect(coop.weaponPickups?.slice(0, 5)).toEqual(weapons);
    expect(coop.gemPickups?.slice(0, 5)).toEqual(gems);
    expect(coop.weaponPickups).toHaveLength(14);
    expect(coop.gemPickups).toHaveLength(14);
    expect(coop.weaponPickups).toEqual(coopPeer.weaponPickups);
    expect(coop.gemPickups).toEqual(coopPeer.gemPickups);
    expect(coop.itemPickups).toEqual(game.itemPickups);
  }
  expect(openings.size).toBeGreaterThan(15);
  expect(layouts.size).toBeGreaterThan(4);
  expect(seenTrickKinds.has("melee-behavior")).toBe(true);
  expect(seenTrickKinds.has("proj-behavior")).toBe(true);
  expect(seenPassiveIds.size).toBeGreaterThanOrEqual(10);

  // Regular Act 1 kills drop gems rarely (~2%), while Alpha elites always drop a modifier gem
  let act1Drops = 0;
  let act3Drops = 0;
  for (let i = 0; i < 400; i += 1) {
    act1Drops += rollWildsCombatGearDrops(
      77,
      `mob-a1-${i}`,
      { x: -160, y: 0 },
      false,
      false,
      (p) => p,
    ).gems.length;
    act3Drops += rollWildsCombatGearDrops(
      77,
      `mob-a3-${i}`,
      { x: 140, y: 0 },
      false,
      false,
      (p) => p,
    ).gems.length;
  }
  expect(act1Drops).toBeLessThanOrEqual(18);
  expect(act3Drops).toBeGreaterThan(act1Drops);
});

test("static kills alone earn each evolution before its boss without skipping a level beyond it", () => {
  const game = run(13);
  let bank = 0;
  let level = 1;
  const checkpoints = [];
  const floorRank = (x: number): number => {
    if (x <= -76) return 1;
    if (x <= 72) return 2;
    if (x <= 228) return 3;
    return 4;
  };
  for (const e of [...game.enemies].sort((a, b) => {
    const fa = floorRank(a.position.x);
    const fb = floorRank(b.position.x);
    if (fa !== fb) return fa - fb;
    if (a.isBoss !== b.isBoss) return a.isBoss ? 1 : -1;
    return a.position.x - b.position.x;
  })) {
    if (e.isBoss) checkpoints.push(level);
    bank += enemyKillXp(e);
    while (level < 30 && bank >= getXpForNextLevel(level)) {
      bank -= getXpForNextLevel(level);
      level++;
    }
  }
  expect(checkpoints).toEqual([10, 20, 30, 30]);
  // Hyperbolic armor curve (K = 80, capped at 65% DR, symmetric negative shred)
  expect(damageAfterArmor(100, 0)).toBe(100);
  expect(damageAfterArmor(100, 40)).toBe(67);
  expect(damageAfterArmor(100, 80)).toBe(50);
  expect(damageAfterArmor(100, 999)).toBe(35);
  expect(damageAfterArmor(100, -80)).toBe(150);
});

test("forge respects dormant bosses, wards, intermediate gates and final rebirth", () => {
  const bosses = run(42).enemies.filter((e) => e.isBoss);
  expect(bosses).toHaveLength(4);
  for (const boss of bosses) {
    const runtime = boss.bossRuntime;
    if (!runtime || !boss.encounterId) throw new Error("Missing boss runtime");
    expect(spearHit(boss).enemies[0]?.health).toBe(boss.maxHealth);
    const active = { ...boss, bossActivated: true, health: 1 };
    expect(
      spearHit({
        ...active,
        bossRuntime: { ...runtime, pylonEnemyIds: ["ward"] },
      }).enemies,
    ).toHaveLength(1);
    const finish = spearHit(active);
    if (boss.encounterId === "boss-final-archon") {
      expect(finish.runStatus).toBe("playing");
      expect(finish.enemies[0]?.health).toBe(1);
      expect(
        spearHit({
          ...active,
          bossRuntime: { ...runtime, rebirthTriggered: true },
        }).runStatus,
      ).toBe("victory");
    } else {
      expect(finish.runStatus).toBe("playing");
      expect(finish.defeatedEncounterIds).toContain(boss.encounterId);
      const afterStep = stepGameplayLoop(
        finish,
        boss.position,
        false,
        0.02,
      ).gameplay;
      expect(
        afterStep.lootPickups?.filter((p) => p.id.startsWith("enemy-drop-")),
      ).toHaveLength(2);
      expect(
        afterStep.weaponPickups?.some((p) => p.id === `boss-wpn-${boss.id}`),
      ).toBe(true);
      expect(
        afterStep.gemPickups?.some((p) => p.id === `boss-gem-${boss.id}`),
      ).toBe(true);
    }
  }
});

test("alpha kills pay the same XP by status or spear and only release the relic after the hunt", () => {
  const game = run(44);
  const cache = game.itemPickups.find((c) => c.guardianId === "frost-warden-1");
  const guard = game.enemies.find((e) => e.id === cache?.guardianId);
  if (!cache?.item.wildsTrait || !guard) throw new Error("Missing alpha");
  const weak = {
    ...guard,
    burnDamagePerSecond: 50,
    burnRemainingSeconds: 2,
    burnTickAccumulator: 0.49,
    health: 1,
  };
  const tick = stepGameplayLoop(
    { ...game, enemies: [weak] },
    cache.point,
    false,
    0.03,
  ).gameplay;
  const stab = spearHit(weak);
  expect(tick.level).toBe(stab.level);
  expect(tick.xp).toBe(stab.xp);
  expect(tick.unspentStatPoints).toBe(stab.unspentStatPoints);
  expect(tick.collectedItems).toHaveLength(0);
  // Hoarfrost Warden holds its full Alpha death animation before releasing the relic.
  let afterDeath = { ...tick, hitStopSeconds: 0 };
  for (let i = 0; i < 40; i += 1) {
    afterDeath = stepGameplayLoop(
      { ...afterDeath, hitStopSeconds: 0 },
      cache.point,
      false,
      0.05,
    ).gameplay;
  }
  expect(afterDeath.stats.wildsTraits).toContain(cache.item.wildsTrait);
  expect(relicDamageMultiplier(["hunt", "giant"], weak)).toBeCloseTo(1.45);
  expect(relicDamageMultiplier(["hunt", "giant"], guard)).toBeCloseTo(1.15);
});

test("bookmark keeps the roll, earned trait, armory passive, and claimed gear on reload", () => {
  const game = run(42);
  const item = game.itemPickups.find((p) => p.guardianId);
  const armory = game.itemPickups.find((p) => !p.guardianId);
  const armoryPassive = armory?.onPickup?.passives?.[0];
  if (!item?.item.wildsTrait || !armory || !armoryPassive)
    throw new Error("Missing relic or armory passive");
  const actor = createInitialWandererState(world.bounds);
  const snapshot = serializeActiveRunSnapshot(
    {
      ...game,
      collectedItems: [item.item, armory.item],
      foragePickups: game.foragePickups.slice(1),
      gemPickups: game.gemPickups?.slice(1),
      itemPickups: game.itemPickups.filter((p) => p !== item && p !== armory),
      passives: [armoryPassive],
      weaponPickups: game.weaponPickups?.slice(1),
    },
    actor,
    createFogOfWar(world.bounds, actor.position),
  );
  const fresh = run(snapshot.wildsSeed ?? 0);
  const restored = hydrateActiveRunSnapshot(
    snapshot,
    fresh,
    actor,
    world.bounds,
  ).gameplay;
  expect(restored.weaponPickups).toEqual(game.weaponPickups?.slice(1));
  expect(restored.gemPickups).toEqual(game.gemPickups?.slice(1));
  expect(restored.foragePickups).toEqual(game.foragePickups.slice(1));
  expect(restored.stats.wildsTraits).toContain(item.item.wildsTrait);
  expect(restored.passives.some((p) => p.id === armoryPassive.id)).toBe(true);
});

test("phase roars give a full warning before resolving against the player's new position", () => {
  const game = run(43);
  const boss = game.enemies.find((e) => e.id === "boss-meadow-golem");
  if (!boss) throw new Error("Missing Golem");
  let current: typeof game = {
    ...game,
    enemies: [
      {
        ...boss,
        bossActivated: true,
        health: Math.floor(boss.maxHealth * 0.6),
      },
    ],
  };
  for (let frame = 0; frame < 10; frame++) {
    const step = stepGameplayLoop(current, boss.position, false, 0.1);
    expect(step.playerDamageTaken).toBe(0);
    expect(step.gameplay.enemies[0]?.bossRuntime?.chargingRoar).toBe(true);
    current = step.gameplay;
  }
  const hit = stepGameplayLoop(current, boss.position, false, 0.1);
  expect(hit.playerDamageTaken).toBeGreaterThan(0);
  const escaped = stepGameplayLoop(
    current,
    { x: boss.position.x - 5, y: boss.position.y },
    false,
    0.1,
  );
  expect(escaped.playerDamageTaken).toBe(0);
});
