import {
  MELEE_WEAPON_CATALOG,
  MELEE_WEAPON_ORDER,
  type MeleeWeaponKind,
} from "./meleeSkills";
import {
  RANGED_WEAPON_CATALOG,
  RANGED_WEAPON_ORDER,
  type RangedWeaponKind,
} from "./rangedProjectiles";
import type { GridPoint } from "./wandererSimulation";

/** Which weapon pool random/chaos rolls draw from. */
export type ComboWeaponPool = "all" | "melee" | "ranged";

/** Whether the combo rolls fresh random weapons each cast or fires a custom ordered chain. */
export type ComboWeaponMode = "chaos" | "chain";

/** Movement/lunge pairing overlaid onto combo steps (e.g. Whip lunge with Throwing Cards). */
export type ComboMovementOverlay =
  "none" | "per-step" | "random-melee" | MeleeWeaponKind;

/** One authored step slot in a combo chain (concrete melee/ranged weapon or random roll). */
export type ComboStepSlot =
  | { kind: "melee"; weapon: MeleeWeaponKind }
  | { kind: "ranged"; weapon: RangedWeaponKind }
  | { kind: "random"; pool: ComboWeaponPool };

/** Authored combo weapon configuration stored on `SandboxDraft` and `PowerRecipe`. */
export interface ComboWeaponConfig {
  mode: ComboWeaponMode;
  movementOverlay: ComboMovementOverlay;
  pool: ComboWeaponPool;
  stepCount: number;
  stepDelaySeconds: number;
  steps: ComboStepSlot[];
}

/** Concrete weapon step after resolving `"chaos"` / `"random"` rolls for a single cast. */
export interface ResolvedComboStep {
  color: string;
  delaySeconds: number;
  domain: "melee" | "ranged";
  label: string;
  movementWeapon: MeleeWeaponKind | null;
  stepIndex: number;
  weaponKind: MeleeWeaponKind | RangedWeaponKind;
}

/** Runtime queued follow-up combo step stored on `PowerLabRuntimeState`. */
export interface PendingComboStepRuntime {
  actorId: string;
  aimDir: GridPoint;
  baseDamage: number;
  castId: string;
  chargeRatio: number;
  color: string;
  delayRemainingSeconds: number;
  domain: "melee" | "ranged";
  id: string;
  label: string;
  movementWeapon: MeleeWeaponKind | null;
  orderedStatuses: readonly string[];
  stepIndex: number;
  stepTotal: number;
  weaponKind: MeleeWeaponKind | RangedWeaponKind;
}

export const COMBO_MIN_STEPS = 2;
export const COMBO_MAX_STEPS = 5;
export const COMBO_MIN_DELAY_SECONDS = 0;
export const COMBO_MAX_DELAY_SECONDS = 0.55;

/** Default starting combo: Chaos mode firing 3 random weapons in a crisp 0.18s series. */
export function createDefaultComboWeaponConfig(): ComboWeaponConfig {
  return {
    mode: "chaos",
    movementOverlay: "per-step",
    pool: "all",
    stepCount: 3,
    stepDelaySeconds: 0.18,
    steps: [
      { kind: "melee", weapon: "whip" },
      { kind: "ranged", weapon: "throwing-cards" },
      { kind: "random", pool: "all" },
    ],
  };
}

/**
 * Picks a random weapon from the requested pool, avoiding repeating `excludeKey`
 * when at least two choices exist.
 * @param rng - Deterministic or live RNG returning `[0, 1)`
 * @param pool - `"all"`, `"melee"`, or `"ranged"`
 * @param excludeKey - Optional previous pick (`"melee:whip"` or `"ranged:bow"`) to avoid back-to-back dupes
 * @returns Concrete `{ domain, weaponKind, label, color }`
 */
