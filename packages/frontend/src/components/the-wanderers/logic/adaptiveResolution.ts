/** Device pixel ratio caps from sharpest to cheapest. */
const DPR_STEPS = [2, 1.5, 1] as const;
const SLOW_FRAME_MS = 22;
const WARMUP_FRAMES = 60;
/** How long the average must stay slow before resolution drops one step. */
const SUSTAINED_SLOW_MS = 1_000;
/** Longer gaps are tab switches or loads, not rendering cost. */
const IGNORED_GAP_MS = 250;
const AVERAGE_WEIGHT = 0.08;

/** Tracks frame pacing and lowers canvas resolution on overloaded GPUs. */
export interface AdaptiveResolution {
  /** Current device pixel ratio cap. */
  getDprCap: () => number;
  /**
   * Records one frame.
   * @param frameMs - Time since the previous frame in milliseconds
   * @returns Whether the cap just changed and the canvas must be resized
   */
  recordFrame: (frameMs: number) => boolean;
}

/**
 * Creates a resolution controller. It averages frame times because an
 * overloaded display alternates between fast and slow frames, which would hide
 * a steady 40 fps from a check that looks at frames one by one.
 * @param deviceDpr - The display's own pixel ratio, so steps that would not
 * reduce the canvas are skipped
 * @returns Controller starting at full resolution
 */
export function createAdaptiveResolution(
  deviceDpr: number,
): AdaptiveResolution {
  const steps = DPR_STEPS.filter(
    (step, index) => index === 0 || step < deviceDpr,
  );
  let stepIndex = 0;
  let averageMs = 1_000 / 60;
  let frames = 0;
  let slowMs = 0;
  return {
    getDprCap: () => steps[stepIndex] ?? 1,
    recordFrame: (frameMs) => {
      if (stepIndex >= steps.length - 1 || frameMs >= IGNORED_GAP_MS) {
        return false;
      }
      frames += 1;
      averageMs += (frameMs - averageMs) * AVERAGE_WEIGHT;
      if (frames <= WARMUP_FRAMES) return false;
      slowMs = averageMs > SLOW_FRAME_MS ? slowMs + frameMs : 0;
      if (slowMs < SUSTAINED_SLOW_MS) return false;
      stepIndex += 1;
      averageMs = 1_000 / 60;
      frames = 0;
      slowMs = 0;
      return true;
    },
  };
}
