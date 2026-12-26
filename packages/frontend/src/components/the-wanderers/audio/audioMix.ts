/** Summary loudness and trim bounds measured across a decoded audio buffer. */
export interface AudioMetrics {
  /** RMS amplitude across samples above the active gate. */
  activeRms: number;
  /** Exclusive sample index of the last audible sample (before trailing tail). */
  endSample: number;
  /** Inclusive sample index of the first audible sample (after leading silence). */
  onsetSample: number;
  /** Maximum absolute sample value across all channels. */
  peak: number;
}

/** Options controlling automatic loudness normalization and silence trimming. */
export interface AudioNormalizationOptions {
  /** Maximum boost allowed in dB so quiet clips don't turn into harsh hiss. */
  maxGainDb: number;
  /** Ignore quiet pre-roll before the first clear attack transient, relative to peak. */
  onsetDb?: number;
  /** Ceiling in dBFS preventing digital clipping on transients. */
  maxPeakDb: number;
  /** Minimum peak in dBFS required for a clip to be considered usable. */
  minUsablePeakDb: number;
  /** Optional relative padding (in ms) preserved before onset / after end. */
  padMs?: number;
  /** Desired active RMS level in dBFS. */
  targetRmsDb: number;
  /** Whether to trim leading and trailing silence relative to the clip peak. */
  trimSilence: boolean;
}

/** Default normalization profile for one-shot gameplay sound effects. */
export const SFX_NORMALIZATION_OPTIONS: AudioNormalizationOptions = {
  maxGainDb: 18,
  maxPeakDb: -2,
  minUsablePeakDb: -35,
  padMs: 12,
  targetRmsDb: -16,
  trimSilence: true,
};

/** Default normalization profile for subtle looping ambience beds. */
export const AMBIENCE_NORMALIZATION_OPTIONS: AudioNormalizationOptions = {
  maxGainDb: 20,
  maxPeakDb: -10,
  minUsablePeakDb: -42,
  targetRmsDb: -24,
  trimSilence: false,
};

/** Default normalization profile for looping instrumental biome music beds. */
export const MUSIC_NORMALIZATION_OPTIONS: AudioNormalizationOptions = {
  maxGainDb: 18,
  maxPeakDb: -6,
  minUsablePeakDb: -42,
  targetRmsDb: -18,
  trimSilence: false,
};

const DB_EPSILON = 1e-8;

/**
 * Converts a decibel value to linear amplitude.
 * @param db - Value in decibels
 * @returns Linear amplitude multiplier
 */
export function dbToLinear(db: number): number {
  return 10 ** (db / 20);
}

/**
 * Converts a linear amplitude to decibels.
 * @param linear - Non-negative linear amplitude
 * @returns Value in dBFS
 */
export function linearToDb(linear: number): number {
  return 20 * Math.log10(Math.max(DB_EPSILON, linear));
}

/**
 * Measures peak amplitude, active RMS, and audible sample bounds across all
 * channels of a decoded sound.
 * @param channels - Raw float sample arrays, one per channel
 * @param trimRelativeDb - Gate relative to the clip's peak for onset/end detection
 * @returns Measured amplitude and sample bounds
 */
export function analyzeAudioSamples(
  channels: readonly Float32Array[],
  trimRelativeDb = -26,
): AudioMetrics {
  const sampleCount = channels[0]?.length ?? 0;
  if (sampleCount === 0) {
    return { activeRms: 0, endSample: 0, onsetSample: 0, peak: 0 };
  }

  let peak = 0;
  for (const channel of channels) {
    for (let i = 0; i < channel.length; i += 1) {
      const magnitude = Math.abs(channel[i] ?? 0);
      if (magnitude > peak) {
        peak = magnitude;
      }
    }
  }

  if (peak <= DB_EPSILON) {
    return { activeRms: 0, endSample: 0, onsetSample: 0, peak: 0 };
  }

  const gate = peak * dbToLinear(trimRelativeDb);
  let onsetSample = -1;
  let endSample = 0;
  let sumSq = 0;
  let activeCount = 0;

  for (let i = 0; i < sampleCount; i += 1) {
    let framePeak = 0;
    for (const channel of channels) {
      const magnitude = Math.abs(channel[i] ?? 0);
      if (magnitude > framePeak) {
        framePeak = magnitude;
      }
    }
    if (framePeak < gate) {
      continue;
    }
    if (onsetSample === -1) {
      onsetSample = i;
    }
    endSample = i + 1;
    sumSq += framePeak * framePeak;
    activeCount += 1;
  }

  if (onsetSample === -1 || activeCount === 0) {
    return { activeRms: 0, endSample: sampleCount, onsetSample: 0, peak };
  }

  return {
    activeRms: Math.sqrt(sumSq / activeCount),
    endSample,
    onsetSample,
    peak,
  };
}

