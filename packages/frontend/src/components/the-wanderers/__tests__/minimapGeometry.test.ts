import { describe, expect, it } from "bun:test";
import type { WorldMapData } from "../logic/worldMap";
import {
  FULL_MAP_DEFAULT_HEIGHT,
  FULL_MAP_DEFAULT_WIDTH,
  FULL_MAP_LINEAR_HEIGHT,
  FULL_MAP_LINEAR_WIDTH,
  getFullMapBaseSize,
  getRadarRadiusUnits,
  projectToRadar,
  resolvePlayerRadarAngle,
  shouldToggleMapHotkey,
  worldToMapPx,
} from "../views/minimapGeometry";

function makeMockWorld(overrides: Partial<WorldMapData> = {}): WorldMapData {
  return {
    bounds: { maxX: 12, maxY: 9, minX: -12, minY: -9 },
    bridge: { height: 2, width: 4, x: 0, y: 0 },
    landmarks: [],
    meadowPatches: [],
    paths: [],
    pond: { center: { x: 0, y: 0 }, radiusX: 2, radiusY: 1 },
    props: [],
    tufts: [],
    ...overrides,
  };
}

describe("minimapGeometry", () => {
  it("matches full-map base aspect ratio to linear vs rectangular worlds", () => {
    const town = makeMockWorld();
    expect(getFullMapBaseSize(town)).toEqual({
      height: FULL_MAP_DEFAULT_HEIGHT,
      width: FULL_MAP_DEFAULT_WIDTH,
    });

    const tower = makeMockWorld({
      corridorBounds: { maxX: -76, maxY: 22, minX: -224, minY: -22 },
    });
    expect(getFullMapBaseSize(tower)).toEqual({
      height: FULL_MAP_LINEAR_HEIGHT,
      width: FULL_MAP_LINEAR_WIDTH,
    });
  });

  it("picks tighter radar radius for Haven Town and wider tactical radius for Tower floors", () => {
    const town = makeMockWorld();
    expect(getRadarRadiusUnits(town)).toBeCloseTo(11.04, 1);

    const tower = makeMockWorld({
      corridorBounds: { maxX: -76, maxY: 22, minX: -224, minY: -22 },
    });
    expect(getRadarRadiusUnits(tower)).toBe(24);
  });

  it("projects in-range points cleanly and pins distant targets to the radar rim", () => {
    const center = { x: 0, y: 0 };
    const inRange = projectToRadar({ x: 5, y: 5 }, center, 20, 58, 6);
    expect(inRange.clamped).toBe(false);
    expect(inRange.x).toBeCloseTo(58 + 5 * (58 / 20), 2);
    expect(inRange.y).toBeCloseTo(58 - 5 * (58 / 20), 2);

    const farEast = projectToRadar({ x: 100, y: 0 }, center, 20, 58, 6);
    expect(farEast.clamped).toBe(true);
    expect(farEast.x).toBeCloseTo(110, 2);
    expect(farEast.y).toBeCloseTo(58, 2);
    expect(farEast.angle).toBeCloseTo(0, 4);

    const farNorth = projectToRadar({ x: 0, y: 100 }, center, 20, 58, 6);
    expect(farNorth.clamped).toBe(true);
    expect(farNorth.x).toBeCloseTo(58, 2);
    expect(farNorth.y).toBeCloseTo(6, 2);
    expect(farNorth.angle).toBeCloseTo(-Math.PI / 2, 4);
  });

  it("maps world coordinates onto full-map canvas pixels", () => {
    const town = makeMockWorld();
    expect(worldToMapPx({ x: -12, y: 9 }, town, 200, 100)).toEqual({
      x: 0,
      y: 0,
    });
    expect(worldToMapPx({ x: 12, y: -9 }, town, 200, 100)).toEqual({
      x: 200,
      y: 100,
    });
  });

  it("computes player arrow heading from velocity with facing fallback", () => {
    expect(resolvePlayerRadarAngle({ x: 0, y: 0 }, 1)).toBe(0);
    expect(resolvePlayerRadarAngle({ x: 0, y: 0 }, -1)).toBe(Math.PI);
    expect(resolvePlayerRadarAngle({ x: 0, y: 4 }, 1)).toBeCloseTo(
      -Math.PI / 2,
      4,
    );
    expect(resolvePlayerRadarAngle({ x: 3, y: 0 }, -1)).toBeCloseTo(0, 4);
  });

  it("guards the M hotkey against modifiers, repeats, inputs, and other dialogs", () => {
    const baseEvent = {
      altKey: false,
      code: "KeyM",
      ctrlKey: false,
      defaultPrevented: false,
      metaKey: false,
      repeat: false,
      target: null,
    };

    expect(shouldToggleMapHotkey(baseEvent, false, false)).toBe(true);
    expect(shouldToggleMapHotkey(baseEvent, true, true)).toBe(true);
    expect(shouldToggleMapHotkey(baseEvent, false, true)).toBe(false);
    expect(
      shouldToggleMapHotkey({ ...baseEvent, ctrlKey: true }, false, false),
    ).toBe(false);
    expect(
      shouldToggleMapHotkey({ ...baseEvent, repeat: true }, false, false),
    ).toBe(false);
    expect(
      shouldToggleMapHotkey({ ...baseEvent, code: "KeyV" }, false, false),
    ).toBe(false);
    expect(
      shouldToggleMapHotkey(
        {
          ...baseEvent,
          target: {
            isContentEditable: false,
            tagName: "INPUT",
          } as unknown as EventTarget,
        },
        false,
        false,
      ),
    ).toBe(false);
  });
});
