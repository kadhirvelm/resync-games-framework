import { describe, expect, it } from "bun:test";
import {
  advanceStartupPhase,
  confirmStartupDestination,
  createInitialStartupLoadState,
  getStartupProgressPercent,
  isStartupBlockingInput,
  resolveStartupDestination,
  STARTUP_HOME_ACCENT,
} from "../logic/refreshLoader";

describe("refreshLoader", () => {
  it("starts in locating phase with no confirmed destination", () => {
    const solo = createInitialStartupLoadState(false);
    expect(solo.phase).toBe("locating");
    expect(solo.destination).toBeNull();
    expect(solo.rejoiningCoop).toBe(false);
    expect(isStartupBlockingInput(solo.phase)).toBe(true);

    const coop = createInitialStartupLoadState(true);
    expect(coop.phase).toBe("locating");
    expect(coop.rejoiningCoop).toBe(true);
  });

  it("resolves Haven Town destination for solo and co-op", () => {
    const soloHome = resolveStartupDestination({
      isCoop: false,
      position: { x: 0, y: 0 },
      regionName: "Haven Town Square",
      zone: "home",
    });
    expect(soloHome.eyebrow).toBe("HAVEN TOWN");
    expect(soloHome.title).toBe("Haven Town Square");
    expect(soloHome.accentColor).toBe(STARTUP_HOME_ACCENT);

    const coopHome = resolveStartupDestination({
      isCoop: true,
      position: { x: 2, y: -3 },
      regionName: "Haven Town Square",
      zone: "home",
    });
    expect(coopHome.eyebrow).toBe("CO-OP · HAVEN TOWN");
    expect(coopHome.subtitle).toContain("town square");
  });

  it("resolves Tower Floor labels and accents for Wilds coordinates", () => {
    const floor1 = resolveStartupDestination({
      isCoop: false,
      position: { x: -160, y: 0 },
      regionName: "Mossroot Hollow",
      zone: "wilds",
    });
    expect(floor1.eyebrow).toBe("FLOOR 1");
    expect(floor1.title).toBe("Floor 1 · Mossroot Hollow");
    expect(floor1.accentColor).toBe("#22c55e");

    const coopFloor2 = resolveStartupDestination({
      isCoop: true,
      position: { x: -40, y: 0 },
      regionName: "Frostspire Reach",
      zone: "wilds",
    });
    expect(coopFloor2.eyebrow).toBe("CO-OP · FLOOR 2");
    expect(coopFloor2.title).toBe("Floor 2 · Frostspire Reach");
    expect(coopFloor2.accentColor).toBe("#38bdf8");
  });

  it("advances strictly forward through locating -> loading -> revealing -> ready", () => {
    const initial = createInitialStartupLoadState(false);
    const dest = resolveStartupDestination({
      isCoop: false,
      position: { x: -240, y: 0 },
      regionName: "Origin Clearing",
      zone: "wilds",
    });

    // Cannot skip straight to revealing or ready from locating
    expect(advanceStartupPhase(initial, "revealing")).toBe(initial);
    expect(advanceStartupPhase(initial, "ready")).toBe(initial);

    const loading = confirmStartupDestination(initial, dest);
    expect(loading.phase).toBe("loading");
    expect(loading.destination).toEqual(dest);
    expect(isStartupBlockingInput(loading.phase)).toBe(true);

    // Subsequent confirmations are idempotent no-ops
    const homeDest = resolveStartupDestination({
      isCoop: false,
      position: { x: 0, y: 0 },
      regionName: "Haven Town Square",
      zone: "home",
    });
    expect(confirmStartupDestination(loading, homeDest)).toBe(loading);

    // Cannot skip revealing
    expect(advanceStartupPhase(loading, "ready")).toBe(loading);

    const revealing = advanceStartupPhase(loading, "revealing");
    expect(revealing.phase).toBe("revealing");
    expect(isStartupBlockingInput(revealing.phase)).toBe(false);

    const ready = advanceStartupPhase(revealing, "ready");
    expect(ready.phase).toBe("ready");
    expect(isStartupBlockingInput(ready.phase)).toBe(false);
  });

  it("reports monotonic progress percentages across phases", () => {
    const locating = getStartupProgressPercent("locating");
    const loading = getStartupProgressPercent("loading");
    const revealing = getStartupProgressPercent("revealing");
    const ready = getStartupProgressPercent("ready");

    expect(locating).toBeGreaterThan(0);
    expect(loading).toBeGreaterThan(locating);
    expect(revealing).toBe(100);
    expect(ready).toBe(100);
  });
});
