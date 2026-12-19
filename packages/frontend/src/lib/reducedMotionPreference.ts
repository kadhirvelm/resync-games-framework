/** Shared local-storage key where reduced-motion preference is persisted. */
const REDUCED_MOTION_SETTINGS_KEY = "towers-of-coreborn.settings.v1";

/**
 * Reads the OS and saved reduced-motion preference without requiring storage access.
 * @returns True when reduced motion is enabled in the OS or saved settings
 */
export function readReducedMotionPreference(): boolean {
  const systemPreference = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  ).matches;
  try {
    return (
      systemPreference ||
      JSON.parse(localStorage.getItem(REDUCED_MOTION_SETTINGS_KEY) ?? "null")
        ?.reducedMotion === true
    );
  } catch {
    return systemPreference;
  }
}
