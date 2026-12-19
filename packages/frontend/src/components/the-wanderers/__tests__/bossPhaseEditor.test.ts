import { expect, it } from "bun:test";
import { createDefaultBossConstruct } from "../logic/bossLab";
import {
  appendPhase,
  phaseBounds,
  phaseRange,
  phaseStart,
} from "../logic/bossLab/phaseEditor";
import {
  createInitialGameplayState,
  spawnBossConstruct,
  stepGameplayLoop,
  triggerBossConstructAction,
} from "../logic/gameplayLoop";

it("copies a phase independently and keeps HP triggers in descending order", () => {
  const boss = createDefaultBossConstruct();
  const phases = appendPhase(boss.phases);
  expect(phases).toHaveLength(3);
  expect(phases[2]?.attackSlots).toEqual(phases[1]?.attackSlots);
  expect(phases[2]?.attackSlots).not.toBe(phases[1]?.attackSlots);
  expect(phaseRange(phases, 1)).toBe("55% → 30% HP");
  expect(phaseBounds(phases, 1)).toEqual({ max: 85, min: 31 });
  expect(phaseBounds(phases, 2).max).toBe(54);
  expect(appendPhase(phases)).toBe(phases);
});

it("enters phase 2 at exactly 176/320 and never rewinds after skipping a threshold", () => {
  const boss = createDefaultBossConstruct();
  boss.phases = appendPhase(boss.phases);
  const pos = { x: 0, y: 0 };
  const game = spawnBossConstruct(
    { ...createInitialGameplayState(), enemies: [] },
    boss,
    pos,
  );
  const entry = phaseStart(boss, 1);
  expect(entry.health).toBe(176);
  const advance = triggerBossConstructAction(game, pos, "next-phase").gameplay;
  expect(advance.enemies[0]?.health).toBe(entry.health);
  expect(
    stepGameplayLoop(advance, pos, false, 0.05).gameplay.enemies[0]?.bossRuntime
      ?.activePhaseIndex,
  ).toBe(1);
  const skipped = stepGameplayLoop(
    { ...game, enemies: game.enemies.map((e) => ({ ...e, health: 80 })) },
    pos,
    false,
    0.05,
  ).gameplay;
  expect(
    stepGameplayLoop(skipped, pos, false, 0.05).gameplay.enemies[0]?.bossRuntime
      ?.activePhaseIndex,
  ).toBe(2);
  expect(phaseStart(boss, 2, true).triggeredPhaseIndices).toEqual([0, 1, 2]);
});

it("distinguishes replaying rebirth from testing a move on the restored bar", () => {
  const boss = createDefaultBossConstruct();
  const last = boss.phases[1];
  if (!last) throw new Error("Expected phase 2");
  last.transition = "rebirth-bar";
  expect(appendPhase(boss.phases)).toBe(boss.phases);
  expect(phaseStart(boss, 1).health).toBe(1);
  expect(phaseStart(boss, 1, true).health).toBe(192);
  expect(phaseStart(boss, 1, true).rebirthTriggered).toBe(true);
});
