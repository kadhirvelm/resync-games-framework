import { describe, expect, test } from "bun:test";
import {
  BOSS_PREVIEW_PRESETS,
  buildBossPreviewState,
  FLOOR_1_EARTH_CREATURE_PREVIEWS,
  FLOOR_2_FROST_CREATURE_PREVIEWS,
  FLOOR_PREVIEW_GROUPS,
  GUARDIAN_PREVIEW_PRESETS,
  getBossPreviewPreset,
} from "../logic/bossPreview";
import {
  ALPHA_DEATH_DURATION_SECONDS,
  type GameplayState,
  getEquippedAbilityInSlot,
  isBossDormant,
  stepGameplayLoop,
  triggerBasicAttack,
} from "../logic/gameplayLoop";
import { castLivePower } from "../logic/livePower";
import { createInitialWandererState } from "../logic/wandererSimulation";
import { generateSketchWorld } from "../logic/worldMap";

describe("bossPreview", () => {
  const world = generateSketchWorld();

  test("covers all 4 Wilds bosses with tier-matched levels, evolutions, and weapons", () => {
    expect(BOSS_PREVIEW_PRESETS.map((p) => p.bossId)).toEqual([
      "boss-meadow-golem",
      "zone-boss-frost-colossus",
      "zone-boss-ember-wyrm",
      "zone-boss-final-archon",
    ]);

    for (const preset of BOSS_PREVIEW_PRESETS) {
      const { gameplay, spawnPoint } = buildBossPreviewState(preset, world);
      expect(gameplay.level).toBe(preset.level);
      expect(gameplay.evolutionTier).toBe(preset.evolutionTier);
      expect(gameplay.affinityPath).toBe(preset.affinity);
      expect(gameplay.collectedItems.length).toBe(preset.itemIds.length);
      expect(gameplay.pendingEvolutionChoice).toBe(false);

      // LMB, Q, and E slots should all be equipped with compiled weapons.
      expect(getEquippedAbilityInSlot(gameplay, 0)).not.toBeNull();
      expect(getEquippedAbilityInSlot(gameplay, 2)).not.toBeNull();
      expect(getEquippedAbilityInSlot(gameplay, 3)).not.toBeNull();

      // Target boss spawns dormant, full HP, right ahead of the spawn point.
      const targetBoss = gameplay.enemies.find((e) => e.id === preset.bossId);
      expect(targetBoss).toBeDefined();
      expect(targetBoss ? isBossDormant(targetBoss) : false).toBe(true);
      expect(targetBoss?.health).toBe(targetBoss?.maxHealth);
      expect(spawnPoint.x).toBeLessThan(preset.bossPoint.x);
      expect(
        Math.hypot(
          spawnPoint.x - preset.bossPoint.x,
          spawnPoint.y - preset.bossPoint.y,
        ),
      ).toBeGreaterThan(preset.arenaRadius);
    }
  });

  test("includes Alpha Bramble Sprite guardian preview cycling all 3 attack patterns", () => {
    const preset = getBossPreviewPreset("sprite-3");
    expect(preset).toBeDefined();
    expect(GUARDIAN_PREVIEW_PRESETS.map((p) => p.bossId)).toEqual([
      "sprite-3",
      "frost-warden-1",
      "fire-phoenix-1",
      "fire-brute-1",
    ]);
    if (!preset) return;

    const { gameplay, spawnPoint } = buildBossPreviewState(preset, world);
    expect(gameplay.level).toBe(5);
    expect(gameplay.evolutionTier).toBe(0);
    expect(gameplay.affinityPath).toBeNull();
    const guardian = gameplay.enemies.find((e) => e.id === "sprite-3");
    expect(guardian).toBeDefined();
    expect(guardian?.isAlpha).toBe(true);
    expect(guardian?.visualSet?.id).toBe(
      "the-wanderers-enemy-alpha-bramble-sprite",
    );
    expect(spawnPoint.x).toBeLessThan(preset.bossPoint.x);

    // Cycle through all 3 signature attacks at close range and verify slot + hazard/projectile output
    let sim = {
      ...gameplay,
      enemies: guardian ? [{ ...guardian, attackCooldownSeconds: 0 }] : [],
    };
    const fightPos = { x: preset.bossPoint.x - 3.2, y: preset.bossPoint.y };

    // Helper to step realistic fixed-timestep frames (stepGameplayLoop clamps dt per tick)
    const stepFor = (state: typeof gameplay, seconds: number) => {
      let cur = state;
      const steps = Math.ceil(seconds / 0.05);
      for (let i = 0; i < steps; i += 1) {
        cur = stepGameplayLoop(cur, fightPos, false, 0.05).gameplay;
      }
      return cur;
    };

    // Pattern 0 -> ember-volley (3-bolt spread)
    const start0 = stepGameplayLoop(sim, fightPos, false, 0.05).gameplay;
    expect(start0.enemies[0]?.telegraphKind).toBe("ember-volley");
    expect(start0.enemies[0]?.attackAnimSlot).toBe("attack-ember-volley");
    const fire0 = stepFor(start0, 0.42);
    expect(fire0.projectiles.length).toBe(3);

    // Pattern 1 -> bramble-snare (AoE + ground hazard)
    sim = {
      ...fire0,
      enemies: fire0.enemies.map((e) => ({
        ...e,
        attackCooldownSeconds: 0,
      })),
    };
    const start1 = stepGameplayLoop(sim, fightPos, false, 0.05).gameplay;
    expect(start1.enemies[0]?.telegraphKind).toBe("bramble-snare");
    expect(start1.enemies[0]?.attackAnimSlot).toBe("attack-bramble-snare");
    const fire1 = stepFor(start1, 0.85);
    expect(fire1.groundHazards.length).toBeGreaterThanOrEqual(1);

    // Pattern 2 -> thorn-lunge (dash gap-closer)
    sim = {
      ...fire1,
      enemies: fire1.enemies.map((e) => ({
        ...e,
        attackCooldownSeconds: 0,
      })),
    };
    const start2 = stepGameplayLoop(sim, fightPos, false, 0.05).gameplay;
    expect(start2.enemies[0]?.telegraphKind).toBe("thorn-lunge");
    expect(start2.enemies[0]?.attackAnimSlot).toBe("attack-thorn-lunge");
    const fire2 = stepFor(start2, 0.45);
    expect(fire2.enemies[0]?.telegraphRemainingSeconds).toBe(0);
  });

  test("Alpha Bramble Sprite attacks much faster and enrages below 50% HP", () => {
    const preset = getBossPreviewPreset("sprite-3");
    expect(preset).toBeDefined();
    if (!preset) return;
    const { gameplay } = buildBossPreviewState(preset, world);
    const guardian = gameplay.enemies.find((e) => e.id === "sprite-3");
    expect(guardian).toBeDefined();
    if (!guardian) return;

    const fightPos = { x: guardian.homePoint.x - 4, y: guardian.homePoint.y };
    const stepFor = (g: typeof gameplay, seconds: number) => {
      let cur = g;
      for (let i = 0; i < Math.ceil(seconds / 0.05); i += 1) {
        cur = stepGameplayLoop(cur, fightPos, false, 0.05).gameplay;
      }
      return cur;
    };

    // Normal cooldown after an attack is now 0.46s (down from 0.95s)
    let sim: GameplayState = {
      ...gameplay,
      enemies: [
        { ...guardian, attackCooldownSeconds: 0, attackPatternIndex: 0 },
      ],
    };
    sim = stepGameplayLoop(sim, fightPos, false, 0.05).gameplay;
    const afterNormal = stepFor(sim, 0.4);
    expect(afterNormal.enemies[0]?.attackCooldownSeconds).toBeLessThanOrEqual(
      0.46,
    );
    expect(afterNormal.enemies[0]?.attackCooldownSeconds).toBeGreaterThan(0.25);

    // Enraged below 50% HP -> 0.30s cooldown & 5-bolt spread on ember-volley
    let enragedSim: GameplayState = {
      ...gameplay,
      enemies: [
        {
          ...guardian,
          attackCooldownSeconds: 0,
          attackPatternIndex: 0,
          health: Math.floor(guardian.maxHealth * 0.4),
        },
      ],
    };
    enragedSim = stepGameplayLoop(enragedSim, fightPos, false, 0.05).gameplay;
    const afterEnraged = stepFor(enragedSim, 0.4);
    expect(afterEnraged.enemies[0]?.attackCooldownSeconds).toBeLessThanOrEqual(
      0.3,
    );
    expect(afterEnraged.projectiles.length).toBeGreaterThanOrEqual(4);
  });

  test("Alpha Bramble Sprite holds its full death animation before fading and unlocking treasure", () => {
    const preset = getBossPreviewPreset("sprite-3");
    expect(preset).toBeDefined();
    if (!preset) return;

    const { gameplay } = buildBossPreviewState(preset, world);
    const guardian = gameplay.enemies.find((e) => e.id === "sprite-3");
    const relic = gameplay.itemPickups.find((p) => p.guardianId === "sprite-3");
    expect(guardian).toBeDefined();
    expect(relic).toBeDefined();
    if (!guardian || !relic) return;

    const weakened = {
      ...gameplay,
      enemies: gameplay.enemies.map((e) =>
        e.id === "sprite-3" ? { ...e, health: 1 } : e,
      ),
    };
    const kill = triggerBasicAttack(
      weakened,
      { x: guardian.position.x - 1, y: guardian.position.y },
      { x: 1, y: 0 },
    ).gameplay;
    const dying = kill.dyingEnemies.find((d) => d.enemyId === "sprite-3");
    expect(dying?.durationSeconds).toBe(ALPHA_DEATH_DURATION_SECONDS);
    expect(dying?.deferDropUntilComplete).toBe(true);

    // Mid-death (~0.5s in): still fading, treasure NOT dropped and relic NOT claimable yet
    let mid = { ...kill, hitStopSeconds: 0 };
    for (let i = 0; i < 10; i += 1) {
      mid = stepGameplayLoop(mid, relic.point, false, 0.05).gameplay;
    }
    expect(mid.dyingEnemies.some((d) => d.enemyId === "sprite-3")).toBe(true);
    expect(mid.itemPickups.some((p) => p.id === relic.id)).toBe(true);
    expect(mid.collectedItems.some((item) => item.id === relic.item.id)).toBe(
      false,
    );
    expect(
      mid.gemPickups?.some((g) => g.id === "enemy-gem-sprite-3") ?? false,
    ).toBe(false);

    // After full death animation completes (~2.0s total): drops appear & relic is claimable
    let done = mid;
    for (let i = 0; i < 35; i += 1) {
      done = stepGameplayLoop(done, relic.point, false, 0.05).gameplay;
    }
    expect(done.dyingEnemies.some((d) => d.enemyId === "sprite-3")).toBe(false);
    expect(done.gemPickups?.some((g) => g.id === "enemy-gem-sprite-3")).toBe(
      true,
    );
    expect(done.collectedItems.some((item) => item.id === relic.item.id)).toBe(
      true,
    );
  });

  test("forged weapon kills (dispatcher.ts) preserve Alpha visualSet and full death fade timing", () => {
    const preset = getBossPreviewPreset("sprite-3");
    expect(preset).toBeDefined();
    if (!preset) return;

    const { gameplay } = buildBossPreviewState(preset, world);
    const guardian = gameplay.enemies.find((e) => e.id === "sprite-3");
    expect(guardian).toBeDefined();
    if (!guardian) return;

    const weakened = {
      ...gameplay,
      enemies: gameplay.enemies.map((e) =>
        e.id === "sprite-3" ? { ...e, health: 1 } : e,
      ),
    };
    const actor = {
      ...createInitialWandererState(world.bounds),
      position: { x: guardian.position.x - 1, y: guardian.position.y },
    };
    const castKill = castLivePower(weakened, actor, 0, { x: 1, y: 0 }, world);
    const dying = castKill.gameplay.dyingEnemies.find(
      (d) => d.enemyId === "sprite-3",
    );
    expect(dying).toBeDefined();
    expect(dying?.visualSet?.id).toBe(
      "the-wanderers-enemy-alpha-bramble-sprite",
    );
    expect(dying?.durationSeconds).toBe(ALPHA_DEATH_DURATION_SECONDS);
    expect(dying?.deferDropUntilComplete).toBe(true);
    expect(dying?.isAlpha).toBe(true);
    expect(
      castKill.gameplay.activeEffects.some((fx) => fx.kind === "death"),
    ).toBe(true);
  });

  test("exposes Floor 1 Earth and Floor 2 Frost per-floor previews for every creature, guardian, and boss", () => {
    expect(FLOOR_PREVIEW_GROUPS.map((g) => g.id)).toEqual([
      "floor-1-earth",
      "floor-2-frost",
      "floor-3-fire",
    ]);
    expect(FLOOR_1_EARTH_CREATURE_PREVIEWS.map((p) => p.bossId)).toEqual([
      "slime-1",
      "earth-scout-1",
      "earth-burrower-0",
      "earth-caller-1",
      "earth-mimic-0",
      "sprite-3",
      "boss-meadow-golem",
    ]);
    expect(FLOOR_2_FROST_CREATURE_PREVIEWS.map((p) => p.bossId)).toEqual([
      "frost-wing-2",
      "frost-wing-1",
      "frost-shell-1",
      "frost-prism-0",
      "frost-spire-0",
      "frost-warden-1",
      "zone-boss-frost-colossus",
    ]);

    for (const preset of [
      ...FLOOR_1_EARTH_CREATURE_PREVIEWS,
      ...FLOOR_2_FROST_CREATURE_PREVIEWS,
    ]) {
      expect(getBossPreviewPreset(preset.bossId)).toBeDefined();
      const { gameplay, spawnPoint } = buildBossPreviewState(preset, world);
      const target = gameplay.enemies.find((e) => e.id === preset.bossId);
      expect(target).toBeDefined();
      expect(target?.health).toBe(target?.maxHealth);
      const dist = target
        ? Math.hypot(
            target.position.x - spawnPoint.x,
            target.position.y - spawnPoint.y,
          )
        : Number.POSITIVE_INFINITY;
      expect(dist).toBeGreaterThan(2);
      expect(dist).toBeLessThan(20);
    }
  });
});
