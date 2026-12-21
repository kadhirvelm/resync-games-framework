import { describe, expect, test } from "bun:test";
import { createAdaptiveResolution } from "../logic/adaptiveResolution";

/** Feeds a repeating frame-time pattern into a controller. */
function feed(
  controller: ReturnType<typeof createAdaptiveResolution>,
  pattern: readonly number[],
  frames: number,
): void {
  for (let i = 0; i < frames; i += 1) {
    controller.recordFrame(pattern[i % pattern.length] ?? 16.7);
  }
}

describe("adaptiveResolution", () => {
  test("keeps full resolution at 60 fps, with isolated hitches", () => {
    const controller = createAdaptiveResolution(2);
    feed(controller, [...Array<number>(59).fill(16.7), 80], 1_200);
    expect(controller.getDprCap()).toBe(2);
  });

  test("steps down when fast and slow frames alternate around 40 fps", () => {
    const controller = createAdaptiveResolution(2);
    feed(controller, [16.7, 33.3], 130);
    expect(controller.getDprCap()).toBe(1.5);
    feed(controller, [16.7, 33.3], 130);
    expect(controller.getDprCap()).toBe(1);
  });

  test("ignores tab switches and displays with nothing to reduce", () => {
    const hidden = createAdaptiveResolution(2);
    feed(hidden, [400], 300);
    expect(hidden.getDprCap()).toBe(2);
    const standard = createAdaptiveResolution(1);
    feed(standard, [40], 600);
    expect(standard.recordFrame(40)).toBe(false);
  });
});
