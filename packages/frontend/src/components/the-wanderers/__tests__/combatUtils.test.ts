import { describe, expect, test } from "bun:test";
import {
  clamp,
  findNearestEntity,
  mergeStatuses,
  mergeStatusInto,
  normalizeDir,
  pickBestTargetAlongAim,
  pushRingEffect,
} from "../logic/combatUtils";

describe("combatUtils", () => {
  test("clamp bounds values cleanly", () => {
    expect(clamp(-5, 0, 10)).toBe(0);
    expect(clamp(15, 0, 10)).toBe(10);
    expect(clamp(4, 0, 10)).toBe(4);
  });

  test("normalizeDir normalizes vectors and honors fallback for degenerate input", () => {
    const unit = normalizeDir({ x: 3, y: 4 });
    expect(unit.x).toBeCloseTo(0.6, 5);
    expect(unit.y).toBeCloseTo(0.8, 5);
    expect(normalizeDir({ x: 0, y: 0 })).toEqual({ x: 1, y: 0 });
    expect(normalizeDir({ x: 0, y: 0 }, { x: 0, y: 0 })).toEqual({
      x: 0,
      y: 0,
    });
  });

  test("mergeStatusInto and mergeStatuses keep longest duration and strongest magnitude", () => {
    const list = [{ durationSeconds: 2, kind: "burn", magnitude: 4 }];
    mergeStatusInto(list, { durationSeconds: 3.5, kind: "burn", magnitude: 2 });
    mergeStatusInto(list, {
      durationSeconds: 1,
      kind: "chill",
      magnitude: 0.4,
    });
    expect(list).toEqual([
      { durationSeconds: 3.5, kind: "burn", magnitude: 4 },
      { durationSeconds: 1, kind: "chill", magnitude: 0.4 },
    ]);

    const base = [{ durationSeconds: 2, kind: "bleed", magnitude: 3 }];
    const merged = mergeStatuses(base, [
      { durationSeconds: 1, kind: "bleed", magnitude: 6 },
    ]);
    expect(merged).toEqual([
      { durationSeconds: 2, kind: "bleed", magnitude: 6 },
    ]);
    // Base array remains untouched
    expect(base[0]?.magnitude).toBe(3);
  });

  test("findNearestEntity respects maxRadius, exclusions, and deterministic ID tie-breaking", () => {
    const entities = [
      { id: "enemy-b", position: { x: 2, y: 0 } },
      { id: "enemy-a", position: { x: -2, y: 0 } },
      { id: "enemy-far", position: { x: 10, y: 0 } },
    ];
    expect(
      findNearestEntity({ x: 0, y: 0 }, entities, { maxRadius: 5 })?.entity.id,
    ).toBe("enemy-a");
    expect(
      findNearestEntity({ x: 0, y: 0 }, entities, {
        excludeIds: new Set(["enemy-a"]),
        maxRadius: 5,
      })?.entity.id,
    ).toBe("enemy-b");
    expect(
      findNearestEntity({ x: 0, y: 0 }, entities, { maxRadius: 1 }),
    ).toBeNull();
  });

  test("pickBestTargetAlongAim prefers targets aligned with aim vector", () => {
    const targets = [
      { id: "behind", position: { x: -2, y: 0 } },
      { id: "ahead", position: { x: 2.2, y: 0 } },
      { id: "too-far", position: { x: 12, y: 0 } },
    ];
    expect(
      pickBestTargetAlongAim({ x: 0, y: 0 }, { x: 1, y: 0 }, targets, 8)?.id,
    ).toBe("ahead");
  });

  test("pushRingEffect appends a nova ring and increments nextIdRef", () => {
    const effects: Array<{
      affinity: null;
      angle: number;
      color: string;
      durationSeconds: number;
      id: string;
      kind: "nova";
      origin: { x: number; y: number };
      radius: number;
      remainingSeconds: number;
    }> = [];
    const nextIdRef = { value: 7 };
    pushRingEffect(
      effects,
      nextIdRef,
      "pack-rally",
      { x: 1, y: 2 },
      3,
      "#10b981",
      0.4,
      null,
    );
    expect(effects).toHaveLength(1);
    expect(effects[0]?.id).toBe("pack-rally-7");
    expect(nextIdRef.value).toBe(8);
  });
});