/**
 * Computes a safe linear gain multiplier that balances perceived loudness
 * without clipping or excessively boosting near-silent noise floors.
 * @param metrics - Measured loudness for one decoded clip
 * @param options - Target RMS, peak ceiling, max boost, and minimum usable peak
 * @returns Linear gain multiplier, or `null` when the clip is too quiet to use
 */
export function computeNormalizedGain(
  metrics: AudioMetrics,
  options: AudioNormalizationOptions,
): number | null {
  if (metrics.peak <= DB_EPSILON || metrics.activeRms <= DB_EPSILON) {
    return null;
  }
  if (linearToDb(metrics.peak) < options.minUsablePeakDb) {
    return null;
  }

  const rmsTargetGain = dbToLinear(options.targetRmsDb) / metrics.activeRms;
  const maxPeakGain = dbToLinear(options.maxPeakDb) / metrics.peak;
  const maxAllowedGain = dbToLinear(options.maxGainDb);

  return Math.min(rmsTargetGain, maxPeakGain, maxAllowedGain);
}

/**
 * Returns a trimmed, peak-safe, RMS-normalized copy of a Web Audio
 * `AudioBuffer`, or `null` when the clip is effectively silent.
 * @param ctx - Active Web Audio context used to allocate the normalized buffer
 * @param source - Decoded audio buffer from a Workshop asset
 * @param options - Target RMS, peak ceiling, and silence trimming settings
 * @returns Normalized buffer ready for instant playback, or `null` to trigger fallback
 */
export function normalizeAudioBuffer(
  ctx: AudioContext,
  source: AudioBuffer,
  options: AudioNormalizationOptions,
): AudioBuffer | null {
  const channels: Float32Array[] = [];
  for (let ch = 0; ch < source.numberOfChannels; ch += 1) {
    channels.push(source.getChannelData(ch));
  }

  const metrics = analyzeAudioSamples(channels);
  const gain = computeNormalizedGain(metrics, options);
  if (gain === null) {
    return null;
  }

  const padSamples = options.trimSilence
    ? Math.round(((options.padMs ?? 0) / 1000) * source.sampleRate)
    : 0;
  let onset = metrics.onsetSample;
  if (options.onsetDb !== undefined && options.trimSilence) {
    const threshold = metrics.peak * dbToLinear(options.onsetDb);
    while (
      onset < metrics.endSample - 1 &&
      !channels.some((channel) => Math.abs(channel[onset] ?? 0) >= threshold)
    )
      onset++;
  }
  const start = options.trimSilence ? Math.max(0, onset - padSamples) : 0;
  const end = options.trimSilence
    ? Math.min(source.length, metrics.endSample + padSamples)
    : source.length;
  const outLength = Math.max(1, end - start);

  const normalized = ctx.createBuffer(
    source.numberOfChannels,
    outLength,
    source.sampleRate,
  );
  const fadeSamples = options.trimSilence
    ? Math.min(Math.floor(outLength / 8), Math.round(0.008 * source.sampleRate))
    : 0;

  for (let ch = 0; ch < source.numberOfChannels; ch += 1) {
    const input = channels[ch];
    const output = normalized.getChannelData(ch);
    if (!input) {
      continue;
    }
    for (let i = 0; i < outLength; i += 1) {
      let sample = (input[start + i] ?? 0) * gain;
      if (fadeSamples > 0 && i >= outLength - fadeSamples) {
        sample *= (outLength - i) / fadeSamples;
      }
      output[i] = Math.max(-0.98, Math.min(0.98, sample));
    }
  }

  return normalized;
}
