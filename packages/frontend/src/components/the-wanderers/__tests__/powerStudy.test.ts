import { expect, test } from "bun:test";
import { buildPowerStudy, STUDY_FPS } from "../logic/powerStudy";
import {
  buildSandboxSearchIndex,
  createDefaultSandboxDraft,
  flightGroups,
  searchSandboxEntries,
  selectModifier,
} from "../logic/sandboxBuilder";

test("study keeps the launch frame intact and captures contact with a target", () => {
  const d = createDefaultSandboxDraft();
  d.rangedKeys = ["coneTriple", "pierceTwo"];
  const study = buildPowerStudy(d);
  expect(study.frames).toHaveLength(2 * STUDY_FPS + 1);
  expect(study.frames[0]?.playerProjectiles).toHaveLength(3);
  expect(study.contact).toBeGreaterThan(0);
  expect(
    study.frames[study.contact]?.enemies[0]?.hitFlashSeconds,
  ).toBeGreaterThan(0);
  expect(
    buildPowerStudy(createDefaultSandboxDraft()).frames[0]?.playerProjectiles,
  ).toHaveLength(1);
});
test("conflicting choices never replace an existing pick", () => {
  expect(
    selectModifier(["fastBolt", "coneTriple"], "ringBurst", flightGroups),
  ).toEqual(["fastBolt", "coneTriple"]);
  expect(
    selectModifier(["homing", "boomerang"], "orbitGuard", flightGroups),
  ).toEqual(["homing", "boomerang"]);
});
test("search opens the specific defense or ground effect instead of a generic category", () => {
  const index = buildSandboxSearchIndex();
  expect(searchSandboxEntries(index, "heal")[0]?.patch?.defenseMode).toBe(
    "heal",
  );
  expect(searchSandboxEntries(index, "web")[0]?.patch?.groundZoneKind).toBe(
    "web",
  );
});

test("companion study fills all pack slots when +1 Slot is selected", () => {
  const single = createDefaultSandboxDraft();
  single.root = "companion";
  expect(buildPowerStudy(single).frames[0]?.companions).toHaveLength(1);

  const expanded = createDefaultSandboxDraft();
  expanded.root = "companion";
  expanded.companionModKeys = ["extraCompanionSlot"];
  const study = buildPowerStudy(expanded);
  expect(study.frames[0]?.companions.length).toBeGreaterThan(1);
  expect(study.detail).toContain("slots");
});
test("ring plus orbit produces six distinct positions instead of overlapping pairs", () => {
  const d = createDefaultSandboxDraft();
  d.rangedKeys = ["orbitGuard", "ringBurst"];
  const shots = buildPowerStudy(d).frames[0]?.playerProjectiles;
  expect(
    new Set(
      shots?.map(
        (p) => `${p.position.x.toFixed(2)},${p.position.y.toFixed(2)}`,
      ),
    ).size,
  ).toBe(6);
});
