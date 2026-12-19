"use client";

import { type AudioAsset, isServiceError } from "@resync-game-framework/api";
import { useCallback, useEffect, useRef, useState } from "react";
import { useClientServiceCallers } from "@/services/clientServiceCallers";
import {
  SURFACE_FOOTSTEP_AUDIO_ID,
  THE_WANDERERS_AUDIO_IDS,
  THE_WANDERERS_AUDIO_SPECS,
  type TheWanderersAudioId,
  theWanderersAudioTag,
} from "../data/audio";
import type { GroundSurface } from "../logic/worldMap";
import {
  AMBIENCE_NORMALIZATION_OPTIONS,
  normalizeAudioBuffer,
  SFX_NORMALIZATION_OPTIONS,
} from "./audioMix";

/** Playback options for one triggered non-footstep sound effect. */
interface PlayEffectOptions {
  /** Random pitch jitter range around `1.0` (e.g. `0.06` plays `0.94–1.06`). */
  pitchJitter?: number;
  /** Optional volume multiplier relative to the clip's default volume. */
  volumeScale?: number;
}

/** Locomotion context passed on each footfall contact. */
export interface FootstepContext {
  /** Alternates between left and right foot for subtle natural asymmetry. */
  foot: "left" | "right";
  /** Normalized movement speed in `[0.25, 1.15]` to scale step weight & loudness. */
  speedRatio: number;
  /** Ground material directly beneath the character's feet. */
  surface: GroundSurface;
}

/** Public handle returned by {@link useTheWanderersAudio}. */
export interface TheWanderersAudioHandle {
  /** Number of canonical ElevenLabs clips loaded from the Blueprint Workshop. */
  loadedCount: number;
  /** Whether all The Wanderers audio is muted. */
  muted: boolean;
  /** Plays one non-footstep SFX clip (Workshop clip first, Web Audio fallback). */
  playEffect: (id: TheWanderersAudioId, options?: PlayEffectOptions) => void;
  /** Plays one surface-aware, animation-synced footstep without machine-gunning. */
  playFootstep: (context: FootstepContext) => void;
  /** Toggles global audio mute for this game. */
  toggleMuted: () => void;
}

interface StepVariation {
  decayScale: number;
  filterOffsetHz: number;
  gainScale: number;
  impactPitch: number;
  textureDelayMs: number;
  weightDelayMs: number;
}

/** Six distinct step profiles drawn via shuffle-bag (no back-to-back repeats). */
const STEP_VARIATIONS: readonly StepVariation[] = [
  {
    decayScale: 0.94,
    filterOffsetHz: -70,
    gainScale: 0.92,
    impactPitch: 0.96,
    textureDelayMs: 4,
    weightDelayMs: 38,
  },
  {
    decayScale: 1.05,
    filterOffsetHz: 55,
    gainScale: 0.98,
    impactPitch: 1.03,
    textureDelayMs: 7,
    weightDelayMs: 44,
  },
  {
    decayScale: 0.98,
    filterOffsetHz: -30,
    gainScale: 0.88,
    impactPitch: 0.98,
    textureDelayMs: 5,
    weightDelayMs: 48,
  },
  {
    decayScale: 1.08,
    filterOffsetHz: 85,
    gainScale: 1.0,
    impactPitch: 1.05,
    textureDelayMs: 9,
    weightDelayMs: 41,
  },
  {
    decayScale: 0.91,
    filterOffsetHz: -95,
    gainScale: 0.9,
    impactPitch: 0.94,
    textureDelayMs: 6,
    weightDelayMs: 52,
  },
  {
    decayScale: 1.02,
    filterOffsetHz: 25,
    gainScale: 0.95,
    impactPitch: 1.01,
    textureDelayMs: 8,
    weightDelayMs: 45,
  },
];

interface SurfaceAcoustics {
  impactDecay: number;
  impactFreq: number;
  impactGain: number;
  impactType: OscillatorType;
  textureDecay: number;
  textureFreq: number;
  textureGain: number;
  textureQ: number;
  weightFreq: number;
  weightGain: number;
}

