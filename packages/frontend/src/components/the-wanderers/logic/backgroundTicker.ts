/** Repeating timer that keeps its pace while the browser tab is hidden. */
export interface BackgroundTicker {
  /** Stops ticking and releases the worker. */
  dispose: () => void;
}

/**
 * Starts a timer that browsers do not throttle in hidden tabs. Animation frames
 * stop entirely when a tab is hidden and page timers slow to 1 Hz or less, but
 * worker timers keep running, which lets a hidden co-op host keep simulating.
 * @param onTick - Called on the main thread at each interval
 * @param intervalMs - Delay between ticks in milliseconds
 * @returns Handle that stops the timer
 */
export function startBackgroundTicker(
  onTick: () => void,
  intervalMs: number,
): BackgroundTicker {
  try {
    const source = `setInterval(() => postMessage(0), ${Math.max(1, Math.round(intervalMs))});`;
    const url = URL.createObjectURL(
      new Blob([source], { type: "text/javascript" }),
    );
    const worker = new Worker(url);
    URL.revokeObjectURL(url);
    worker.onmessage = () => onTick();
    return { dispose: () => worker.terminate() };
  } catch {
    // Worker creation can be blocked; a throttled timer still beats a freeze.
    const timer = setInterval(onTick, intervalMs);
    return { dispose: () => clearInterval(timer) };
  }
}
