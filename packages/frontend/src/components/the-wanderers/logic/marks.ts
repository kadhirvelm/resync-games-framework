import type { GridPoint } from "./wandererSimulation";

/** Supported mark archetypes that can stack on enemies and be detonated. */
export type EnemyMarkKind =
  "bleed-mark" | "ember-brand" | "frost-rune" | "ink-mark" | "wound";

/** Canonical presentation & stacking metadata for one mark archetype. */
export interface EnemyMarkDefinition {
  accentColor: string;
  bgColor: string;
  defaultDurationSeconds: number;
  defaultMaxStacks: number;
  description: string;
  kind: EnemyMarkKind;
  label: string;
}

/** Single source of truth for all 5 enemy mark archetypes. */
export const MARK_CATALOG: Record<EnemyMarkKind, EnemyMarkDefinition> = {
  "bleed-mark": {
    accentColor: "#dc2626",
    bgColor: "#fef2f2",
    defaultDurationSeconds: 6,
    defaultMaxStacks: 5,
    description: "Crimson mark: detonates for heavy burst damage per stack.",
    kind: "bleed-mark",
    label: "Hemorrhage",
  },
  "ember-brand": {
    accentColor: "#f97316",
    bgColor: "#fff7ed",
    defaultDurationSeconds: 6,
    defaultMaxStacks: 5,
    description: "Ember Brand: detonates in a fiery blast scaling with stacks.",
    kind: "ember-brand",
    label: "Brand",
  },
  "frost-rune": {
    accentColor: "#0284c7",
    bgColor: "#f0f9ff",
    defaultDurationSeconds: 6,
    defaultMaxStacks: 5,
    description: "Frost Rune: shatters for cold burst damage per stack.",
    kind: "frost-rune",
    label: "Rune",
  },
  "ink-mark": {
    accentColor: "#7c3aed",
    bgColor: "#f5f3ff",
    defaultDurationSeconds: 6,
    defaultMaxStacks: 5,
    description: "Ink Mark: detonates for arcane burst damage per stack.",
    kind: "ink-mark",
    label: "Ink Mark",
  },
  wound: {
    accentColor: "#be123c",
    bgColor: "#fff1f2",
    defaultDurationSeconds: 6,
    defaultMaxStacks: 5,
    description: "Open Wound: detonates for rending damage per stack.",
    kind: "wound",
    label: "Wound",
  },
};

/** Active mark stack living on an enemy instance. */
export interface EnemyMark {
  /** Base damage contributed per stack when detonated (scaled by ATK). */
  damageScalePerStack: number;
  kind: EnemyMarkKind;
  maxStacks: number;
  remainingSeconds: number;
  stacks: number;
}

/** Configuration for applying a mark onto an enemy. */
export interface MarkApplication {
  damageScalePerStack: number;
  durationSeconds: number;
  kind: EnemyMarkKind;
  maxStacks?: number;
  stacks?: number;
}

/** Result returned when detonating marks on a single enemy. */
export interface MarkDetonationResult {
  consumedStacks: number;
  damage: number;
  remainingMarks: EnemyMark[];
}

/**
 * Applies or refreshes a mark stack on an enemy's current mark list.
 * @param marks - Existing marks on the enemy
 * @param application - Mark payload to apply
 * @returns Updated immutable mark list
 */
export function applyMarkToList(
  marks: readonly EnemyMark[],
  application: MarkApplication,
): EnemyMark[] {
  const addStacks = Math.max(1, Math.floor(application.stacks ?? 1));
  const maxStacks = Math.max(1, Math.floor(application.maxStacks ?? 5));
  const existing = marks.find((m) => m.kind === application.kind);

  if (!existing) {
    return [
      ...marks,
      {
        damageScalePerStack: application.damageScalePerStack,
        kind: application.kind,
        maxStacks,
        remainingSeconds: application.durationSeconds,
        stacks: Math.min(maxStacks, addStacks),
      },
    ];
  }

  return marks.map((m) => {
    if (m.kind !== application.kind) return m;
    const cap = Math.max(m.maxStacks, maxStacks);
    return {
      ...m,
      damageScalePerStack: Math.max(
        m.damageScalePerStack,
        application.damageScalePerStack,
      ),
      maxStacks: cap,
      remainingSeconds: Math.max(
        m.remainingSeconds,
        application.durationSeconds,
      ),
      stacks: Math.min(cap, m.stacks + addStacks),
    };
  });
}

