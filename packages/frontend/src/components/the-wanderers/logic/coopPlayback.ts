import type { GridPoint } from "./wandererSimulation";

/** Covers the gap between two ~18 Hz world updates plus one frame of slack. */
const MIN_PLAYBACK_DELAY_MS = 75;
const MAX_PLAYBACK_DELAY_MS = 300;
/** Per-packet decay of the remembered worst lateness (half-life of ~10 s). */
const JITTER_DECAY = 0.995;
/** Lets the transit baseline follow clock drift and slower routes. */
const BASELINE_RISE_MS = 0.5;
/** Larger transit changes mean the sender reloaded or a machine slept. */
const CLOCK_RESET_MS = 2_000;
/** Playback jumps instead of catching up once it is this far off. */
const PLAYBACK_SNAP_MS = 500;
/** Largest playback speed change while correcting, small enough to be unseen. */
const MAX_PLAYBACK_SLEW = 0.12;
const MAX_EXTRAPOLATION_MS = 100;
const CORRECTION_DECAY_RATE = 10;
const MAX_SAMPLES = 64;

/** Maps one sender's clock onto a smooth local playback position. */
export interface PlaybackClock {
  /** Fastest recent `arrival - sent`; includes the unknown clock offset. */
  baselineMs: number;
  jitterMs: number;
  lastAdvanceMs: number | null;
  /** Current playback position on the sender's clock, `null` before starting. */
  playbackMs: number | null;
}

interface MotionSample {
  position: GridPoint;
  sentAtMs: number;
  velocity: GridPoint;
}

/** Buffered motion of one remote entity. */
export interface MotionTrack {
  /** Visual error that fades out, so corrections never pop. */
  correction: GridPoint;
  /** Position drawn last frame, used to detect local pushes. */
  rendered: GridPoint | null;
  samples: MotionSample[];
  /** Movement beyond this between samples is a teleport, not a glide. */
  snapDistance: number;
}

/**
 * Creates a clock from the first packet of a sender.
 * @param sentAtMs - Sender timestamp
 * @param arrivedAtMs - Local arrival time
 * @returns Clock ready to advance
 */
export function createPlaybackClock(
  sentAtMs: number,
  arrivedAtMs: number,
): PlaybackClock {
  return {
    baselineMs: arrivedAtMs - sentAtMs,
    jitterMs: 0,
    lastAdvanceMs: null,
    playbackMs: null,
  };
}

/**
 * Records a packet's timing and adapts to how uneven the link is.
 * @param clock - Sender clock, mutated in place
 * @param sentAtMs - Sender timestamp
 * @param arrivedAtMs - Local arrival time
 * @returns How late the packet was, or `null` when the sender's clock restarted
 * and its buffered motion must be discarded
 */
export function recordPacketTiming(
  clock: PlaybackClock,
  sentAtMs: number,
  arrivedAtMs: number,
): number | null {
  const transitMs = arrivedAtMs - sentAtMs;
  if (Math.abs(transitMs - clock.baselineMs) > CLOCK_RESET_MS) {
    Object.assign(clock, createPlaybackClock(sentAtMs, arrivedAtMs));
    return null;
  }
  clock.baselineMs = Math.min(transitMs, clock.baselineMs + BASELINE_RISE_MS);
  const latenessMs = transitMs - clock.baselineMs;
  clock.jitterMs = Math.max(latenessMs, clock.jitterMs * JITTER_DECAY);
  return latenessMs;
}

/**
 * Advances playback continuously; it never runs backward except on a reset.
 * @param clock - Sender clock, mutated in place
 * @param nowMs - Current local time
 * @returns Playback position on the sender's clock
 */
export function advancePlayback(clock: PlaybackClock, nowMs: number): number {
  const delayMs = Math.min(
    MAX_PLAYBACK_DELAY_MS,
    MIN_PLAYBACK_DELAY_MS + clock.jitterMs,
  );
  const desiredMs = nowMs - clock.baselineMs - delayMs;
  const elapsedMs = Math.max(0, nowMs - (clock.lastAdvanceMs ?? nowMs));
  clock.lastAdvanceMs = nowMs;
  const uncorrectedMs = (clock.playbackMs ?? desiredMs) + elapsedMs;
  const errorMs = desiredMs - uncorrectedMs;
  if (Math.abs(errorMs) > PLAYBACK_SNAP_MS) {
    clock.playbackMs = desiredMs;
    return desiredMs;
  }
  const maxSlewMs = elapsedMs * MAX_PLAYBACK_SLEW;
  clock.playbackMs =
    uncorrectedMs + Math.max(-maxSlewMs, Math.min(maxSlewMs, errorMs));
  return clock.playbackMs;
}

/**
 * Creates an empty motion buffer.
 * @param snapDistance - Distance treated as a teleport
 * @returns Empty track
 */
