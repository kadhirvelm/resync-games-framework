import { describe, expect, test } from "bun:test";
import { usesMovementDirectionForCast } from "../logic/evolutionMovement";
import { plantEcho } from "../logic/evolutionRuntime";
import {
  buildClassAbilityForEvolution,
  buildClassMovementAbilityForEvolution,
} from "../logic/evolutions";
import {
  castEquippedAbility,
  createInitialGameplayState,
  selectEvolutionChoice,
  setEquippedAbilityAtSlot,
  setEquippedMovementAbility,
  stepGameplayLoop,
} from "../logic/gameplayLoop";
import { castEquippedMovementAbility, liveCollision } from "../logic/livePower";
import {
  createRuneCitadel,
  doesSegmentCrossCitadelInward,
  stepRuneCitadels,
} from "../logic/runeCitadel";
import {
  createInitialWandererState,
  DEFAULT_WANDERER_CONFIG,
  type GridPoint,
} from "../logic/wandererSimulation";
import { generateSketchWorld } from "../logic/worldMap";

const world = generateSketchWorld();
const collision = liveCollision(world);
const HOME: GridPoint = { x: -236, y: 0 };

function createBastionState(level = 30) {
  const base = createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1);
  let game = selectEvolutionChoice(
    { ...base, level, pendingEvolutionChoice: true },
    "verdant",
  ).gameplay;
  game = setEquippedAbilityAtSlot(
    game,
    1,
    buildClassAbilityForEvolution("verdant", 3, "verdant-bastion"),
  );
  return game;
}

function stepOnce(
  game: ReturnType<typeof createBastionState>,
  playerPos: GridPoint,
  dt = 1 / 60,
) {
  return stepGameplayLoop(
    game,
    playerPos,
    false,
    dt,
    undefined,
    () => 0.99,
    undefined,
    collision,
  );
}