export function pickRandomComboWeapon(
  rng: () => number,
  pool: ComboWeaponPool,
  excludeKey?: string,
): {
  color: string;
  domain: "melee" | "ranged";
  label: string;
  weaponKind: MeleeWeaponKind | RangedWeaponKind;
} {
  const candidates: Array<{
    color: string;
    domain: "melee" | "ranged";
    key: string;
    label: string;
    weaponKind: MeleeWeaponKind | RangedWeaponKind;
  }> = [];

  if (pool === "all" || pool === "melee") {
    for (const kind of MELEE_WEAPON_ORDER) {
      const def = MELEE_WEAPON_CATALOG[kind];
      candidates.push({
        color: def.color,
        domain: "melee",
        key: `melee:${kind}`,
        label: def.label,
        weaponKind: kind,
      });
    }
  }
  if (pool === "all" || pool === "ranged") {
    for (const kind of RANGED_WEAPON_ORDER) {
      const def = RANGED_WEAPON_CATALOG[kind];
      candidates.push({
        color: def.color,
        domain: "ranged",
        key: `ranged:${kind}`,
        label: def.label,
        weaponKind: kind,
      });
    }
  }

  const filtered =
    excludeKey && candidates.length > 1
      ? candidates.filter((c) => c.key !== excludeKey)
      : candidates;
  const list = filtered.length > 0 ? filtered : candidates;
  const idx = Math.min(
    list.length - 1,
    Math.floor(Math.max(0, rng()) * list.length),
  );
  const chosen = list[idx] ?? candidates[0];
  if (!chosen) {
    const fallback = MELEE_WEAPON_CATALOG.punch;
    return {
      color: fallback.color,
      domain: "melee",
      label: fallback.label,
      weaponKind: "punch",
    };
  }
  return {
    color: chosen.color,
    domain: chosen.domain,
    label: chosen.label,
    weaponKind: chosen.weaponKind,
  };
}

function resolveMovementWeaponForStep(
  overlay: ComboMovementOverlay,
  domain: "melee" | "ranged",
  weaponKind: MeleeWeaponKind | RangedWeaponKind,
  rng: () => number,
): MeleeWeaponKind | null {
  if (overlay === "none") return null;
  if (overlay === "per-step") {
    return domain === "melee" ? (weaponKind as MeleeWeaponKind) : null;
  }
  if (overlay === "random-melee") {
    const idx = Math.min(
      MELEE_WEAPON_ORDER.length - 1,
      Math.floor(Math.max(0, rng()) * MELEE_WEAPON_ORDER.length),
    );
    return MELEE_WEAPON_ORDER[idx] ?? "punch";
  }
  return overlay;
}

/**
 * Resolves a `ComboWeaponConfig` into an ordered list of concrete staggered
 * weapon steps using the supplied RNG.
 * @param config - Authored combo weapon config
 * @param rng - Deterministic or live RNG returning `[0, 1)`
 * @returns Ordered `ResolvedComboStep[]` ready for execution
 */
export function resolveComboSteps(
  config: ComboWeaponConfig,
  rng: () => number,
): ResolvedComboStep[] {
  const safeDelay = Math.min(
    COMBO_MAX_DELAY_SECONDS,
    Math.max(
      COMBO_MIN_DELAY_SECONDS,
      Number.isFinite(config.stepDelaySeconds) ? config.stepDelaySeconds : 0.18,
    ),
  );
  const count =
    config.mode === "chaos"
      ? Math.min(
          COMBO_MAX_STEPS,
          Math.max(COMBO_MIN_STEPS, Math.floor(config.stepCount || 3)),
        )
      : Math.min(
          COMBO_MAX_STEPS,
          Math.max(COMBO_MIN_STEPS, config.steps.length || 2),
        );

  const resolved: ResolvedComboStep[] = [];
  let prevKey: string | undefined;

  for (let i = 0; i < count; i += 1) {
    let pick: {
      color: string;
      domain: "melee" | "ranged";
      label: string;
      weaponKind: MeleeWeaponKind | RangedWeaponKind;
    };

    if (config.mode === "chaos") {
      pick = pickRandomComboWeapon(rng, config.pool, prevKey);
    } else {
      const slot = config.steps[i] ?? { kind: "random", pool: config.pool };
      if (slot.kind === "melee") {
        const def = MELEE_WEAPON_CATALOG[slot.weapon];
        pick = {
          color: def.color,
          domain: "melee",
          label: def.label,
          weaponKind: slot.weapon,
        };
      } else if (slot.kind === "ranged") {
        const def = RANGED_WEAPON_CATALOG[slot.weapon];
        pick = {
          color: def.color,
          domain: "ranged",
          label: def.label,
          weaponKind: slot.weapon,
        };
      } else {
        pick = pickRandomComboWeapon(rng, slot.pool, prevKey);
      }
    }

    prevKey = `${pick.domain}:${pick.weaponKind}`;
    // A simultaneous volley rolls at most one movement, even in Chaos mode.
    const movementWeapon =
      safeDelay === 0 && i > 0
        ? null
        : resolveMovementWeaponForStep(
            config.movementOverlay,
            pick.domain,
            pick.weaponKind,
            rng,
          );

    resolved.push({
      color: pick.color,
      delaySeconds: Number((i * safeDelay).toFixed(3)),
      domain: pick.domain,
      label: pick.label,
      movementWeapon,
      stepIndex: i,
      weaponKind: pick.weaponKind,
    });
  }

  // Move before the first attack, even when the first melee weapon comes later.
  if (safeDelay === 0 && config.movementOverlay === "per-step" && resolved[0]) {
    const melee = resolved.find((step) => step.domain === "melee");
    if (melee) resolved[0].movementWeapon = melee.weaponKind as MeleeWeaponKind;
  }
  return resolved;
}

