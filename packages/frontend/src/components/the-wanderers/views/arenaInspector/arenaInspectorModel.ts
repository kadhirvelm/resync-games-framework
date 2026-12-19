import {
  ARENA_PRESET_CATALOG,
  type ArenaPlaybackSpeed,
  type ArenaPresetId,
} from "../../logic/powerLab/arena";
import type { ArenaScenarioConfig } from "../../logic/powerLab/types";
import type { STATUS_CATALOG } from "../../logic/statusReactions";

/** Playback rates offered by the Arena scenario controls (affect playback rate only). */
export const PLAYBACK_SPEED_OPTIONS: readonly ArenaPlaybackSpeed[] = [
  0.25, 0.5, 1,
];

/** Common pre-applied status chips offered in `ArenaScenarioControls`. */
export const PATCH_TARGET_STATUS_PRESETS: readonly (keyof typeof STATUS_CATALOG)[] =
  ["wet", "shock", "burn", "chill", "bleed", "poison", "oiled", "stun", "root"];

/**
 * Returns a human-readable preset label, explicitly marking `simulated-coop`
 * as local simulated allies with zero network writes.
 * @param presetId - Canonical Arena preset ID
 * @returns Display label for UI selectors and headers
 */
export function getPresetDisplayLabel(presetId: ArenaPresetId): string {
  if (presetId === "simulated-coop") {
    return "Simulated Co-op (Local Simulated Allies — No Network)";
  }
  const found = ARENA_PRESET_CATALOG.find((p) => p.id === presetId);
  return found?.label ?? presetId;
}

/**
 * Clamps a numeric scenario input safely, optionally rounding to an integer.
 * Returns `fallback` if the parsed input is non-finite.
 * @param raw - Input string or number
 * @param min - Minimum allowed value
 * @param max - Maximum allowed value
 * @param fallback - Value returned when input is blank or invalid
 * @param integer - Whether to round to the nearest integer
 * @returns Validated finite number within `[min, max]`
 */
export function clampNumericScenarioField(
  raw: number | string,
  min: number,
  max: number,
  fallback: number,
  integer = false,
): number {
  const parsed = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(parsed)) return fallback;
  const clamped = Math.min(max, Math.max(min, parsed));
  return integer ? Math.round(clamped) : clamped;
}

/**
 * Applies a partial patch cleanly to `ArenaScenarioConfig`, keeping arrays cloned.
 * @param scenario - Current scenario config
 * @param patch - Partial update
 * @returns Next immutable `ArenaScenarioConfig`
 */
export function patchScenarioConfig(
  scenario: ArenaScenarioConfig,
  patch: Partial<ArenaScenarioConfig>,
): ArenaScenarioConfig {
  return {
    ...scenario,
    ...patch,
    preAppliedStatuses: patch.preAppliedStatuses
      ? [...patch.preAppliedStatuses]
      : [...scenario.preAppliedStatuses],
  };
}
