import { describe, expect, test } from "bun:test";
import {
  createFogOfWar,
  getExploredPercent,
  isPointExplored,
  revealFogAt,
} from "../logic/fogOfWar";
import {
  applyAttackLunge,
  cancelDodgeIntoStrike,
  canTriggerDodge,
  clampToBounds,
  createInitialWandererState,
  DEFAULT_GRID_BOUNDS,
  DEFAULT_WANDERER_CONFIG,
  DODGE_ACTION_SLOT,
  detectDashLifecycleTransition,
  isNumberedAbilitySlot,
  pickNextWanderTarget,
  projectHoverPoint,
  requestDodge,
  screenToWorld,
  setWandererTarget,
  stepCamera,
  stepWanderer,
  stepWandererWithTelemetry,
  triggerDodge,
  worldToScreen,
} from "../logic/wandererSimulation";
import {
  generateSketchWorld,
  getRegionName,
  getSurfaceAt,
  isPointInPond,
  isPointOnBridge,
  resolveWorldPosition,
  resolveWorldStep,
} from "../logic/worldMap";

describe("wandererSimulation", () => {
  test("starts at the origin with full health and mana", () => {
    const state = createInitialWandererState(
      DEFAULT_GRID_BOUNDS,
      DEFAULT_WANDERER_CONFIG,
    );
    expect(state.position).toEqual({ x: 0, y: 0 });
    expect(state.target).toEqual({ x: 0, y: 0 });
    expect(state.mode).toBe("auto");
    expect(state.activity).toBe("idle");
    expect(state.health).toBe(DEFAULT_WANDERER_CONFIG.maxHealth);
    expect(state.mana).toBe(DEFAULT_WANDERER_CONFIG.maxMana);
    expect(state.dodgeCooldownRemainingSeconds).toBe(0);
    expect(state.trail).toEqual([{ x: 0, y: 0 }]);
  });

  test("clamps out-of-range coordinates to the grid bounds", () => {
    expect(clampToBounds({ x: 99, y: -99 }, DEFAULT_GRID_BOUNDS)).toEqual({
      x: DEFAULT_GRID_BOUNDS.maxX,
      y: DEFAULT_GRID_BOUNDS.minY,
    });
  });

  test("picks a new integer destination distinct from the current cell", () => {
    const current = { x: 0, y: 0 };
    const next = pickNextWanderTarget(current, DEFAULT_GRID_BOUNDS, () => 0.25);
    expect(Number.isInteger(next.x)).toBe(true);
    expect(Number.isInteger(next.y)).toBe(true);
    expect(next).not.toEqual(current);
    expect(next.x).toBeGreaterThanOrEqual(DEFAULT_GRID_BOUNDS.minX);
    expect(next.x).toBeLessThanOrEqual(DEFAULT_GRID_BOUNDS.maxX);
    expect(next.y).toBeGreaterThanOrEqual(DEFAULT_GRID_BOUNDS.minY);
    expect(next.y).toBeLessThanOrEqual(DEFAULT_GRID_BOUNDS.maxY);
  });

  test("picks a new target after pause expires and wanders smoothly toward it", () => {
    let state = {
      ...createInitialWandererState(DEFAULT_GRID_BOUNDS),
      pauseRemainingSeconds: 0.05,
    };

    state = stepWanderer(state, 0.1, DEFAULT_WANDERER_CONFIG, () => 0.7);
    expect(state.isMoving).toBe(true);
    expect(state.activity).toBe("wandering");
    expect(state.target).not.toEqual({ x: 0, y: 0 });

    const beforeDistance = Math.hypot(
      state.target.x - state.position.x,
      state.target.y - state.position.y,
    );
    state = stepWanderer(state, 0.1, DEFAULT_WANDERER_CONFIG, () => 0.5);
    const afterDistance = Math.hypot(
      state.target.x - state.position.x,
      state.target.y - state.position.y,
    );
    expect(afterDistance).toBeLessThan(beforeDistance);
  });

  test("walks smoothly with acceleration, deceleration, and normalized WASD/Arrow input", () => {
    let state: ReturnType<typeof createInitialWandererState> = {
      ...createInitialWandererState(DEFAULT_GRID_BOUNDS),
      mode: "paused",
    };

    // First frame accelerates toward full speed smoothly (less than instant top speed).
    state = stepWanderer(state, 0.05, DEFAULT_WANDERER_CONFIG, Math.random, {
      x: 1,
      y: 1,
    });
    expect(state.activity).toBe("walking");
    expect(state.facing).toBe(1);
    const initialSpeed = Math.hypot(state.velocity.x, state.velocity.y);
    expect(initialSpeed).toBeGreaterThan(0);
    expect(initialSpeed).toBeLessThan(
      DEFAULT_WANDERER_CONFIG.walkSpeedCellsPerSecond,
    );

    // Continued hold reaches top speed cleanly.
    for (let i = 0; i < 6; i += 1) {
      state = stepWanderer(state, 0.05, DEFAULT_WANDERER_CONFIG, Math.random, {
        x: 1,
        y: 1,
      });
    }
    expect(Math.hypot(state.velocity.x, state.velocity.y)).toBeCloseTo(
      DEFAULT_WANDERER_CONFIG.walkSpeedCellsPerSecond,
      2,
    );

    // Releasing keys decelerates gracefully toward zero rather than snapping.
    const coasting = stepWanderer(
      state,
      0.05,
      DEFAULT_WANDERER_CONFIG,
      Math.random,
      { x: 0, y: 0 },
    );
    const coastSpeed = Math.hypot(coasting.velocity.x, coasting.velocity.y);
    expect(coastSpeed).toBeGreaterThan(0);
    expect(coastSpeed).toBeLessThan(
      DEFAULT_WANDERER_CONFIG.walkSpeedCellsPerSecond,
    );
  });

  test("a buffered dodge keeps its aim instead of following an old navigation target", () => {
    const actor = {
      ...createInitialWandererState(DEFAULT_GRID_BOUNDS),
      dodgeCooldownRemainingSeconds: 0.04,
      target: { x: -5, y: 0 },
    };
    const buffered = requestDodge(actor, { x: 0, y: 1 });
    expect(stepWanderer(buffered, 0.06).dodgeDirection).toEqual({ x: 0, y: 1 });
    expect(
      stepWanderer(buffered, 0.06, DEFAULT_WANDERER_CONFIG, Math.random, {
        x: 1,
        y: 0,
      }).dodgeDirection,
    ).toEqual({ x: 1, y: 0 });
  });

  test("buffers Spacebar dodge pressed just before cooldown finishes", () => {
    const almostReady = {
      ...createInitialWandererState(DEFAULT_GRID_BOUNDS),
      dodgeCooldownRemainingSeconds: 0.05,
    };
    const buffered = requestDodge(
      almostReady,
      { x: 1, y: 0 },
      DEFAULT_WANDERER_CONFIG,
    );
    expect(buffered.dodgeRemainingSeconds).toBe(0);
    expect(buffered.dodgeBufferRemainingSeconds).toBeGreaterThan(0);

    // Stepping past the remaining cooldown triggers the buffered dodge automatically.
    const triggered = stepWanderer(
      buffered,
      0.08,
      DEFAULT_WANDERER_CONFIG,
      Math.random,
      { x: 1, y: 0 },
    );
    expect(triggered.activity).toBe("dodging");
    expect(triggered.dodgeBufferRemainingSeconds).toBe(0);
  });

  test("triggers a dodge dash, spends mana, enforces cooldown, and regenerates mana", () => {
    const initial = createInitialWandererState(DEFAULT_GRID_BOUNDS);
    expect(canTriggerDodge(initial, DEFAULT_WANDERER_CONFIG)).toBe(true);

    const dodging = triggerDodge(
      initial,
      { x: 1, y: 0 },
      DEFAULT_WANDERER_CONFIG,
    );
    expect(dodging.activity).toBe("dodging");
    expect(dodging.mana).toBe(
      DEFAULT_WANDERER_CONFIG.maxMana - DEFAULT_WANDERER_CONFIG.dodgeManaCost,
    );
    expect(dodging.dodgeCooldownRemainingSeconds).toBe(
      DEFAULT_WANDERER_CONFIG.dodgeCooldownSeconds,
    );
    expect(canTriggerDodge(dodging, DEFAULT_WANDERER_CONFIG)).toBe(false);

    // Repeating dodge immediately during cooldown is a no-op.
    expect(
      triggerDodge(dodging, { x: -1, y: 0 }, DEFAULT_WANDERER_CONFIG),
    ).toBe(dodging);

    const afterStep = stepWanderer(dodging, 0.1, DEFAULT_WANDERER_CONFIG);
    expect(afterStep.position.x).toBeGreaterThan(0.5);
    expect(afterStep.mana).toBeGreaterThan(dodging.mana);
    expect(afterStep.dodgeCooldownRemainingSeconds).toBeLessThan(
      dodging.dodgeCooldownRemainingSeconds,
    );
  });

  test("blocks dodge when mana is below dodge cost", () => {
    const lowMana = {
      ...createInitialWandererState(DEFAULT_GRID_BOUNDS),
      mana: DEFAULT_WANDERER_CONFIG.dodgeManaCost - 1,
    };
    expect(canTriggerDodge(lowMana, DEFAULT_WANDERER_CONFIG)).toBe(false);
    expect(triggerDodge(lowMana, { x: 1, y: 0 })).toBe(lowMana);
  });

  test("stops advancing when paused and honors manual click targets", () => {
    const base = createInitialWandererState(DEFAULT_GRID_BOUNDS);
    const directed = setWandererTarget(base, { x: 3, y: 2 });
    expect(directed.target).toEqual({ x: 3, y: 2 });
    expect(directed.facing).toBe(1);

    const paused = { ...directed, mode: "paused" as const };
    const after = stepWanderer(paused, 0.1, DEFAULT_WANDERER_CONFIG);
    expect(after.position).toEqual(base.position);
    expect(after.isMoving).toBe(false);
  });

  test("round-trips world coordinates through the zoomed Phaser-style camera and enforces deadzone", () => {
    const world = generateSketchWorld();
    const camera = {
      deadzoneHeight: 80,
      deadzoneWidth: 110,
      lerpX: 0.1,
      lerpY: 0.1,
      pixelsPerUnit: 38,
      roundPixels: true,
      x: 2,
      y: -1,
      zoom: 2,
    };
    const pt = { x: 5.5, y: 3.25 };
    const screen = worldToScreen(pt, camera, 1280, 720);
    const back = screenToWorld(
      screen.x,
      screen.y,
      camera,
      1280,
      720,
      world.bounds,
    );
    expect(back.x).toBeCloseTo(pt.x, 1);
    expect(back.y).toBeCloseTo(pt.y, 1);

    // Target inside the centered deadzone does not scroll the camera.
    const stillCamera = stepCamera(
      camera,
      { x: 2.3, y: -0.9 },
      1280,
      720,
      world.bounds,
      0.016,
    );
    expect(stillCamera.x).toBeCloseTo(camera.x, 5);
    expect(stillCamera.y).toBeCloseTo(camera.y, 5);

    // Camera stops before showing void outside the eastern edge.
    const edgeCamera = stepCamera(
      camera,
      { x: 99, y: 0 },
      1000,
      600,
      world.bounds,
      0.1,
    );
    expect(edgeCamera.x).toBeLessThan(world.bounds.maxX);
  });

  test("reveals fog of war smoothly around explored positions", () => {
    const world = generateSketchWorld();
    const fog = createFogOfWar(world.bounds, { x: 0, y: 0 });
    expect(isPointExplored(fog, { x: 0, y: 0 })).toBe(true);
    expect(isPointExplored(fog, { x: 24, y: 14 })).toBe(false);
    const initialPercent = getExploredPercent(fog);
    expect(initialPercent).toBeGreaterThan(0);

    // Re-revealing the same spot adds no new cells.
    expect(revealFogAt(fog, { x: 0, y: 0 })).toBe(false);

    // Walking out into a biome uncovers it and increases explored percentage.
    expect(revealFogAt(fog, { x: 24, y: 14 })).toBe(true);
    expect(isPointExplored(fog, { x: 24, y: 14 })).toBe(true);
    expect(getExploredPercent(fog)).toBeGreaterThanOrEqual(initialPercent);
  });

  test("generates the expanded winding gauntlet with walkable bridge, blocked pond, and safe Sanctum", () => {
    const world = generateSketchWorld();
    expect(world.landmarks.length).toBe(9);
    expect(world.props.length).toBeGreaterThan(20);
    expect(getRegionName({ x: -236, y: 0 }, world)).toBe("Origin Clearing");
    expect(getRegionName({ x: -150, y: 0 }, world)).toBe("Mossroot Hollow");
    expect(getRegionName({ x: -2, y: 0 }, world)).toBe("Frostspire Reach");
    expect(getRegionName({ x: 150, y: 0 }, world)).toBe("Ember Caldera");
    expect(getRegionName({ x: 252, y: 0 }, world)).toBe("Astral Threshold");
    expect(getRegionName({ x: 277.5, y: 0 }, world)).toBe("Haven Return Gate");
    expect(getRegionName({ x: 300, y: 0 }, world)).toBe("Moss-Frost Landing");
    expect(getRegionName({ x: 324, y: 0 }, world)).toBe("Frost-Ember Landing");
    expect(getRegionName({ x: 348, y: 0 }, world)).toBe("Threshold Landing");
    expect(isPointOnBridge(world.bridge, world.bridge)).toBe(true);
    expect(isPointInPond(world.pond.center, world.pond, world.bridge)).toBe(
      false,
    );
    const inWaterPoint = {
      x: world.pond.center.x,
      y: world.pond.center.y + world.pond.radiusY * 0.72,
    };
    expect(isPointInPond(inWaterPoint, world.pond, world.bridge)).toBe(true);

    const pushedOut = resolveWorldPosition(inWaterPoint, world);
    expect(isPointInPond(pushedOut, world.pond, world.bridge)).toBe(false);

    // Rectangular corridor clamps coordinates trying to escape beyond walls
    const clampedOuter = resolveWorldPosition({ x: 320, y: 0 }, world);
    expect(clampedOuter.x).toBeLessThanOrEqual(
      world.corridorBounds?.maxX ?? 288,
    );

    // Surface detection distinguishes bridge wood, Sanctum/boss stone, road dirt, and grass.
    expect(getSurfaceAt(world.bridge, world)).toBe("wood");
    expect(getSurfaceAt({ x: -236, y: 0 }, world)).toBe("stone");
    expect(getSurfaceAt({ x: -84, y: 0 }, world)).toBe("stone");
    expect(getSurfaceAt({ x: -211, y: 11.5 }, world)).toBe("dirt");
    expect(getSurfaceAt({ x: -205, y: -12 }, world)).toBe("grass");
  });

  test("applies turn-around boost, seamless dash exit, combat lunge, and corner correction", () => {
    // 1. Reversing direction accelerates faster than starting from rest
    const base = {
      ...createInitialWandererState(DEFAULT_GRID_BOUNDS),
      mode: "paused" as const,
      velocity: { x: 4, y: 0 },
    };
    const reversed = stepWanderer(
      base,
      0.04,
      DEFAULT_WANDERER_CONFIG,
      Math.random,
      { x: -1, y: 0 },
    );
    expect(4 - reversed.velocity.x).toBeGreaterThan(
      DEFAULT_WANDERER_CONFIG.walkAcceleration * 0.04,
    );

    // 2. Holding WASD through the end of a dodge hands off full walk speed with zero hitch
    const nearDodgeEnd = {
      ...triggerDodge(base, { x: 1, y: 0 }, DEFAULT_WANDERER_CONFIG),
      dodgeRemainingSeconds: 0.02,
    };
    const exited = stepWanderer(
      nearDodgeEnd,
      0.04,
      DEFAULT_WANDERER_CONFIG,
      Math.random,
      { x: 1, y: 0 },
    );
    expect(exited.activity).toBe("walking");
    expect(exited.velocity.x).toBeCloseTo(
      DEFAULT_WANDERER_CONFIG.walkSpeedCellsPerSecond,
      2,
    );

    // 3. Forward combat micro-lunge steps forward cleanly
    const lunging = applyAttackLunge(base, { x: 1, y: 0 }, 0.36, 0.08);
    const afterLunge = stepWanderer(lunging, 0.05, DEFAULT_WANDERER_CONFIG);
    expect(afterLunge.position.x).toBeGreaterThan(base.position.x);

    // 4. Corner correction slips smoothly around the outer lip of a solid prop
    const world = generateSketchWorld();
    const obstacle = world.props.find((p) => p.collisionRadius > 0);
    expect(obstacle).toBeDefined();
    if (!obstacle) return;
    const edgeY = obstacle.y + obstacle.collisionRadius + 0.34;
    const from = { x: obstacle.x - 0.8, y: edgeY };
    const to = { x: obstacle.x, y: edgeY };
    const slipped = resolveWorldStep(from, to, world);
    expect(slipped.x).toBeCloseTo(to.x, 2);
    expect(slipped.y).toBeGreaterThan(edgeY);
  });

  test("keeps Space dodge separate from numbered ability slots and emits one start/end pair per dash", () => {
    expect(isNumberedAbilitySlot(DODGE_ACTION_SLOT)).toBe(false);
    expect(isNumberedAbilitySlot(0)).toBe(true);
    expect(isNumberedAbilitySlot(1)).toBe(true);
    expect(isNumberedAbilitySlot(2)).toBe(true);

    let state: ReturnType<typeof createInitialWandererState> = {
      ...createInitialWandererState(DEFAULT_GRID_BOUNDS),
      mode: "paused",
    };

    // Normal full dodge produces exactly one on-dash-start and one on-dash-end.
    const started = triggerDodge(
      state,
      { x: 1, y: 0 },
      DEFAULT_WANDERER_CONFIG,
    );
    const events: string[] = [...detectDashLifecycleTransition(state, started)];
    state = started;

    for (let i = 0; i < 20; i += 1) {
      const tel = stepWandererWithTelemetry(
        state,
        0.02,
        DEFAULT_WANDERER_CONFIG,
        Math.random,
        { x: 1, y: 0 },
      );
      events.push(...tel.events);
      expect(tel.sweptSegment.from).toEqual(state.position);
      expect(tel.sweptSegment.to).toEqual(tel.nextState.position);
      state = tel.nextState;
    }

    expect(events.filter((e) => e === "on-dash-start")).toHaveLength(1);
    expect(events.filter((e) => e === "on-dash-end")).toHaveLength(1);

    // Early cancel into strike still closes the dash pair cleanly.
    const refreshed = {
      ...state,
      dodgeCooldownRemainingSeconds: 0,
      mana: DEFAULT_WANDERER_CONFIG.maxMana,
    };
    const dash2 = triggerDodge(
      refreshed,
      { x: 1, y: 0 },
      DEFAULT_WANDERER_CONFIG,
    );
    const cancelled = cancelDodgeIntoStrike(dash2, { x: 1, y: 0 });
    expect(detectDashLifecycleTransition(refreshed, dash2)).toEqual([
      "on-dash-start",
    ]);
    expect(detectDashLifecycleTransition(dash2, cancelled)).toEqual([
      "on-dash-end",
    ]);
  });

  test("a still cursor keeps its on-screen aim as the camera follows the player", () => {
    const baseCamera = {
      deadzoneHeight: 0,
      deadzoneWidth: 0,
      lerpX: 1,
      lerpY: 1,
      pixelsPerUnit: 40,
      roundPixels: false,
      x: 0,
      y: 0,
      zoom: 1,
    };
    const cursor = { x: 600, y: 300 };
    const aimAt = (playerX: number) => {
      const camera = { ...baseCamera, x: playerX };
      const hover = projectHoverPoint(
        cursor,
        camera,
        800,
        600,
        DEFAULT_GRID_BOUNDS,
      );
      return (hover?.x ?? 0) - playerX;
    };
    // Dashing past the old hover point must not turn the next dash around.
    expect(aimAt(0)).toBeGreaterThan(0);
    expect(aimAt(4)).toBeCloseTo(aimAt(0), 5);
    expect(
      projectHoverPoint(null, baseCamera, 800, 600, DEFAULT_GRID_BOUNDS),
    ).toBeNull();
  });
});