export function createMotionTrack(snapDistance: number): MotionTrack {
  return {
    correction: { x: 0, y: 0 },
    rendered: null,
    samples: [],
    snapDistance,
  };
}

/**
 * Buffers a received position. Late samples that change what is already on
 * screen are blended in rather than shown as a jump.
 * @param track - Entity track, mutated in place
 * @param sample - Position and velocity stamped with the sender's clock
 * @param playbackMs - Current playback position, `null` before starting
 */
export function pushMotionSample(
  track: MotionTrack,
  sample: MotionSample,
  playbackMs: number | null,
): void {
  const last = track.samples.at(-1);
  if (last && sample.sentAtMs <= last.sentAtMs) return;
  const before = playbackMs === null ? null : sampleMotion(track, playbackMs);
  track.samples.push(sample);
  if (track.samples.length > MAX_SAMPLES) track.samples.shift();
  if (playbackMs === null || !before) return;
  const after = sampleMotion(track, playbackMs);
  if (after) addCorrection(track, before, after);
}

/**
 * Marks an entity as standing still when an update reports no change for it.
 * Without this, its next move would stretch over the whole idle period.
 * @param track - Entity track, mutated in place
 * @param sentAtMs - Sender timestamp of the update
 * @param playbackMs - Current playback position, `null` before starting
 */
export function holdMotion(
  track: MotionTrack,
  sentAtMs: number,
  playbackMs: number | null,
): void {
  const last = track.samples.at(-1);
  if (!last) return;
  pushMotionSample(
    track,
    { position: last.position, sentAtMs, velocity: { x: 0, y: 0 } },
    playbackMs,
  );
}

/**
 * Computes where to draw an entity this frame. A local push since the last
 * frame (such as knockback) shows at once, then fades as the sender confirms it.
 * @param track - Entity track, mutated in place
 * @param current - Entity's current local position
 * @param playbackMs - Current playback position
 * @param dtSeconds - Frame time in seconds
 * @returns Position to draw
 */
export function stepMotionTrack(
  track: MotionTrack,
  current: GridPoint,
  playbackMs: number,
  dtSeconds: number,
): GridPoint {
  const target = sampleMotion(track, playbackMs);
  if (!target) return current;
  addCorrection(track, current, track.rendered ?? target);
  const safeDt = Number.isFinite(dtSeconds) ? Math.max(0, dtSeconds) : 0;
  const keep = Math.exp(-CORRECTION_DECAY_RATE * safeDt);
  const cx = track.correction.x * keep;
  const cy = track.correction.y * keep;
  track.correction =
    Math.abs(cx) < 1e-4 && Math.abs(cy) < 1e-4
      ? { x: 0, y: 0 }
      : { x: cx, y: cy };
  track.rendered = {
    x: target.x + track.correction.x,
    y: target.y + track.correction.y,
  };
  while ((track.samples[1]?.sentAtMs ?? Infinity) <= playbackMs) {
    track.samples.shift();
  }
  return track.rendered;
}

/** Adds `from - to` to the fading correction, dropping it for teleports. */
function addCorrection(
  track: MotionTrack,
  from: GridPoint,
  to: GridPoint,
): void {
  const x = track.correction.x + from.x - to.x;
  const y = track.correction.y + from.y - to.y;
  track.correction =
    Math.hypot(x, y) > track.snapDistance ? { x: 0, y: 0 } : { x, y };
}

/**
 * Reads the buffered position at a time, briefly projecting past the newest.
 * @param track - Entity track
 * @param timeMs - Time on the sender's clock
 * @returns Position, or `null` when nothing is buffered
 */
function sampleMotion(track: MotionTrack, timeMs: number): GridPoint | null {
  const { samples } = track;
  const nextIndex = samples.findIndex((sample) => sample.sentAtMs > timeMs);
  if (nextIndex === 0) return samples[0]?.position ?? null;
  const previous = samples.at(nextIndex === -1 ? -1 : nextIndex - 1);
  if (!previous) return null;
  const next = nextIndex === -1 ? undefined : samples[nextIndex];
  if (!next) {
    const seconds =
      Math.min(MAX_EXTRAPOLATION_MS, timeMs - previous.sentAtMs) / 1000;
    return {
      x: previous.position.x + previous.velocity.x * seconds,
      y: previous.position.y + previous.velocity.y * seconds,
    };
  }
  const dx = next.position.x - previous.position.x;
  const dy = next.position.y - previous.position.y;
  if (Math.hypot(dx, dy) > track.snapDistance) return previous.position;
  const ratio =
    (timeMs - previous.sentAtMs) / (next.sentAtMs - previous.sentAtMs);
  return {
    x: previous.position.x + dx * ratio,
    y: previous.position.y + dy * ratio,
  };
}