/** Material-specific three-layer acoustic profiles kept evenly balanced in loudness. */
const SURFACE_ACOUSTICS: Record<GroundSurface, SurfaceAcoustics> = {
  dirt: {
    impactDecay: 0.048,
    impactFreq: 175,
    impactGain: 0.065,
    impactType: "triangle",
    textureDecay: 0.075,
    textureFreq: 1550,
    textureGain: 0.075,
    textureQ: 1.35,
    weightFreq: 95,
    weightGain: 0.036,
  },
  grass: {
    impactDecay: 0.058,
    impactFreq: 130,
    impactGain: 0.052,
    impactType: "sine",
    textureDecay: 0.095,
    textureFreq: 2100,
    textureGain: 0.062,
    textureQ: 0.95,
    weightFreq: 82,
    weightGain: 0.032,
  },
  stone: {
    impactDecay: 0.032,
    impactFreq: 340,
    impactGain: 0.072,
    impactType: "triangle",
    textureDecay: 0.04,
    textureFreq: 2700,
    textureGain: 0.068,
    textureQ: 2.4,
    weightFreq: 118,
    weightGain: 0.034,
  },
  wood: {
    impactDecay: 0.055,
    impactFreq: 235,
    impactGain: 0.08,
    impactType: "triangle",
    textureDecay: 0.062,
    textureFreq: 680,
    textureGain: 0.078,
    textureQ: 3.1,
    weightFreq: 108,
    weightGain: 0.044,
  },
};

const VOLUME_BY_ID: Record<TheWanderersAudioId, number> = Object.fromEntries(
  THE_WANDERERS_AUDIO_SPECS.map((spec) => [spec.id, spec.volume]),
) as Record<TheWanderersAudioId, number>;

/** Footsteps stay on the 3-layer Web Audio synth for tight timing and even loudness. */
const SYNTH_ONLY_IDS = new Set<TheWanderersAudioId>(
  Object.values(SURFACE_FOOTSTEP_AUDIO_ID),
);

/** Playback gain for the RMS-normalized looping meadow ambience buffer. */
const NORMALIZED_AMBIENCE_VOLUME = 0.1;

const MIN_STEP_INTERVAL_MS = 120;

/**
 * Creates a reusable filtered-noise buffer so footsteps allocate zero large buffers per step.
 * @param ctx - Active Web Audio context
 * @param durationSeconds - Buffer length in seconds
 * @returns Mono white-noise AudioBuffer
 */