/** Encodes a `ComboStepSlot[]` into a compact JSON-safe string for `PowerRecipe` params. */
export function encodeComboSteps(steps: readonly ComboStepSlot[]): string {
  return steps
    .map((s) => {
      if (s.kind === "melee") return `m:${s.weapon}`;
      if (s.kind === "ranged") return `r:${s.weapon}`;
      return `x:${s.pool}`;
    })
    .join(",");
}

/** Decodes a compact `encodeComboSteps` string back into `ComboStepSlot[]`. */
export function decodeComboSteps(raw: string): ComboStepSlot[] {
  if (!raw.trim()) return createDefaultComboWeaponConfig().steps;
  const out: ComboStepSlot[] = [];
  for (const token of raw.split(",")) {
    const trimmed = token.trim();
    if (trimmed.startsWith("m:")) {
      const weapon = trimmed.slice(2) as MeleeWeaponKind;
      if (weapon in MELEE_WEAPON_CATALOG) {
        out.push({ kind: "melee", weapon });
      }
    } else if (trimmed.startsWith("r:")) {
      const weapon = trimmed.slice(2) as RangedWeaponKind;
      if (weapon in RANGED_WEAPON_CATALOG) {
        out.push({ kind: "ranged", weapon });
      }
    } else if (trimmed.startsWith("x:")) {
      const pool = trimmed.slice(2);
      if (pool === "all" || pool === "melee" || pool === "ranged") {
        out.push({ kind: "random", pool });
      }
    }
  }
  return out.length >= 2 ? out : createDefaultComboWeaponConfig().steps;
}

/** Formats a readable combo label such as `"Whip → Throwing Cards → Katana"`. */
export function formatComboSequenceLabel(
  steps: readonly Pick<ResolvedComboStep, "label">[],
  simultaneous = false,
): string {
  return steps.map((s) => s.label).join(simultaneous ? " + " : " → ");
}

/** Formats an authored `ComboStepSlot` for buttons and summaries. */
export function formatComboSlotLabel(slot: ComboStepSlot): string {
  if (slot.kind === "melee") {
    return MELEE_WEAPON_CATALOG[slot.weapon].label;
  }
  if (slot.kind === "ranged") {
    return RANGED_WEAPON_CATALOG[slot.weapon].label;
  }
  if (slot.pool === "melee") return "Random Melee";
  if (slot.pool === "ranged") return "Random Ranged";
  return "Chaos (Any)";
}

/** Builds a concise summary tag line for the authored `ComboWeaponConfig`. */
export function describeComboWeaponConfig(config: ComboWeaponConfig): string {
  const moveLabel =
    config.movementOverlay === "per-step"
      ? ""
      : config.movementOverlay === "none"
        ? " · stationary"
        : config.movementOverlay === "random-melee"
          ? " · random movement"
          : ` · ${MELEE_WEAPON_CATALOG[config.movementOverlay].label} movement`;

  if (config.mode === "chaos") {
    const poolLabel =
      config.pool === "all"
        ? "any weapon"
        : config.pool === "melee"
          ? "melee"
          : "ranged";
    if (config.stepDelaySeconds === 0)
      return `Chaos ×${config.stepCount} (${poolLabel}) at once${moveLabel}`;
    return `Chaos ×${config.stepCount} (${poolLabel}) every ${config.stepDelaySeconds.toFixed(2)}s${moveLabel}`;
  }
  if (config.stepDelaySeconds === 0)
    return `${config.steps.map(formatComboSlotLabel).join(" + ")} at once${moveLabel}`;
  return `${config.steps.map(formatComboSlotLabel).join(" → ")} (${config.stepDelaySeconds.toFixed(2)}s)${moveLabel}`;
}
