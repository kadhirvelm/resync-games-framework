import { describe, expect, it } from "bun:test";
import { getTowerAltitudeAtmosphere } from "../views/canvas/towerAtmosphere";

describe("towerAtmosphere", () => {
  it("progresses smoothly from bright cloudy daytime sky at the base to starlit outer space at the summit", () => {
    const base = getTowerAltitudeAtmosphere(0);
    const floor1 = getTowerAltitudeAtmosphere(1);
    const floor2 = getTowerAltitudeAtmosphere(2);
    const floor3 = getTowerAltitudeAtmosphere(3);
    const floor4 = getTowerAltitudeAtmosphere(4);
    const summit = getTowerAltitudeAtmosphere(5);

    expect(base.cloudOpacity).toBeGreaterThan(floor1.cloudOpacity);
    expect(floor1.cloudOpacity).toBeGreaterThan(floor2.cloudOpacity);
    expect(floor2.cloudOpacity).toBeGreaterThan(floor3.cloudOpacity);
    expect(floor4.cloudOpacity).toBe(0);
    expect(summit.cloudOpacity).toBe(0);

    expect(base.starCount).toBe(0);
    expect(floor1.starCount).toBe(0);
    expect(floor2.starCount).toBeGreaterThan(0);
    expect(floor3.starCount).toBeGreaterThan(floor2.starCount);
    expect(floor4.starCount).toBeGreaterThan(floor3.starCount);
    expect(summit.starCount).toBeGreaterThanOrEqual(floor4.starCount);
  });

  it("clamps out-of-range floor numbers safely", () => {
    expect(getTowerAltitudeAtmosphere(-3).floorNumber).toBe(0);
    expect(getTowerAltitudeAtmosphere(99).floorNumber).toBe(5);
  });
});