function createNoiseBuffer(
  ctx: AudioContext,
  durationSeconds: number,
): AudioBuffer {
  const frameCount = Math.max(1, Math.floor(ctx.sampleRate * durationSeconds));
  const buffer = ctx.createBuffer(1, frameCount, ctx.sampleRate);
  const channel = buffer.getChannelData(0);
  for (let i = 0; i < frameCount; i += 1) {
    channel[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

/**
 * Draws the next variation index from a shuffle bag without immediate repeats.
 * @param bag - Mutable shuffle bag array
 * @param lastIndex - Most recently played index
 * @returns Next variation index in `[0, STEP_VARIATIONS.length)`
 */
function nextVariationIndex(bag: number[], lastIndex: number): number {
  if (bag.length === 0) {
    for (let i = 0; i < STEP_VARIATIONS.length; i += 1) {
      bag.push(i);
    }
    // Fisher-Yates shuffle
    for (let i = bag.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = bag[i];
      const swap = bag[j];
      if (tmp !== undefined && swap !== undefined) {
        bag[i] = swap;
        bag[j] = tmp;
      }
    }
    // Prevent boundary repeat when refilling the bag
    if (bag[bag.length - 1] === lastIndex && bag.length > 1) {
      const tail = bag[bag.length - 1];
      const head = bag[0];
      if (tail !== undefined && head !== undefined) {
        bag[bag.length - 1] = head;
        bag[0] = tail;
      }
    }
  }
  return bag.pop() ?? 0;
}

/**
 * Synthesizes a grounded, three-layer surface-aware footstep:
 * - Layer A (0ms): Heel impact transient with tight ±5% pitch variation
 * - Layer B (+4–10ms): Neutral-pitch material texture (grass/dirt/stone/wood)
 * - Layer C (+38–52ms): Soft low body-weight settle (-9 dB)
 * @param ctx - Unlocked Web Audio context
 * @param noiseBuffer - Pre-allocated noise buffer
 * @param context - Surface, foot side, and speed ratio
 * @param variation - Selected shuffle-bag variation profile
 */
function playLayeredFootstepSynth(
  ctx: AudioContext,
  noiseBuffer: AudioBuffer,
  context: FootstepContext,
  variation: StepVariation,
): void {
  const now = ctx.currentTime;
  const spec = SURFACE_ACOUSTICS[context.surface];
  const speedScale = Math.min(1.1, Math.max(0.42, context.speedRatio));
  // Subtle natural left/right foot asymmetry (left slightly warmer, right crisper)
  const footPitchBias = context.foot === "left" ? 0.98 : 1.02;
  const footGainBias = context.foot === "left" ? 0.96 : 1.0;
  const level = variation.gainScale * footGainBias * speedScale;

  // Output bus with subtle stereo pan (-0.08 left, +0.08 right)
  const master = ctx.createGain();
  master.gain.setValueAtTime(1, now);
  if (typeof ctx.createStereoPanner === "function") {
    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(context.foot === "left" ? -0.08 : 0.08, now);
    master.connect(panner).connect(ctx.destination);
  } else {
    master.connect(ctx.destination);
  }

  // Layer A — Heel impact (0 ms, tight pitch variation only on impact)
  const impactStart = now;
  const impactPitch = variation.impactPitch * footPitchBias;
  const impactOsc = ctx.createOscillator();
  impactOsc.type = spec.impactType;
  impactOsc.frequency.setValueAtTime(
    spec.impactFreq * impactPitch,
    impactStart,
  );
  impactOsc.frequency.exponentialRampToValueAtTime(
    Math.max(45, spec.impactFreq * 0.46 * impactPitch),
    impactStart + spec.impactDecay * variation.decayScale,
  );
  const impactGain = ctx.createGain();
  impactGain.gain.setValueAtTime(0.0001, impactStart);
  impactGain.gain.exponentialRampToValueAtTime(
    spec.impactGain * level,
    impactStart + 0.005,
  );
  impactGain.gain.exponentialRampToValueAtTime(
    0.0001,
    impactStart + spec.impactDecay * variation.decayScale,
  );
  impactOsc.connect(impactGain).connect(master);
  impactOsc.start(impactStart);
  impactOsc.stop(impactStart + spec.impactDecay * variation.decayScale + 0.01);

  // Layer B — Surface texture (+4–10 ms jitter, neutral material identity)
  const texStart = now + variation.textureDelayMs / 1000;
  const texDecay = spec.textureDecay * variation.decayScale;
  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuffer;
  const maxOffset = Math.max(0, noiseBuffer.duration - texDecay - 0.05);
  const randomOffset = Math.random() * maxOffset;

  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(
    Math.max(220, spec.textureFreq + variation.filterOffsetHz),
    texStart,
  );
  filter.Q.setValueAtTime(spec.textureQ, texStart);

  const texGain = ctx.createGain();
  texGain.gain.setValueAtTime(0.0001, texStart);
  texGain.gain.exponentialRampToValueAtTime(
    spec.textureGain * level,
    texStart + 0.009,
  );
  texGain.gain.exponentialRampToValueAtTime(0.0001, texStart + texDecay);

  noise.connect(filter).connect(texGain).connect(master);
  noise.start(texStart, randomOffset, texDecay + 0.02);

  // Layer C — Subtle body weight / toe settle (+38–52 ms)
  const weightStart = now + variation.weightDelayMs / 1000;
  const weightOsc = ctx.createOscillator();
  weightOsc.type = "sine";
  weightOsc.frequency.setValueAtTime(spec.weightFreq, weightStart);
  weightOsc.frequency.exponentialRampToValueAtTime(
    Math.max(40, spec.weightFreq * 0.6),
    weightStart + 0.045,
  );
  const weightGain = ctx.createGain();
  weightGain.gain.setValueAtTime(0.0001, weightStart);
  weightGain.gain.exponentialRampToValueAtTime(
    spec.weightGain * level,
    weightStart + 0.01,
  );
  weightGain.gain.exponentialRampToValueAtTime(0.0001, weightStart + 0.052);
  weightOsc.connect(weightGain).connect(master);
  weightOsc.start(weightStart);
  weightOsc.stop(weightStart + 0.06);
}

/**
 * Synthesizes non-footstep fallback effects (dodge, ready chime, waypoint tap).
 * @param ctx - Unlocked Web Audio context
 * @param noiseBuffer - Pre-allocated noise buffer
 * @param id - Canonical sound effect id
 * @param pitchMultiplier - Pitch variation multiplier around `1.0`
 * @param volumeScale - Output volume scale
 */
function playEffectSynthFallback(
  ctx: AudioContext,
  noiseBuffer: AudioBuffer,
  id: TheWanderersAudioId,
  pitchMultiplier: number,
  volumeScale: number,
): void {
  const now = ctx.currentTime;
  const gainScale = Math.min(1, Math.max(0.1, volumeScale));

  if (id === THE_WANDERERS_AUDIO_IDS.dodge) {
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(420 * pitchMultiplier, now);
    filter.frequency.exponentialRampToValueAtTime(
      1950 * pitchMultiplier,
      now + 0.11,
    );
    filter.frequency.exponentialRampToValueAtTime(
      620 * pitchMultiplier,
      now + 0.22,
    );
    filter.Q.setValueAtTime(1.8, now);
    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.001, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.2 * gainScale, now + 0.04);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    noise.connect(filter).connect(noiseGain).connect(ctx.destination);
    noise.start(now, 0, 0.24);

    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(210 * pitchMultiplier, now);
    osc.frequency.exponentialRampToValueAtTime(
      420 * pitchMultiplier,
      now + 0.1,
    );
    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(0.001, now);
    oscGain.gain.exponentialRampToValueAtTime(0.075 * gainScale, now + 0.02);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(oscGain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.15);
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.dodgeReady) {
    const notes = [659.25, 880];
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.045;
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq * pitchMultiplier, start);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.06 * gainScale, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.22);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.24);
    });
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.waypoint) {
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(520 * pitchMultiplier, now);
    osc.frequency.exponentialRampToValueAtTime(
      340 * pitchMultiplier,
      now + 0.06,
    );
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.075 * gainScale, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.075);
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.enemyHit) {
    // Crisp percussive slap + snappy noise burst so landed hits read unmistakably
    const osc = ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(340 * pitchMultiplier, now);
    osc.frequency.exponentialRampToValueAtTime(
      115 * pitchMultiplier,
      now + 0.085,
    );
    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(0.001, now);
    oscGain.gain.exponentialRampToValueAtTime(0.22 * gainScale, now + 0.006);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    osc.connect(oscGain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);

    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(1850 * pitchMultiplier, now);
    filter.Q.setValueAtTime(1.4, now);
    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.001, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.16 * gainScale, now + 0.005);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    noise.connect(filter).connect(noiseGain).connect(ctx.destination);
    noise.start(now, 0, 0.075);
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.enemyKilled) {
    // Punchy low impact + crisp pop burst
    const thud = ctx.createOscillator();
    thud.type = "triangle";
    thud.frequency.setValueAtTime(220 * pitchMultiplier, now);
    thud.frequency.exponentialRampToValueAtTime(
      62 * pitchMultiplier,
      now + 0.16,
    );
    const thudGain = ctx.createGain();
    thudGain.gain.setValueAtTime(0.001, now);
    thudGain.gain.exponentialRampToValueAtTime(0.26 * gainScale, now + 0.008);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    thud.connect(thudGain).connect(ctx.destination);
    thud.start(now);
    thud.stop(now + 0.19);

    const pop = ctx.createOscillator();
    pop.type = "sine";
    pop.frequency.setValueAtTime(320 * pitchMultiplier, now + 0.045);
    pop.frequency.exponentialRampToValueAtTime(
      680 * pitchMultiplier,
      now + 0.13,
    );
    const popGain = ctx.createGain();
    popGain.gain.setValueAtTime(0.001, now + 0.045);
    popGain.gain.exponentialRampToValueAtTime(0.15 * gainScale, now + 0.055);
    popGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    pop.connect(popGain).connect(ctx.destination);
    pop.start(now + 0.045);
    pop.stop(now + 0.16);
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.playerHurt) {
    // Heavy low thud + descending sawtooth crunch clearly distinct from outgoing hits
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(165 * pitchMultiplier, now);
    osc.frequency.exponentialRampToValueAtTime(
      52 * pitchMultiplier,
      now + 0.19,
    );
    const lowpass = ctx.createBiquadFilter();
    lowpass.type = "lowpass";
    lowpass.frequency.setValueAtTime(560, now);
    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(0.001, now);
    oscGain.gain.exponentialRampToValueAtTime(0.25 * gainScale, now + 0.008);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.21);
    osc.connect(lowpass).connect(oscGain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.22);

    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(680, now);
    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.001, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.18 * gainScale, now + 0.006);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    noise.connect(filter).connect(noiseGain).connect(ctx.destination);
    noise.start(now, 0, 0.14);
  }
}

