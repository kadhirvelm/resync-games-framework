import { describe, expect, test } from "bun:test";
import {
  createFogOfWar,
  getExploredPercent,
  isPointExplored,
  revealFogAt,
} from "../logic/fogOfWar";
import {
  canTriggerDodge,
  canvasToGrid,
  clampToBounds,
  computeGridViewport,
  createInitialWandererState,
  DEFAULT_GRID_BOUNDS,
  DEFAULT_WANDERER_CONFIG,
  gridToCanvas,
  pickNextWanderTarget,
  requestDodge,
  screenToWorld,
  setWandererTarget,
  stepCamera,
  stepWanderer,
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

  test("round-trips grid coordinates through the canvas projection", () => {
    const viewport = computeGridViewport(960, 640, DEFAULT_GRID_BOUNDS, 48);
    const sample = { x: -3, y: 2 };
    const px = gridToCanvas(sample, viewport);
    const back = canvasToGrid(px.x, px.y, viewport, DEFAULT_GRID_BOUNDS);
    expect(back).toEqual(sample);

    // +Y in grid space should sit higher (smaller pixel Y) than the origin.
    const originPx = gridToCanvas({ x: 0, y: 0 }, viewport);
    expect(px.y).toBeLessThan(originPx.y);
    expect(px.x).toBeLessThan(originPx.x);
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
    const fog = createFogOfWar(world.bounds, { x: 0, y: 0 }, 6);
    expect(isPointExplored(fog, { x: 0, y: 0 })).toBe(true);
    expect(isPointExplored(fog, { x: 11, y: 7 })).toBe(false);
    const initialPercent = getExploredPercent(fog);
    expect(initialPercent).toBeGreaterThan(0);

    // Re-revealing the same spot adds no new cells.
    expect(revealFogAt(fog, { x: 0, y: 0 }, 6)).toBe(false);

    // Walking to Ripple Pond uncovers it and increases explored percentage.
    expect(revealFogAt(fog, { x: 11, y: 7 }, 6)).toBe(true);
    expect(isPointExplored(fog, { x: 11, y: 7 })).toBe(true);
    expect(getExploredPercent(fog)).toBeGreaterThan(initialPercent);
  });

  test("generates the sketchbook world with walkable bridge, blocked pond, and regions", () => {
    const world = generateSketchWorld();
    expect(world.landmarks.length).toBeGreaterThanOrEqual(5);
    expect(world.props.length).toBeGreaterThan(20);
    expect(getRegionName({ x: 0, y: 0 }, world)).toBe("Origin Clearing");
    expect(getRegionName({ x: 11, y: 7 }, world)).toBe("Ripple Pond");
    expect(isPointOnBridge({ x: 11, y: 7 }, world.bridge)).toBe(true);
    expect(isPointInPond({ x: 11, y: 7 }, world.pond, world.bridge)).toBe(
      false,
    );
    expect(isPointInPond({ x: 11, y: 9.5 }, world.pond, world.bridge)).toBe(
      true,
    );

    const pushedOut = resolveWorldPosition({ x: 11, y: 9.5 }, world);
    expect(isPointInPond(pushedOut, world.pond, world.bridge)).toBe(false);

    // Surface detection distinguishes bridge wood, plaza/ruins stone, trails dirt, and grass.
    expect(getSurfaceAt({ x: 11, y: 7 }, world)).toBe("wood");
    expect(getSurfaceAt({ x: 0, y: 0 }, world)).toBe("stone");
    expect(getSurfaceAt({ x: -12, y: -9 }, world)).toBe("stone");
    expect(getSurfaceAt({ x: -8, y: 5 }, world)).toBe("dirt");
    expect(getSurfaceAt({ x: 18, y: -12 }, world)).toBe("grass");
  });
});
