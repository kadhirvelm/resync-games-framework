import { describe, expect, it } from "bun:test";
import {
  buildFeatheredPathMask,
  computeFeatheredPathFadeLayers,
  FEATHERED_PATH_INNER_FACTOR,
  FEATHERED_PATH_OUTER_FACTOR,
  type FeatheredPathInput,
  groupPathsByWidth,
} from "../views/canvas/featheredPathRenderer";

function computeCumulativeAlpha(
  layers: readonly { alpha: number }[],
): number[] {
  const result: number[] = [];
  let cumulative = 0;
  for (const layer of layers) {
    cumulative = cumulative + layer.alpha * (1 - cumulative);
    result.push(cumulative);
  }
  return result;
}

describe("featheredPathRenderer", () => {
  it("computes concentric fade layers whose cumulative alpha follows cubic smoothstep from 0 to 1", () => {
    const layers = computeFeatheredPathFadeLayers(24);
    expect(layers).toHaveLength(24);
    expect(layers[0]?.widthFactor).toBeLessThan(FEATHERED_PATH_OUTER_FACTOR);
    expect(layers[layers.length - 1]?.widthFactor).toBeCloseTo(
      FEATHERED_PATH_INNER_FACTOR,
      6,
    );

    // Widths strictly decrease from outer edge inward
    for (let i = 1; i < layers.length; i += 1) {
      const prev = layers[i - 1];
      const curr = layers[i];
      expect(curr?.widthFactor).toBeLessThan(prev?.widthFactor ?? Infinity);
    }

    // Cumulative opacity monotonically increases and matches smoothstep(u)
    const cumulative = computeCumulativeAlpha(layers);
    expect(cumulative[0]).toBeGreaterThan(0);
    expect(cumulative[0]).toBeLessThan(0.02);
    expect(cumulative[cumulative.length - 1]).toBeCloseTo(1, 6);

    for (let i = 0; i < cumulative.length; i += 1) {
      const u = (i + 1) / layers.length;
      const expectedSmoothstep = u * u * (3 - 2 * u);
      expect(cumulative[i]).toBeCloseTo(expectedSmoothstep, 6);
      if (i > 0) {
        expect(cumulative[i]).toBeGreaterThanOrEqual(cumulative[i - 1] ?? 0);
      }
    }
  });

  it("clamps degenerate step counts and inner/outer bounds safely", () => {
    const layers = computeFeatheredPathFadeLayers(1, 1.8, 0.5);
    expect(layers.length).toBe(2);
    for (const layer of layers) {
      expect(layer.alpha).toBeGreaterThanOrEqual(0);
      expect(layer.alpha).toBeLessThanOrEqual(1);
    }
    const cumulative = computeCumulativeAlpha(layers);
    expect(cumulative[cumulative.length - 1]).toBeCloseTo(1, 6);
  });

  it("groups valid paths by width and filters degenerate entries", () => {
    const paths: FeatheredPathInput[] = [
      { points: [{ x: 0, y: 0 }], width: 2.3 },
      {
        points: [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
        ],
        width: 0,
      },
      {
        points: [
          { x: 0, y: -6.5 },
          { x: 0, y: 5.2 },
        ],
        width: 2.3,
      },
      {
        points: [
          { x: -8.5, y: 0 },
          { x: 7.8, y: -3.6 },
        ],
        width: 1.7,
      },
      {
        points: [
          { x: 2, y: 2 },
          { x: 4, y: 4 },
        ],
        width: 2.301,
      },
    ];

    const grouped = groupPathsByWidth(paths);
    expect(grouped).toHaveLength(2);
    expect(grouped[0]?.width).toBe(2.3);
    expect(grouped[0]?.paths).toHaveLength(2);
    expect(grouped[1]?.width).toBe(1.7);
    expect(grouped[1]?.paths).toHaveLength(1);
  });

  it("returns null from buildFeatheredPathMask when there are no drawable paths or dimensions", () => {
    const toPx = (pt: { x: number; y: number }) => pt;
    expect(buildFeatheredPathMask([], 800, 600, 48, toPx)).toBeNull();
    expect(
      buildFeatheredPathMask(
        [{ points: [{ x: 0, y: 0 }], width: 2.7 }],
        800,
        600,
        48,
        toPx,
      ),
    ).toBeNull();
    expect(
      buildFeatheredPathMask(
        [
          {
            points: [
              { x: 0, y: 0 },
              { x: 5, y: 0 },
            ],
            width: 2.7,
          },
        ],
        0,
        600,
        48,
        toPx,
      ),
    ).toBeNull();
  });
});