describe("Rune Citadel fortress", () => {
  test("swept projectile check blocks inward enemy shots and ignores outward clearing shots", () => {
    const citadel = createRuneCitadel({
      barrierAmount: 25,
      barrierDurationSeconds: 2.5,
      center: { x: 0, y: 0 },
      durationSeconds: 8,
      id: "citadel-test",
      pillarCount: 6,
      playerPos: { x: 0, y: 0 },
      radius: 3.2,
    });

    // Fast enemy shot trying to tunnel right through the wall from outside
    const blocked = doesSegmentCrossCitadelInward(
      { x: 6, y: 0 },
      { x: -6, y: 0 },
      0.25,
      citadel,
    );
    expect(blocked).not.toBeNull();
    expect(Math.hypot(blocked?.x ?? 0, blocked?.y ?? 0)).toBeCloseTo(3.2, 2);

    // Shot strictly missing the fortress
    expect(
      doesSegmentCrossCitadelInward(
        { x: -5, y: 5 },
        { x: 5, y: 5 },
        0.2,
        citadel,
      ),
    ).toBeNull();

    // Shot strictly inside heading outward is allowed to clear
    expect(
      doesSegmentCrossCitadelInward(
        { x: 0.5, y: 0 },
        { x: 1.5, y: 0 },
        0.1,
        citadel,
      ),
    ).toBeNull();
  });

  test("allows enemies to walk into the citadel and stay inside to attack", () => {
    let game = createBastionState(30);
    const slime = game.enemies.find((e) => e.kind === "slime" && !e.isBoss);
    if (!slime) throw new Error("Missing slime");
    const cast = castEquippedAbility(game, 1, HOME, { x: 1, y: 0 }, 999);
    game = {
      ...cast.gameplay,
      enemies: [],
    };
    // Let the citadel finish spawning, then place an aggroed slime outside the wall.
    game = stepOnce(game, HOME, 1 / 60).gameplay;
    game = {
      ...game,
      enemies: [
        {
          ...slime,
          behaviorState: undefined,
          construct: undefined,
          health: 5000,
          homePoint: { x: HOME.x + 3.6, y: HOME.y },
          isAlpha: false,
          isBoss: false,
          maxHealth: 5000,
          position: { x: HOME.x + 3.6, y: HOME.y },
          stunRemainingSeconds: 0,
        },
      ],
    };

    for (let i = 0; i < 45; i += 1) {
      game = stepOnce(game, HOME, 1 / 60).gameplay;
    }

    const citadel = game.evolutionRuntime?.citadels?.[0];
    const survivor = game.enemies[0];
    expect(citadel).toBeDefined();
    expect(survivor).toBeDefined();
    if (citadel && survivor) {
      expect(
        Math.hypot(
          survivor.position.x - citadel.center.x,
          survivor.position.y - citadel.center.y,
        ),
      ).toBeLessThan(citadel.radius);
    }
  });

  test("refreshes the player barrier when crossing out and back into the citadel", () => {
    const initial = createRuneCitadel({
      barrierAmount: 40,
      barrierDurationSeconds: 2.5,
      center: { x: 0, y: 0 },
      durationSeconds: 8,
      id: "citadel-test",
      pillarCount: 6,
      playerPos: { x: 0, y: 0 },
      radius: 3.2,
    });

    // Depleted barrier while stepping outside across perimeter
    const exiting = stepRuneCitadels(
      [initial],
      0.1,
      { x: 4.1, y: 0 },
      { amount: 5, remainingSeconds: 0.2, thornsDamage: 0 },
    );
    expect(exiting.refreshedBarrier).toBe(true);
    expect(exiting.playerBarrier.amount).toBe(40);
    expect(exiting.playerBarrier.remainingSeconds).toBeCloseTo(2.5, 2);

    // Let barrier partially decay, then step back inside to refresh again
    const reentering = stepRuneCitadels(
      exiting.citadels,
      0.1,
      { x: 1.5, y: 0 },
      { amount: 12, remainingSeconds: 0.5, thornsDamage: 0 },
    );
    expect(reentering.refreshedBarrier).toBe(true);
    expect(reentering.playerBarrier.amount).toBe(40);
    expect(reentering.playerBarrier.remainingSeconds).toBeCloseTo(2.5, 2);

    // Staying inside keeps the barrier constantly refreshed without spamming toast callouts
    const stayingInside = stepRuneCitadels(
      reentering.citadels,
      0.5,
      { x: 0.4, y: 0 },
      { amount: 10, remainingSeconds: 0.3, thornsDamage: 0 },
    );
    expect(stayingInside.refreshedBarrier).toBe(true);
    expect(stayingInside.refreshedBarrierToast).toBe(false);
    expect(stayingInside.playerBarrier.amount).toBe(40);
    expect(stayingInside.playerBarrier.remainingSeconds).toBeCloseTo(2.5, 2);
  });

  test("casting Rune Citadel spawns an 8s 6-pillar fortress (10s when Seed-empowered)", () => {
    const base = createBastionState(30);
    const cast = castEquippedAbility(base, 1, HOME, { x: 1, y: 0 }, 999);
    const stepped = stepOnce(cast.gameplay, HOME);
    const citadel = stepped.gameplay.evolutionRuntime?.citadels?.[0];
    expect(citadel).toBeDefined();
    expect(citadel?.pillarCount).toBe(6);
    expect(citadel?.durationSeconds).toBe(8);
    expect(stepped.gameplay.playerBarrier.remainingSeconds).toBeGreaterThan(2);

    // Cast near a Seed grants +2s duration (10s fortress)
    const seeded = plantEcho(createBastionState(30), "verdant", {
      x: HOME.x + 1,
      y: HOME.y,
    });
    const seededCast = castEquippedAbility(
      seeded,
      1,
      HOME,
      { x: 1, y: 0 },
      999,
    );
    const seededStepped = stepOnce(seededCast.gameplay, HOME);
    expect(
      seededStepped.gameplay.evolutionRuntime?.citadels?.[0]?.durationSeconds,
    ).toBe(10);
  });

  test("blocks incoming enemy projectiles while allowing outgoing player shots", () => {
    const base = createBastionState(30);
    const cast = castEquippedAbility(base, 1, HOME, { x: 1, y: 0 }, 999);
    let game = stepOnce(cast.gameplay, HOME).gameplay;

    const enemyShot = {
      color: "#ef4444",
      damage: 25,
      id: "eproj-citadel",
      position: { x: HOME.x + 4.2, y: HOME.y },
      radius: 0.25,
      remainingSeconds: 2,
      velocity: { x: -12, y: 0 },
    };
    const playerShot = {
      affinity: "verdant" as const,
      angle: 0,
      baseSpeed: 10,
      boomerang: null,
      chain: null,
      chainRemaining: 0,
      chargeRatio: 0,
      color: "#22c55e",
      damage: 15,
      distanceTraveled: 0,
      elapsedSeconds: 0,
      hitCooldowns: {},
      hitEnemyIds: [],
      homing: null,
      id: "pproj-citadel",
      isSplitChild: false,
      maxLifetimeSeconds: 2,
      maxRange: 12,
      orbit: null,
      orbitAngle: 0,
      phase: "outbound" as const,
      pierceRemaining: 0,
      position: { x: HOME.x + 1, y: HOME.y },
      radius: 0.22,
      recall: null,
      speed: 10,
      split: null,
      trail: [{ x: HOME.x + 1, y: HOME.y }],
      velocity: { x: 10, y: 0 },
    };

    game = {
      ...game,
      enemies: [],
      playerProjectiles: [playerShot],
      projectiles: [enemyShot],
    };

    const allEvents: string[] = [];
    for (let i = 0; i < 20; i += 1) {
      const step = stepOnce(game, HOME);
      game = step.gameplay;
      allEvents.push(...step.events);
    }

    // Enemy shot shattered at the fortress wall; outgoing player shot sailed right out
    expect(game.projectiles.length).toBe(0);
    expect(allEvents).toContain("evo-citadel-ward");
    expect(
      game.playerProjectiles.some((shot) => shot.position.x > HOME.x + 3.5),
    ).toBe(true);
  });

  test("Obelisk Drop burrows, encases player as an invulnerable obelisk for 0.5s, then shatters with a heavy 4s shield", () => {
    let game = createBastionState(30);
    game = setEquippedMovementAbility(
      game,
      buildClassMovementAbilityForEvolution("verdant", 3, "verdant-bastion"),
    );
    const actor = {
      ...createInitialWandererState(DEFAULT_WANDERER_CONFIG.bounds),
      position: HOME,
    };
    const cast = castEquippedMovementAbility(
      game,
      actor,
      { x: 1, y: 0 },
      world,
    );
    game = cast.gameplay;
    expect(game.powerLab?.activeBurrow?.visualTheme).toBe("obelisk");

    // Advance past 0.45s burrow emergence
    let emerged = false;
    let shattered = false;
    let sawShatterVfx = false;
    let sawShatterSound = false;
    let playerPos = { ...HOME };
    for (let i = 0; i < 80; i += 1) {
      const step = stepOnce(game, playerPos, 1 / 60);
      game = step.gameplay;
      if (step.events.includes("evo-obelisk-shatter")) {
        sawShatterSound = true;
      }
      if (step.playerPositionOverride) {
        playerPos = step.playerPositionOverride;
      }
      if (game.evolutionRuntime?.obeliskForm) {
        emerged = true;
        expect(game.playerInvulnSeconds).toBeGreaterThan(0);
      }
      if (
        game.activeEffects.some(
          (fx) => fx.visualParticleSlot === "evo-obelisk-shatter",
        )
      ) {
        sawShatterVfx = true;
        shattered = true;
      }
    }

    expect(emerged).toBe(true);
    expect(shattered).toBe(true);
    expect(sawShatterVfx).toBe(true);
    expect(sawShatterSound).toBe(true);
    expect(game.evolutionRuntime?.obeliskForm).toBeUndefined();
    expect(game.playerBarrier.amount).toBeGreaterThan(0);
    expect(game.playerBarrier.remainingSeconds).toBeGreaterThan(3.4);
  });

  test("Obelisk Drop and Quake Burrow follow the character's running direction rather than cursor aim", () => {
    expect(usesMovementDirectionForCast("evo-move-verdant-bastion")).toBe(true);
    expect(usesMovementDirectionForCast("evo-move-verdant-cairn")).toBe(true);
  });

  test("every live Seed (including the single Seed left by Space) sprouts a 4s mini-citadel alongside the main citadel", () => {
    // Common flow: 1 Seed left by Obelisk Drop -> still spawns 1 empowered 10s main + 1 4s mini-citadel.
    let single = createBastionState(30);
    single = plantEcho(single, "verdant", { x: HOME.x + 6, y: HOME.y });
    let singleNext = castEquippedAbility(
      single,
      1,
      HOME,
      { x: 1, y: 0 },
      999,
    ).gameplay;
    for (let i = 0; i < 20; i += 1) {
      singleNext = stepOnce(singleNext, HOME, 1 / 60).gameplay;
    }
    const singleCitadels = singleNext.evolutionRuntime?.citadels ?? [];
    expect(singleCitadels).toHaveLength(2);
    expect(singleCitadels.filter((c) => c.durationSeconds === 10)).toHaveLength(
      1,
    );
    expect(singleCitadels.filter((c) => c.durationSeconds === 4)).toHaveLength(
      1,
    );
    expect(singleNext.evolutionRuntime?.echoes ?? []).toHaveLength(0);

    // Multi-Seed flow: 3 live Seeds -> 1 empowered 10s main citadel + 3 sprouted 4s mini-citadels.
    let game = createBastionState(30);
    game = plantEcho(game, "verdant", { x: HOME.x + 1, y: HOME.y });
    game = plantEcho(game, "verdant", { x: HOME.x + 8, y: HOME.y });
    game = plantEcho(game, "verdant", { x: HOME.x - 8, y: HOME.y });

    const cast = castEquippedAbility(game, 1, HOME, { x: 1, y: 0 }, 999);
    let next = cast.gameplay;
    for (let i = 0; i < 20; i += 1) {
      next = stepOnce(next, HOME, 1 / 60).gameplay;
    }

    const citadels = next.evolutionRuntime?.citadels ?? [];
    expect(citadels).toHaveLength(4);
    expect(citadels.filter((c) => c.durationSeconds === 10)).toHaveLength(1);
    const echoes = citadels.filter((c) => c.durationSeconds === 4);
    expect(echoes).toHaveLength(3);
    expect(echoes.every((c) => c.pillarCount === 6)).toBe(true);
    expect(next.evolutionRuntime?.echoes ?? []).toHaveLength(0);
  });
});