/**
 * Advances mark durations by `dtSeconds` and drops expired marks.
 * @param marks - Active enemy marks
 * @param dtSeconds - Elapsed step in seconds
 * @returns Surviving marks
 */
export function stepEnemyMarks(
  marks: readonly EnemyMark[],
  dtSeconds: number,
): EnemyMark[] {
  if (marks.length === 0 || dtSeconds <= 0) return marks as EnemyMark[];
  return marks
    .map((m) => ({ ...m, remainingSeconds: m.remainingSeconds - dtSeconds }))
    .filter((m) => m.remainingSeconds > 0);
}

/**
 * Detonates matching marks (or all marks when `filterKind` is omitted) on an
 * enemy, returning total burst damage scaled by `baseAttack` and remaining marks.
 * @param marks - Active marks on the enemy
 * @param baseAttack - Player's current attack damage
 * @param bonusDamageScale - Additional multiplier applied to detonation burst
 * @param filterKind - Optional specific mark kind to pop
 * @returns Consumed stack count, burst damage, and remaining marks
 */
export function detonateMarksOnList(
  marks: readonly EnemyMark[],
  baseAttack: number,
  bonusDamageScale = 1,
  filterKind?: EnemyMarkKind,
): MarkDetonationResult {
  if (marks.length === 0) {
    return { consumedStacks: 0, damage: 0, remainingMarks: [] };
  }

  let consumedStacks = 0;
  let totalScale = 0;
  const remainingMarks: EnemyMark[] = [];

  for (const mark of marks) {
    if (filterKind && mark.kind !== filterKind) {
      remainingMarks.push(mark);
      continue;
    }
    consumedStacks += mark.stacks;
    totalScale += mark.stacks * mark.damageScalePerStack;
  }

  if (consumedStacks === 0) {
    return { consumedStacks: 0, damage: 0, remainingMarks };
  }

  const damage = Math.max(
    1,
    Math.round(baseAttack * totalScale * bonusDamageScale),
  );
  return { consumedStacks, damage, remainingMarks };
}

/**
 * Returns total mark stacks across all mark kinds on an enemy.
 * @param marks - Active enemy marks
 * @returns Total stack count
 */
export function countTotalMarkStacks(marks: readonly EnemyMark[]): number {
  let total = 0;
  for (const mark of marks) {
    total += mark.stacks;
  }
  return total;
}

/**
 * Finds whether a world coordinate lies inside a circular mark/detonation radius.
 * @param origin - Center of the ability
 * @param target - Enemy coordinate
 * @param radius - Ability radius
 * @param targetRadius - Enemy collision radius
 * @returns True if inside range
 */
export function isWithinMarkRadius(
  origin: GridPoint,
  target: GridPoint,
  radius: number,
  targetRadius = 0,
): boolean {
  return (
    Math.hypot(target.x - origin.x, target.y - origin.y) <=
    radius + targetRadius
  );
}

/** Result returned when reconciling enemy marks with a `rupture` critical hit. */
export interface RuptureMarkOutcome extends MarkDetonationResult {
  triggered: boolean;
}

/**
 * Reconciles active marks against the `rupture` elemental reaction prerequisite
 * (`mark` + `crit`). Consumes all marks for bonus burst damage only on crit.
 * @param marks - Active enemy marks
 * @param baseAttack - Attacker base attack value
 * @param isCrit - Whether the triggering hit was a critical strike
 * @param bonusDamageScale - Multiplier applied on top of mark scaling (default `1.25`)
 * @returns Detonation outcome with `triggered` flag
 */
export function reconcileMarksWithRupture(
  marks: readonly EnemyMark[],
  baseAttack: number,
  isCrit: boolean,
  bonusDamageScale = 1.25,
): RuptureMarkOutcome {
  if (!isCrit || countTotalMarkStacks(marks) <= 0) {
    return {
      consumedStacks: 0,
      damage: 0,
      remainingMarks: marks as EnemyMark[],
      triggered: false,
    };
  }
  const result = detonateMarksOnList(marks, baseAttack, bonusDamageScale);
  return { ...result, triggered: result.consumedStacks > 0 };
}
