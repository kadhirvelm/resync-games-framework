import { describe, expect, test } from "bun:test";
import {
  computeShieldBarSegments,
  SHIELD_EXPIRY_WARNING_SECONDS,
} from "../views/vitalBarSegments";

describe("computeShieldBarSegments", () => {
  test("returns zero shield geometry when no barrier is active", () => {
    expect(computeShieldBarSegments(75, 100, 0, 0)).toEqual({
      expiring: false,
      healthPercent: 75,
      overflow: false,
      shieldLeftPercent: 75,
      shieldValue: 0,
      shieldWidthPercent: 0,
    });
  });

  test("attaches shield directly to the right of HP when it fits within maxHealth", () => {
    const seg = computeShieldBarSegments(50, 100, 30, 4);
    expect(seg.overflow).toBe(false);
    expect(seg.healthPercent).toBe(50);
    expect(seg.shieldLeftPercent).toBe(50);
    expect(seg.shieldWidthPercent).toBe(30);
    expect(seg.shieldValue).toBe(30);
    expect(seg.expiring).toBe(false);
  });

  test("wraps overflowing shield right-to-left without shrinking HP fill", () => {
    const seg = computeShieldBarSegments(90, 100, 35, 3);
    expect(seg.overflow).toBe(true);
    expect(seg.healthPercent).toBe(90);
    expect(seg.shieldWidthPercent).toBe(35);
    expect(seg.shieldLeftPercent).toBe(65);
    expect(seg.shieldValue).toBe(35);
  });

  test("clamps oversized shields to 100% bar width while keeping exact readout value", () => {
    const seg = computeShieldBarSegments(100, 100, 180, 5);
    expect(seg.overflow).toBe(true);
    expect(seg.shieldLeftPercent).toBe(0);
    expect(seg.shieldWidthPercent).toBe(100);
    expect(seg.shieldValue).toBe(180);
  });

  test("flags expiry warning when remaining time falls at or below threshold", () => {
    expect(
      computeShieldBarSegments(80, 100, 20, SHIELD_EXPIRY_WARNING_SECONDS)
        .expiring,
    ).toBe(true);
    expect(computeShieldBarSegments(80, 100, 20, 0.4).expiring).toBe(true);
    expect(computeShieldBarSegments(80, 100, 20, 3.0).expiring).toBe(false);
  });
});
