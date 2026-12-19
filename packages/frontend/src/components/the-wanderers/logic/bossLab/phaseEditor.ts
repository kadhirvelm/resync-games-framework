import type { BossConstructBlueprint, BossPhaseConfig } from "./types";

type Phases = BossConstructBlueprint["phases"];

/** Return the valid trigger range between neighboring phases, reserving room for a finale. */
export function phaseBounds(phases: Phases, index: number) {
  const previous = phases[index - 1];
  const next = phases[index + 1];
  let min = index === 1 ? 16 : 15;
  if (next && next.transition !== "rebirth-bar")
    min = Math.max(min, next.triggerHpPercent + 1);
  return { max: Math.min(85, (previous?.triggerHpPercent ?? 100) - 1), min };
}

/** Copy the last phase as an editable escalation without changing earlier attacks. */
export function appendPhase(phases: Phases): Phases {
  const last = phases.at(-1) ?? phases[0];
  if (
    phases.length >= 3 ||
    last.transition === "rebirth-bar" ||
    last.triggerHpPercent <= 15
  )
    return phases;
  return [
    ...phases,
    {
      ...structuredClone(last),
      paceMultiplier: Math.min(
        1.5,
        Number((last.paceMultiplier + 0.15).toFixed(2)),
      ),
      title: phases.length === 1 ? "Escalation" : "Final stand",
      transition: "roar-shockwave",
      triggerHpPercent: Math.max(15, Math.round(last.triggerHpPercent * 0.55)),
    },
  ];
}

/** Describe the health interval in play order, including a revived final bar. */
export function phaseRange(phases: Phases, index: number) {
  const phase = phases[index] ?? phases[0];
  const next = phases[index + 1];
  if (index && phase.transition === "rebirth-bar") return "Rebirth · 60% → 0%";
  if (next?.transition === "rebirth-bar")
    return `${phase.triggerHpPercent}% → rebirth`;
  return `${phase.triggerHpPercent}% → ${next?.triggerHpPercent ?? 0}% HP`;
}

/** Seed a preview just before entry, or inside the selected phase for isolated move tests. */
export function phaseStart(
  boss: BossConstructBlueprint,
  index: number,
  testMove = false,
) {
  const phase: BossPhaseConfig = boss.phases[index] ?? boss.phases[0];
  const rebirth = index > 0 && phase.transition === "rebirth-bar";
  const health = Math.floor(
    (boss.stats.maxHealth * phase.triggerHpPercent) / 100,
  );
  const activePhaseIndex = testMove ? index : Math.max(0, index - 1);
  const rebirthHp = testMove ? Math.round(boss.stats.maxHealth * 0.6) : 1;
  return {
    activePhaseIndex,
    health: rebirth ? rebirthHp : health,
    rebirthTriggered: rebirth && testMove,
    triggeredPhaseIndices: Array.from(
      { length: activePhaseIndex + 1 },
      (_, i) => i,
    ),
  };
}