/**
 * Plays a pre-decoded Web Audio `AudioBuffer` with zero DOM element allocation.
 */
function playDecodedAudioBuffer(
  ctx: AudioContext,
  buffer: AudioBuffer,
  volume: number,
  playbackRate: number,
): void {
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.playbackRate.setValueAtTime(playbackRate, ctx.currentTime);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(Math.min(1, Math.max(0, volume)), ctx.currentTime);
  source.connect(gain).connect(ctx.destination);
  source.start(ctx.currentTime);
}

/**
 * Loads generated The Wanderers audio clips from the Blueprint Workshop
 * library, manages browser audio unlock, pre-decodes SFX into Web Audio buffers
 * for zero-latency playback, loops meadow ambience softly, and provides
 * surface-aware, animation-synced footsteps with a Web Audio synth fallback.
 * @returns Audio playback and mute controls
 */
export function useTheWanderersAudio(): TheWanderersAudioHandle {
  const { clientServiceCallers } = useClientServiceCallers();
  const clipsRef = useRef<Partial<Record<TheWanderersAudioId, AudioAsset>>>({});
  const decodedBuffersRef = useRef<
    Partial<Record<TheWanderersAudioId, AudioBuffer>>
  >({});
  const ambienceSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const noiseBufferRef = useRef<AudioBuffer | null>(null);
  const stepBagRef = useRef<number[]>([]);
  const lastVariationRef = useRef<number>(-1);
  const lastStepTimeRef = useRef<number>(0);
  const [loadedCount, setLoadedCount] = useState(0);
  const [ambienceReady, setAmbienceReady] = useState(false);
  const [unlocked, setUnlocked] = useState(false);
  const [muted, setMuted] = useState(false);

  // Load generated audio clips matching canonical [the-wanderers:audio:*] tags.
  useEffect(() => {
    let cancelled = false;
    void clientServiceCallers.audio
      .list()
      .then((response) => {
        if (cancelled || isServiceError(response)) return;
        let count = 0;
        for (const id of Object.values(THE_WANDERERS_AUDIO_IDS)) {
          const tag = theWanderersAudioTag(id);
          const clip = response.clips.find((candidate) =>
            candidate.prompt.includes(tag),
          );
          if (clip) {
            clipsRef.current[id] = clip;
            count += 1;
          }
        }
        setLoadedCount(count);
      })
      .catch(() => {
        // Generated media is optional; Web Audio fallback keeps interactions lively.
      });

    return () => {
      cancelled = true;
    };
  }, [clientServiceCallers]);

  // Browser autoplay policies require one user gesture before playing audio.
  useEffect(() => {
    const unlock = () => {
      setUnlocked(true);
      if (typeof window === "undefined") return;
      if (!audioCtxRef.current && typeof window.AudioContext !== "undefined") {
        const ctx = new window.AudioContext();
        audioCtxRef.current = ctx;
        noiseBufferRef.current = createNoiseBuffer(ctx, 1.0);
      }
      if (audioCtxRef.current?.state === "suspended") {
        void audioCtxRef.current.resume().catch(() => undefined);
      }
    };
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  useEffect(() => {
    return () => {
      void audioCtxRef.current?.close().catch(() => undefined);
      audioCtxRef.current = null;
      noiseBufferRef.current = null;
    };
  }, []);

  // Pre-decode, silence-trim, and loudness-normalize Workshop clips when unlocked.
  // Footsteps stay on the synth for tighter timing and balanced surface levels;
  // near-silent duds (like an unusable hit clip) return null and fall back to synth.
  useEffect(() => {
    const ctx = audioCtxRef.current;
    if (!unlocked || !ctx || loadedCount === 0) return;
    let cancelled = false;

    for (const [id, clip] of Object.entries(clipsRef.current) as Array<
      [TheWanderersAudioId, AudioAsset | undefined]
    >) {
      if (!clip || SYNTH_ONLY_IDS.has(id) || decodedBuffersRef.current[id]) {
        continue;
      }
      const options =
        id === THE_WANDERERS_AUDIO_IDS.ambience
          ? AMBIENCE_NORMALIZATION_OPTIONS
          : SFX_NORMALIZATION_OPTIONS;
      void fetch(clip.audioUrl)
        .then((res) => (res.ok ? res.arrayBuffer() : null))
        .then((buf) => (buf && !cancelled ? ctx.decodeAudioData(buf) : null))
        .then((decoded) => {
          if (!decoded || cancelled) return;
          const normalized = normalizeAudioBuffer(ctx, decoded, options);
          if (!normalized) return;
          decodedBuffersRef.current[id] = normalized;
          if (id === THE_WANDERERS_AUDIO_IDS.ambience) {
            setAmbienceReady(true);
          }
        })
        .catch(() => {
          // Fallback to Web Audio synth if decode fails
        });
    }

    return () => {
      cancelled = true;
    };
  }, [loadedCount, unlocked]);

  // Loop the normalized meadow ambience softly through Web Audio once ready.
  useEffect(() => {
    const ctx = audioCtxRef.current;
    const ambienceBuffer =
      decodedBuffersRef.current[THE_WANDERERS_AUDIO_IDS.ambience];
    if (!unlocked || muted || !ctx || !ambienceReady || !ambienceBuffer) {
      if (ambienceSourceRef.current) {
        try {
          ambienceSourceRef.current.stop();
        } catch {
          // Node may already be stopped after context teardown.
        }
        ambienceSourceRef.current = null;
      }
      return;
    }

    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => undefined);
    }

    const source = ctx.createBufferSource();
    source.buffer = ambienceBuffer;
    source.loop = true;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(NORMALIZED_AMBIENCE_VOLUME, ctx.currentTime);
    source.connect(gain).connect(ctx.destination);
    source.start(ctx.currentTime);
    ambienceSourceRef.current = source;

    return () => {
      try {
        source.stop();
      } catch {
        // Node may already be stopped after context teardown.
      }
      if (ambienceSourceRef.current === source) {
        ambienceSourceRef.current = null;
      }
    };
  }, [ambienceReady, muted, unlocked]);

  const playFootstep = useCallback(
    (context: FootstepContext) => {
      if (!unlocked || muted) return;
      const nowMs = performance.now();
      if (nowMs - lastStepTimeRef.current < MIN_STEP_INTERVAL_MS) return;
      lastStepTimeRef.current = nowMs;

      const idx = nextVariationIndex(
        stepBagRef.current,
        lastVariationRef.current,
      );
      lastVariationRef.current = idx;
      const variation = STEP_VARIATIONS[idx] ?? STEP_VARIATIONS[0];
      if (!variation) return;

      const ctx = audioCtxRef.current;
      const noise = noiseBufferRef.current;
      if (!ctx || !noise) return;
      if (ctx.state === "suspended") {
        void ctx.resume().catch(() => undefined);
      }
      playLayeredFootstepSynth(ctx, noise, context, variation);
    },
    [muted, unlocked],
  );

  const playEffect = useCallback(
    (id: TheWanderersAudioId, options?: PlayEffectOptions) => {
      if (!unlocked || muted) return;
      const jitter = options?.pitchJitter ?? 0;
      const pitchMultiplier =
        jitter > 0 ? 1 + (Math.random() * 2 - 1) * jitter : 1;
      const scale = options?.volumeScale ?? 1;

      const ctx = audioCtxRef.current;
      const decoded = decodedBuffersRef.current[id];
      if (ctx && decoded) {
        if (ctx.state === "suspended") {
          void ctx.resume().catch(() => undefined);
        }
        const baseVolume = VOLUME_BY_ID[id] ?? 0.35;
        playDecodedAudioBuffer(
          ctx,
          decoded,
          baseVolume * scale,
          pitchMultiplier,
        );
        return;
      }

      const noise = noiseBufferRef.current;
      if (!ctx || !noise) return;
      if (ctx.state === "suspended") {
        void ctx.resume().catch(() => undefined);
      }
      playEffectSynthFallback(ctx, noise, id, pitchMultiplier, scale);
    },
    [muted, unlocked],
  );

  const toggleMuted = useCallback(() => {
    setMuted((current) => !current);
  }, []);

  return {
    loadedCount,
    muted,
    playEffect,
    playFootstep,
    toggleMuted,
  };
}
