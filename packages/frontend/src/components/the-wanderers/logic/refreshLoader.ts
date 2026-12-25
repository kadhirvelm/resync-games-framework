import type { WanderersZone } from "@resync-game-framework/api";
import type { GridPoint } from "./wandererSimulation";
import { formatTowerRegionLabel, getTowerFloorForX } from "./worldMap";

/**
 * Lifecycle phase for the initial mount / page-refresh loading screen:
 * - `"locating"`: Confirming where the Wanderer is (saved solo progression or co-op room).
 * - `"loading"`: Destination confirmed; warming assets and painting the settled world behind the curtain.
 * - `"revealing"`: Fading the curtain out smoothly to reveal the settled canvas and HUD.
 * - `"ready"`: Overlay unmounted and full gameplay control active.
 */
export type StartupLoadPhase = "locating" | "loading" | "revealing" | "ready";

/**
 * Resolved destination metadata displayed once the Wanderer's location is confirmed.
 */
export interface StartupDestination {
  /** Accent hex color matching Haven Town or the current Tower Floor. */
  accentColor: string;
  /** Compact uppercase eyebrow label (e.g. `"HAVEN TOWN"`, `"FLOOR 2"`). */
  eyebrow: string;
  /** Whether the Wanderer is resuming a co-op session. */
  isCoop: boolean;
  /** Canonical biome/region name (e.g. `"Mossroot Hollow"`, `"Haven Town Square"`). */
  regionName: string;
  /** Concise secondary status line shown while loading the confirmed area. */
  subtitle: string;
  /** Expressive display title shown in the storybook serif heading. */
  title: string;
  /** Confirmed world zone. */
  zone: WanderersZone;
}

/**
 * Immutable state snapshot for the refresh loading screen.
 */
export interface StartupLoadState {
  destination: StartupDestination | null;
  phase: StartupLoadPhase;
  rejoiningCoop: boolean;
}

/** Minimum settle time in `"loading"` so the confirmed destination reads smoothly without strobing. */
export const STARTUP_LOADING_MIN_MS = 280;

/** CSS crossfade duration in `"revealing"` before unmounting the overlay. */
export const STARTUP_REVEAL_DURATION_MS = 280;

/** Hard upper bound for `"locating"` so offline or stalled requests never trap the player. */
export const STARTUP_LOCATE_TIMEOUT_MS = 4500;

/** Default warm amber accent while locating the Wanderer. */
export const STARTUP_LOCATING_ACCENT = "#d97706";

/** Haven Town emerald accent for the confirmed town square. */
export const STARTUP_HOME_ACCENT = "#10b981";

/**
 * Creates the initial startup loading state on mount / page refresh.
 * @param rejoiningCoop - True when a `?room=` or stored co-op room code is being rejoined
 * @returns Initial `"locating"` state
 */
export function createInitialStartupLoadState(
  rejoiningCoop: boolean,
): StartupLoadState {
  return {
    destination: null,
    phase: "locating",
    rejoiningCoop,
  };
}

/**
 * Resolves display metadata for a confirmed Wanderer location.
 * @param params - Confirmed zone, world position, canonical region name, and co-op flag
 * @returns Destination descriptor for the loading screen
 */
export function resolveStartupDestination(params: {
  isCoop: boolean;
  position: GridPoint;
  regionName: string;
  zone: WanderersZone;
}): StartupDestination {
  if (params.zone === "home") {
    return {
      accentColor: STARTUP_HOME_ACCENT,
      eyebrow: params.isCoop ? "CO-OP · HAVEN TOWN" : "HAVEN TOWN",
      isCoop: params.isCoop,
      regionName: "Haven Town Square",
      subtitle: params.isCoop
        ? "Gathering in the town square…"
        : "Preparing the town square…",
      title: "Haven Town Square",
      zone: "home",
    };
  }

  const floor = getTowerFloorForX(params.position.x);
  const title = formatTowerRegionLabel(params.regionName);

  return {
    accentColor: floor.accentColor,
    eyebrow: params.isCoop ? `CO-OP · ${floor.shortLabel}` : floor.shortLabel,
    isCoop: params.isCoop,
    regionName: params.regionName,
    subtitle: params.isCoop
      ? "Syncing party & floor terrain…"
      : "Loading floor terrain & gear…",
    title,
    zone: "wilds",
  };
}

/**
 * Transitions from `"locating"` to `"loading"` once the Wanderer's destination is confirmed.
 * Idempotent: ignored if the loader has already moved past `"locating"`.
 * @param state - Current startup load state
 * @param destination - Confirmed destination metadata
 * @returns Next startup load state
 */
export function confirmStartupDestination(
  state: StartupLoadState,
  destination: StartupDestination,
): StartupLoadState {
  if (state.phase !== "locating") {
    return state;
  }
  return {
    ...state,
    destination,
    phase: "loading",
  };
}

/**
 * Advances the startup loader to `"revealing"` or `"ready"` along the forward-only lifecycle.
 * @param state - Current startup load state
 * @param nextPhase - Target forward phase
 * @returns Next startup load state
 */
export function advanceStartupPhase(
  state: StartupLoadState,
  nextPhase: "revealing" | "ready",
): StartupLoadState {
  if (nextPhase === "revealing" && state.phase === "loading") {
    return { ...state, phase: "revealing" };
  }
  if (nextPhase === "ready" && state.phase === "revealing") {
    return { ...state, phase: "ready" };
  }
  return state;
}

/**
 * Returns whether gameplay input and solo simulation should remain paused behind the loading curtain.
 * @param phase - Current startup load phase
 * @returns True while locating or loading
 */
export function isStartupBlockingInput(phase: StartupLoadPhase): boolean {
  return phase === "locating" || phase === "loading";
}

/**
 * Computes the visual progress bar percentage (0–100) for the current startup phase.
 * @param phase - Current startup load phase
 * @returns Progress percentage for the sketchbook loading bar
 */
export function getStartupProgressPercent(phase: StartupLoadPhase): number {
  switch (phase) {
    case "locating":
      return 36;
    case "loading":
      return 84;
    case "revealing":
    case "ready":
      return 100;
  }
}
