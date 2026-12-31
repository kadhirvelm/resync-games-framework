"use client";

import { type AudioAsset, isServiceError } from "@resync-game-framework/api";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useClientServiceCallers } from "@/services/clientServiceCallers";
import {
  getMusicAudioIdForRegion,
  SURFACE_FOOTSTEP_AUDIO_ID,
  shouldPlayMeadowAmbienceInRegion,
  THE_WANDERERS_AUDIO_IDS,
  THE_WANDERERS_AUDIO_SPECS,
  THE_WANDERERS_MUSIC_IDS,
  type TheWanderersAudioId,
  type TheWanderersMusicId,
  theWanderersAudioTag,
  WEAPON_SOUNDS,
} from "../data/audio";
import type { GroundSurface } from "../logic/worldMap";
import {
  AMBIENCE_NORMALIZATION_OPTIONS,
  MUSIC_NORMALIZATION_OPTIONS,
  normalizeAudioBuffer,
  SFX_NORMALIZATION_OPTIONS,
} from "./audioMix";

/** Playback options for one triggered non-footstep sound effect. */
interface PlayEffectOptions {
  /** Random pitch jitter range around `1.0` (e.g. `0.06` plays `0.94–1.06`). */
  pitchJitter?: number;
  /** Optional volume multiplier relative to the clip's default volume. */
  volumeScale?: number;
  /** Ally shots must never suppress the player’s own attack. */
  remote?: boolean;
}

/** Locomotion context passed on each footfall contact. */
export interface FootstepContext {
  /** Alternates between left and right foot for subtle natural asymmetry. */
  foot: "left" | "right";
  /** Remote teammate footsteps use their own throttle so they never suppress local steps. */
  remote?: boolean;
  /** Normalized movement speed in `[0.25, 1.15]` to scale step weight & loudness. */
  speedRatio: number;
  /** Ground material directly beneath the character's feet. */
  surface: GroundSurface;
  /** Optional distance-attenuated volume scale in `[0, 1]` (defaults to `1`). */
  volumeScale?: number;
}

/** localStorage key persisting the player's mute toggle across refreshes. */
export const WANDERERS_MUTED_STORAGE_KEY = "the-wanderers:audio-muted";

/** localStorage key persisting the player's background music volume (`0..1`). */
export const WANDERERS_MUSIC_VOLUME_STORAGE_KEY = "the-wanderers:music-volume";

/** localStorage key persisting the player's sound effects volume (`0..1`). */
export const WANDERERS_SFX_VOLUME_STORAGE_KEY = "the-wanderers:sfx-volume";

/**
 * Clamps a numeric volume ratio into `[0, 1]`.
 * @param value - Raw volume value
 * @returns Finite value clamped to `[0, 1]`
 */
export function clampWanderersVolume(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(1, Math.max(0, value));
}

/**
 * Reads a persisted volume slider value (`0..1`) from `storage`.
 * @param key - Storage key to read
 * @param storage - Optional storage implementation (defaults to `window.localStorage`)
 * @returns Saved volume in `[0, 1]`, or `1` when missing/invalid
 */
export function readSavedWanderersVolume(
  key: string,
  storage: Pick<Storage, "getItem"> | null | undefined = typeof window !==
  "undefined"
    ? window.localStorage
    : undefined,
): number {
  if (!storage) return 1;
  try {
    const raw = storage.getItem(key);
    if (raw === null) return 1;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? clampWanderersVolume(parsed) : 1;
  } catch {
    return 1;
  }
}

/**
 * Persists a volume slider value (`0..1`) to `storage`.
 * @param key - Storage key to write
 * @param volume - Volume ratio in `[0, 1]`
 * @param storage - Optional storage implementation (defaults to `window.localStorage`)
 */
export function writeSavedWanderersVolume(
  key: string,
  volume: number,
  storage: Pick<Storage, "setItem"> | null | undefined = typeof window !==
  "undefined"
    ? window.localStorage
    : undefined,
): void {
  if (!storage) return;
  try {
    storage.setItem(key, String(clampWanderersVolume(volume)));
  } catch {
    // Ignore storage errors (private browsing / quota limits).
  }
}

/**
 * Reads the persisted mute preference from `storage` (defaults to `false` when unavailable).
 * @param storage - Optional storage implementation (defaults to `window.localStorage`)
 * @returns Saved muted boolean
 */
export function readSavedWanderersMuted(
  storage: Pick<Storage, "getItem"> | null | undefined = typeof window !==
  "undefined"
    ? window.localStorage
    : undefined,
): boolean {
  if (!storage) return false;
  try {
    return storage.getItem(WANDERERS_MUTED_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

/**
 * Persists the mute preference to `storage`, ignoring quota or privacy-mode errors.
 * @param muted - Whether audio should stay muted on future visits
 * @param storage - Optional storage implementation (defaults to `window.localStorage`)
 */
export function writeSavedWanderersMuted(
  muted: boolean,
  storage: Pick<Storage, "setItem"> | null | undefined = typeof window !==
  "undefined"
    ? window.localStorage
    : undefined,
): void {
  if (!storage) return;
  try {
    storage.setItem(WANDERERS_MUTED_STORAGE_KEY, muted ? "true" : "false");
  } catch {
    // Ignore storage errors (private browsing / quota limits).
  }
}

/** Public handle returned by {@link useTheWanderersAudio}. */
export interface TheWanderersAudioHandle {
  /** Number of canonical ElevenLabs clips loaded from the Blueprint Workshop. */
  loadedCount: number;
  /** Background music & ambience volume multiplier in `[0, 1]`. */
  musicVolume: number;
  /** Whether all The Wanderers audio is muted. */
  muted: boolean;
  /** Plays one non-footstep SFX clip (Workshop clip first, Web Audio fallback). */
  playEffect: (id: TheWanderersAudioId, options?: PlayEffectOptions) => void;
  /** Plays one surface-aware, animation-synced footstep without machine-gunning. */
  playFootstep: (context: FootstepContext) => void;
  /** Smoothly crossfades biome background music & ambience for the active region. */
  setMusicRegion: (regionName: string) => void;
  /** Updates background music & ambience volume (`0..1`). */
  setMusicVolume: (volume: number) => void;
  /** Updates sound effects & footstep volume (`0..1`). */
  setSfxVolume: (volume: number) => void;
  /** Sound effects & footstep volume multiplier in `[0, 1]`. */
  sfxVolume: number;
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

/** Evolution cues with dedicated Web Audio synth voices in `playEffectSynthFallback`. */
const BESPOKE_SYNTH_AUDIO_IDS: ReadonlySet<TheWanderersAudioId> = new Set([
  THE_WANDERERS_AUDIO_IDS.evoArchmageDrift,
  THE_WANDERERS_AUDIO_IDS.evoArchmageImpact,
  THE_WANDERERS_AUDIO_IDS.evoArchmageStorm,
  THE_WANDERERS_AUDIO_IDS.evoBasaltCrownRise,
  THE_WANDERERS_AUDIO_IDS.evoBasaltFireball,
  THE_WANDERERS_AUDIO_IDS.evoBoulderClack,
  THE_WANDERERS_AUDIO_IDS.evoBoulderCrumble,
  THE_WANDERERS_AUDIO_IDS.evoCataclysmBurst,
  THE_WANDERERS_AUDIO_IDS.evoCataclysmInhale,
  THE_WANDERERS_AUDIO_IDS.evoCragCharge,
  THE_WANDERERS_AUDIO_IDS.evoCragDetonate,
  THE_WANDERERS_AUDIO_IDS.evoCragStomp,
  THE_WANDERERS_AUDIO_IDS.evoMonolithCharge,
  THE_WANDERERS_AUDIO_IDS.evoMonolithCrash,
  THE_WANDERERS_AUDIO_IDS.evoMonolithLaunch,
  THE_WANDERERS_AUDIO_IDS.evoPhoenixLand,
  THE_WANDERERS_AUDIO_IDS.evoPhoenixLaunch,
  THE_WANDERERS_AUDIO_IDS.evoSolarSun,
  THE_WANDERERS_AUDIO_IDS.evoStarfallHop,
  THE_WANDERERS_AUDIO_IDS.evoStarfallImpact,
  THE_WANDERERS_AUDIO_IDS.evoTectonicBurst,
  THE_WANDERERS_AUDIO_IDS.evoTectonicTear,
  THE_WANDERERS_AUDIO_IDS.evoWarlordBlast,
  THE_WANDERERS_AUDIO_IDS.evoWarlordStampede,
  THE_WANDERERS_AUDIO_IDS.evoWildfireBurst,
  THE_WANDERERS_AUDIO_IDS.evoWildfireFlash,
  THE_WANDERERS_AUDIO_IDS.evoWildfirePhantomHit,
]);

/** Provide a matching existing synth voice while Workshop assets are loading or offline. */
function combatFallback(id: TheWanderersAudioId): TheWanderersAudioId {
  if (BESPOKE_SYNTH_AUDIO_IDS.has(id)) {
    return id;
  }
  if (id.startsWith("impact-")) return THE_WANDERERS_AUDIO_IDS.enemyHit;
  if (id.startsWith("evo-move-")) return THE_WANDERERS_AUDIO_IDS.dodge;
  if (id.endsWith("-plant")) return THE_WANDERERS_AUDIO_IDS.weaponRangedThrow;
  if (id.startsWith("evo-")) return THE_WANDERERS_AUDIO_IDS.nova;
  if (!id.startsWith("combat-")) return id;
  const a = THE_WANDERERS_AUDIO_IDS;
  switch (id) {
    case a.claws:
    case a.punch:
    case a.whip:
    case a.chain:
    case a.lunge:
      return a.weaponMeleeLight;
    case a.anchor:
    case a.greatsword:
    case a.finisher:
    case a.shield:
    case a.burrow:
    case a.mimic:
      return a.weaponMeleeHeavy;
    case a.collapse:
      return a.golemSlam;
    case a.repeater:
    case a.crossbow:
    case a.thorn:
    case a.briar:
      return a.weaponRangedBow;
    case a.automatic:
    case a.grenade:
    case a.cannon:
    case a.sniper:
    case a.scatter:
      return a.weaponRangedFirearm;
    case a.frostRay:
    case a.solar:
    case a.arc:
    case a.void:
      return a.weaponBeamCast;
    case a.crit:
    case a.slime:
      return a.enemyHit;
    case a.cards:
    case a.torch:
      return a.weaponRangedThrow;
    case a.spear:
    case a.scythe:
    case a.polearm:
    case a.parry:
      return a.weaponMeleeBlade;
    default:
      return a.weaponRangedArcane;
  }
}

const alternateHits: Partial<Record<TheWanderersAudioId, TheWanderersAudioId>> =
  {
    "impact-gel": THE_WANDERERS_AUDIO_IDS.gelAlt,
    "impact-stone": THE_WANDERERS_AUDIO_IDS.stoneAlt,
    "impact-wood": THE_WANDERERS_AUDIO_IDS.woodAlt,
  };

const weaponVoices = new Set<TheWanderersAudioId>([
  ...Object.values(WEAPON_SOUNDS),
  THE_WANDERERS_AUDIO_IDS.finisher,
]);

const VOLUME_BY_ID: Record<TheWanderersAudioId, number> = Object.fromEntries(
  THE_WANDERERS_AUDIO_SPECS.map((spec) => [spec.id, spec.volume]),
) as Record<TheWanderersAudioId, number>;

/** Footsteps stay on the 3-layer Web Audio synth for tight timing and even loudness. */
const SYNTH_ONLY_IDS = new Set<TheWanderersAudioId>(
  Object.values(SURFACE_FOOTSTEP_AUDIO_ID),
);

/** UI, inventory, pickup, and progression cues routed through a warmth EQ bus to prevent harshness. */
const UI_WARMTH_BUS_IDS = new Set<TheWanderersAudioId>([
  THE_WANDERERS_AUDIO_IDS.dodgeReady,
  THE_WANDERERS_AUDIO_IDS.gemSocket,
  THE_WANDERERS_AUDIO_IDS.gemUnsocket,
  THE_WANDERERS_AUDIO_IDS.itemPickup,
  THE_WANDERERS_AUDIO_IDS.levelUp,
  THE_WANDERERS_AUDIO_IDS.statAllocate,
  THE_WANDERERS_AUDIO_IDS.waypoint,
  THE_WANDERERS_AUDIO_IDS.weaponEquip,
  THE_WANDERERS_AUDIO_IDS.weaponPickup,
  THE_WANDERERS_AUDIO_IDS.weaponUnequip,
]);

/** Playback gain for the RMS-normalized looping meadow ambience buffer. */
const NORMALIZED_AMBIENCE_VOLUME = 0.085;

/** Playback gain for the RMS-normalized looping biome music beds. */
const NORMALIZED_MUSIC_VOLUME = 0.11;

/** Crossfade time constant (seconds) when walking between radial biome sections. */
const MUSIC_CROSSFADE_TIME_CONSTANT = 0.55;

/** Snappy ramp time constant (seconds) for volume slider and mute/unmute changes. */
const MUSIC_VOLUME_TIME_CONSTANT = 0.04;

/**
 * Resumes a suspended or interrupted Web Audio context without throwing.
 * @param ctx - Active audio context, if created
 */
function resumeAudioContextIfNeeded(
  ctx: Pick<AudioContext, "resume" | "state"> | null,
): void {
  if (!ctx || ctx.state === "running" || ctx.state === "closed") return;
  void ctx.resume().catch(() => undefined);
}

/**
 * Cancels future scheduled automation and smoothly approaches `target`.
 * @param param - AudioParam to automate
 * @param target - Desired target value
 * @param now - Current AudioContext time in seconds
 * @param timeConstant - Exponential approach time constant in seconds
 */
function scheduleGainTarget(
  param: AudioParam,
  target: number,
  now: number,
  timeConstant: number,
): void {
  param.cancelScheduledValues(now);
  param.setTargetAtTime(target, now, timeConstant);
}

/** Fast lookup set for looping biome/hub music tracks. */
const MUSIC_TRACK_IDS = new Set<TheWanderersAudioId>(THE_WANDERERS_MUSIC_IDS);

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
  volumeScale = 1,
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
  master.gain.setValueAtTime(Math.min(1, Math.max(0, volumeScale)), now);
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
  const gainScale = Math.max(0, Math.min(2.5, volumeScale));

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
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.levelUp) {
    // Warm ascending storybook major-9th arpeggio + sunlit chord finish
    const arpNotes = [392.0, 493.88, 587.33, 783.99, 987.77]; // G4 B4 D5 G5 B5
    arpNotes.forEach((freq, idx) => {
      const t = now + idx * 0.068;
      const isFinal = idx === arpNotes.length - 1;
      playWarmHarmonicNote(
        ctx,
        freq * pitchMultiplier,
        t,
        isFinal ? 0.62 : 0.26,
        (isFinal ? 0.16 : 0.12) * gainScale,
        isFinal ? 4200 : 3000,
      );
    });
    // Warm fifth support under the peak chord
    playWarmHarmonicNote(
      ctx,
      587.33 * pitchMultiplier,
      now + 0.272,
      0.56,
      0.11 * gainScale,
      2600,
    );
    playFoleyNoiseBurst(
      ctx,
      noiseBuffer,
      now + 0.25,
      0.34,
      2800 * pitchMultiplier,
      5200 * pitchMultiplier,
      1.6,
      0.045 * gainScale,
    );
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.weaponPickup) {
    // Tactile leather/wood grip heft + subtle bright steel ring
    playFoleyNoiseBurst(
      ctx,
      noiseBuffer,
      now,
      0.075,
      780 * pitchMultiplier,
      360 * pitchMultiplier,
      1.2,
      0.18 * gainScale,
    );
    playWarmHarmonicNote(
      ctx,
      293.66 * pitchMultiplier,
      now + 0.015,
      0.16,
      0.11 * gainScale,
      1800,
    );
    playWarmHarmonicNote(
      ctx,
      880 * pitchMultiplier,
      now + 0.045,
      0.24,
      0.08 * gainScale,
      4200,
    );
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.weaponEquip) {
    // Metallic draw slide + decisive lock-in click
    playFoleyNoiseBurst(
      ctx,
      noiseBuffer,
      now,
      0.14,
      1400 * pitchMultiplier,
      3900 * pitchMultiplier,
      2.6,
      0.15 * gainScale,
    );
    playFoleyNoiseBurst(
      ctx,
      noiseBuffer,
      now + 0.11,
      0.055,
      950 * pitchMultiplier,
      420 * pitchMultiplier,
      1.5,
      0.2 * gainScale,
    );
    playWarmHarmonicNote(
      ctx,
      587.33 * pitchMultiplier,
      now + 0.11,
      0.2,
      0.1 * gainScale,
      3600,
    );
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.weaponUnequip) {
    // Softer downward stow latch + brief leather brush
    playFoleyNoiseBurst(
      ctx,
      noiseBuffer,
      now,
      0.09,
      1600 * pitchMultiplier,
      620 * pitchMultiplier,
      1.8,
      0.12 * gainScale,
    );
    playWarmHarmonicNote(
      ctx,
      329.63 * pitchMultiplier,
      now + 0.01,
      0.11,
      0.08 * gainScale,
      1600,
    );
    playWarmHarmonicNote(
      ctx,
      246.94 * pitchMultiplier,
      now + 0.065,
      0.13,
      0.07 * gainScale,
      1300,
    );
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.weaponMeleeLight) {
    // Subtle quick airy flick for daggers, claws, nunchucks, whip, punch
    playFoleyNoiseBurst(
      ctx,
      noiseBuffer,
      now,
      0.095,
      1150 * pitchMultiplier,
      1950 * pitchMultiplier,
      1.7,
      0.062 * gainScale,
    );
    const osc = ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(195 * pitchMultiplier, now);
    osc.frequency.exponentialRampToValueAtTime(
      95 * pitchMultiplier,
      now + 0.055,
    );
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0008, now);
    g.gain.exponentialRampToValueAtTime(0.038 * gainScale, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.06);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.07);
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.weaponMeleeBlade) {
    // Subtle sleek steel slice whisper for katana, spear, polearm, scythe
    playFoleyNoiseBurst(
      ctx,
      noiseBuffer,
      now,
      0.125,
      1900 * pitchMultiplier,
      3100 * pitchMultiplier,
      2.3,
      0.055 * gainScale,
    );
    playWarmHarmonicNote(
      ctx,
      740 * pitchMultiplier,
      now + 0.006,
      0.085,
      0.024 * gainScale,
      2400,
    );
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.weaponMeleeHeavy) {
    // Subtle warm low swing whoosh + muted weight impulse for greatsword, warhammer, anchor, shield
    playFoleyNoiseBurst(
      ctx,
      noiseBuffer,
      now,
      0.18,
      360 * pitchMultiplier,
      780 * pitchMultiplier,
      1.4,
      0.072 * gainScale,
    );
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(140 * pitchMultiplier, now + 0.015);
    osc.frequency.exponentialRampToValueAtTime(
      58 * pitchMultiplier,
      now + 0.13,
    );
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0008, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.055 * gainScale, now + 0.032);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.145);
    osc.connect(g).connect(ctx.destination);
    osc.start(now + 0.015);
    osc.stop(now + 0.16);
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.weaponRangedBow) {
    // Subtle wooden bowstring pluck + light feather air zip
    const str = ctx.createOscillator();
    str.type = "triangle";
    str.frequency.setValueAtTime(285 * pitchMultiplier, now);
    str.frequency.exponentialRampToValueAtTime(
      165 * pitchMultiplier,
      now + 0.1,
    );
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0008, now);
    g.gain.exponentialRampToValueAtTime(0.05 * gainScale, now + 0.007);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.11);
    str.connect(g).connect(ctx.destination);
    str.start(now);
    str.stop(now + 0.12);
    playFoleyNoiseBurst(
      ctx,
      noiseBuffer,
      now + 0.012,
      0.07,
      2300 * pitchMultiplier,
      1500 * pitchMultiplier,
      2.1,
      0.038 * gainScale,
    );
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.weaponRangedThrow) {
    // Subtle crisp spinning air-flick for chakram, throwing cards, torches
    playFoleyNoiseBurst(
      ctx,
      noiseBuffer,
      now,
      0.085,
      1600 * pitchMultiplier,
      2550 * pitchMultiplier,
      2.2,
      0.052 * gainScale,
    );
    playWarmHarmonicNote(
      ctx,
      480 * pitchMultiplier,
      now + 0.005,
      0.055,
      0.026 * gainScale,
      1800,
    );
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.weaponRangedArcane) {
    // Subtle hollow magical pop + delicate shimmer for wand / fire skull / spell bolts
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(410 * pitchMultiplier, now);
    osc.frequency.exponentialRampToValueAtTime(
      660 * pitchMultiplier,
      now + 0.055,
    );
    osc.frequency.exponentialRampToValueAtTime(
      490 * pitchMultiplier,
      now + 0.12,
    );
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0008, now);
    g.gain.exponentialRampToValueAtTime(0.048 * gainScale, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.13);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.14);
    playWarmHarmonicNote(
      ctx,
      860 * pitchMultiplier,
      now + 0.015,
      0.095,
      0.022 * gainScale,
      2800,
    );
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.weaponRangedFirearm) {
    // Subtle dampened storybook cork/brass pop-snap (soft & non-harsh)
    const body = ctx.createOscillator();
    body.type = "triangle";
    body.frequency.setValueAtTime(215 * pitchMultiplier, now);
    body.frequency.exponentialRampToValueAtTime(
      76 * pitchMultiplier,
      now + 0.068,
    );
    const bg = ctx.createGain();
    bg.gain.setValueAtTime(0.0008, now);
    bg.gain.exponentialRampToValueAtTime(0.062 * gainScale, now + 0.004);
    bg.gain.exponentialRampToValueAtTime(0.0008, now + 0.075);
    body.connect(bg).connect(ctx.destination);
    body.start(now);
    body.stop(now + 0.085);
    playFoleyNoiseBurst(
      ctx,
      noiseBuffer,
      now,
      0.058,
      1450 * pitchMultiplier,
      680 * pitchMultiplier,
      1.8,
      0.052 * gainScale,
    );
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.weaponBeamCast) {
    // Subtle soft crystalline hum-pulse for prism staff, frost ray, arc conduit, solar lance, void siphon
    playWarmHarmonicNote(
      ctx,
      440 * pitchMultiplier,
      now,
      0.19,
      0.042 * gainScale,
      2200,
    );
    playWarmHarmonicNote(
      ctx,
      659.25 * pitchMultiplier,
      now + 0.012,
      0.17,
      0.024 * gainScale,
      2800,
    );
    playFoleyNoiseBurst(
      ctx,
      noiseBuffer,
      now,
      0.15,
      2100 * pitchMultiplier,
      1600 * pitchMultiplier,
      2.6,
      0.025 * gainScale,
    );
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.gemSocket) {
    // 3-stage crafting cue: stone-in-metal click -> crystalline resonance -> sparkle finish
    playFoleyNoiseBurst(
      ctx,
      noiseBuffer,
      now,
      0.04,
      2400 * pitchMultiplier,
      1100 * pitchMultiplier,
      2.4,
      0.16 * gainScale,
    );
    playWarmHarmonicNote(
      ctx,
      659.25 * pitchMultiplier,
      now + 0.03,
      0.26,
      0.11 * gainScale,
      4200,
    );
    playWarmHarmonicNote(
      ctx,
      987.77 * pitchMultiplier,
      now + 0.095,
      0.32,
      0.12 * gainScale,
      4800,
    );
    playWarmHarmonicNote(
      ctx,
      1318.5 * pitchMultiplier,
      now + 0.16,
      0.28,
      0.08 * gainScale,
      5400,
    );
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.gemUnsocket) {
    // Clean downward crystal pop
    playFoleyNoiseBurst(
      ctx,
      noiseBuffer,
      now,
      0.04,
      2100 * pitchMultiplier,
      950 * pitchMultiplier,
      2.0,
      0.11 * gainScale,
    );
    playWarmHarmonicNote(
      ctx,
      783.99 * pitchMultiplier,
      now + 0.015,
      0.14,
      0.085 * gainScale,
      3600,
    );
    playWarmHarmonicNote(
      ctx,
      523.25 * pitchMultiplier,
      now + 0.075,
      0.17,
      0.075 * gainScale,
      2800,
    );
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.itemPickup) {
    // Cozy warm pop + delicate single sparkle note (gentle on repetition)
    playWarmHarmonicNote(
      ctx,
      523.25 * pitchMultiplier,
      now,
      0.12,
      0.095 * gainScale,
      2800,
    );
    playWarmHarmonicNote(
      ctx,
      783.99 * pitchMultiplier,
      now + 0.045,
      0.16,
      0.08 * gainScale,
      3400,
    );
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.statAllocate) {
    // Crisp ascending plucked kalimba two-note confirmation
    playWarmHarmonicNote(
      ctx,
      440 * pitchMultiplier,
      now,
      0.13,
      0.1 * gainScale,
      2600,
    );
    playWarmHarmonicNote(
      ctx,
      659.25 * pitchMultiplier,
      now + 0.055,
      0.19,
      0.11 * gainScale,
      3400,
    );
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.golemRoar) {
    // Monstrous low gravelly stone bellow + falling rubble rumble fallback
    const sub = ctx.createOscillator();
    sub.type = "sawtooth";
    sub.frequency.setValueAtTime(92 * pitchMultiplier, now);
    sub.frequency.exponentialRampToValueAtTime(
      118 * pitchMultiplier,
      now + 0.18,
    );
    sub.frequency.exponentialRampToValueAtTime(
      46 * pitchMultiplier,
      now + 1.15,
    );
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(420, now);
    lp.frequency.exponentialRampToValueAtTime(190, now + 1.15);
    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.exponentialRampToValueAtTime(0.32 * gainScale, now + 0.12);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 1.2);
    sub.connect(lp).connect(subGain).connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 1.25);
    playFoleyNoiseBurst(
      ctx,
      noiseBuffer,
      now + 0.05,
      1.05,
      620 * pitchMultiplier,
      180 * pitchMultiplier,
      1.1,
      0.24 * gainScale,
    );
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.golemLeap) {
    // Heavy booming rock push-off + rising wind whoosh
    const thud = ctx.createOscillator();
    thud.type = "triangle";
    thud.frequency.setValueAtTime(140 * pitchMultiplier, now);
    thud.frequency.exponentialRampToValueAtTime(
      52 * pitchMultiplier,
      now + 0.18,
    );
    const thudGain = ctx.createGain();
    thudGain.gain.setValueAtTime(0.001, now);
    thudGain.gain.exponentialRampToValueAtTime(0.28 * gainScale, now + 0.01);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    thud.connect(thudGain).connect(ctx.destination);
    thud.start(now);
    thud.stop(now + 0.24);
    playFoleyNoiseBurst(
      ctx,
      noiseBuffer,
      now + 0.03,
      0.38,
      260 * pitchMultiplier,
      1150 * pitchMultiplier,
      1.3,
      0.22 * gainScale,
    );
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.golemSlam) {
    // Earth-shattering boulder slam + rock debris crack
    const boom = ctx.createOscillator();
    boom.type = "sine";
    boom.frequency.setValueAtTime(135 * pitchMultiplier, now);
    boom.frequency.exponentialRampToValueAtTime(
      34 * pitchMultiplier,
      now + 0.42,
    );
    const boomGain = ctx.createGain();
    boomGain.gain.setValueAtTime(0.001, now);
    boomGain.gain.exponentialRampToValueAtTime(0.38 * gainScale, now + 0.008);
    boomGain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    boom.connect(boomGain).connect(ctx.destination);
    boom.start(now);
    boom.stop(now + 0.5);
    playFoleyNoiseBurst(
      ctx,
      noiseBuffer,
      now,
      0.32,
      1100 * pitchMultiplier,
      160 * pitchMultiplier,
      0.9,
      0.3 * gainScale,
    );
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.golemDonutRing) {
    // Expanding seismic wave pulse
    const pulse = ctx.createOscillator();
    pulse.type = "triangle";
    pulse.frequency.setValueAtTime(185 * pitchMultiplier, now);
    pulse.frequency.exponentialRampToValueAtTime(
      42 * pitchMultiplier,
      now + 0.58,
    );
    const pulseGain = ctx.createGain();
    pulseGain.gain.setValueAtTime(0.001, now);
    pulseGain.gain.exponentialRampToValueAtTime(0.32 * gainScale, now + 0.025);
    pulseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.64);
    pulse.connect(pulseGain).connect(ctx.destination);
    pulse.start(now);
    pulse.stop(now + 0.66);
    playFoleyNoiseBurst(
      ctx,
      noiseBuffer,
      now,
      0.56,
      540 * pitchMultiplier,
      1550 * pitchMultiplier,
      1.6,
      0.24 * gainScale,
    );
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.golemDash) {
    // Heavy granite bull-charge scrape & rushing swoosh
    playFoleyNoiseBurst(
      ctx,
      noiseBuffer,
      now,
      0.34,
      360 * pitchMultiplier,
      1480 * pitchMultiplier,
      1.2,
      0.26 * gainScale,
    );
    const stomp = ctx.createOscillator();
    stomp.type = "triangle";
    stomp.frequency.setValueAtTime(118 * pitchMultiplier, now);
    stomp.frequency.exponentialRampToValueAtTime(
      48 * pitchMultiplier,
      now + 0.16,
    );
    const stompGain = ctx.createGain();
    stompGain.gain.setValueAtTime(0.001, now);
    stompGain.gain.exponentialRampToValueAtTime(0.24 * gainScale, now + 0.01);
    stompGain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    stomp.connect(stompGain).connect(ctx.destination);
    stomp.start(now);
    stomp.stop(now + 0.21);
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.golemFissure) {
    // Jagged earth-splitting crack & crumbling rubble burst
    playFoleyNoiseBurst(
      ctx,
      noiseBuffer,
      now,
      0.42,
      1950 * pitchMultiplier,
      240 * pitchMultiplier,
      1.5,
      0.28 * gainScale,
    );
    const crack = ctx.createOscillator();
    crack.type = "sawtooth";
    crack.frequency.setValueAtTime(160 * pitchMultiplier, now);
    crack.frequency.exponentialRampToValueAtTime(
      44 * pitchMultiplier,
      now + 0.28,
    );
    const crackLp = ctx.createBiquadFilter();
    crackLp.type = "lowpass";
    crackLp.frequency.setValueAtTime(520, now);
    const crackGain = ctx.createGain();
    crackGain.gain.setValueAtTime(0.001, now);
    crackGain.gain.exponentialRampToValueAtTime(0.26 * gainScale, now + 0.008);
    crackGain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    crack.connect(crackLp).connect(crackGain).connect(ctx.destination);
    crack.start(now);
    crack.stop(now + 0.34);
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.evoMonolithCharge) {
    // Heavy crouching stone rumble rising gently in tension
    const rumble = ctx.createOscillator();
    rumble.type = "triangle";
    rumble.frequency.setValueAtTime(56 * pitchMultiplier, now);
    rumble.frequency.exponentialRampToValueAtTime(
      98 * pitchMultiplier,
      now + 0.45,
    );
    const rumbleGain = ctx.createGain();
    rumbleGain.gain.setValueAtTime(0.001, now);
    rumbleGain.gain.exponentialRampToValueAtTime(0.22 * gainScale, now + 0.08);
    rumbleGain.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
    rumble.connect(rumbleGain).connect(ctx.destination);
    rumble.start(now);
    rumble.stop(now + 0.55);
    playFoleyNoiseBurst(
      ctx,
      noiseBuffer,
      now,
      0.42,
      190 * pitchMultiplier,
      460 * pitchMultiplier,
      1.1,
      0.16 * gainScale,
    );
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.evoPhoenixLaunch) {
    // Blazing phoenix wingbeat ignition + soaring rising ember rush
    const kick = ctx.createOscillator();
    kick.type = "triangle";
    kick.frequency.setValueAtTime(140 * pitchMultiplier, now);
    kick.frequency.exponentialRampToValueAtTime(
      420 * pitchMultiplier,
      now + 0.34,
    );
    const kickGain = ctx.createGain();
    kickGain.gain.setValueAtTime(0.001, now);
    kickGain.gain.exponentialRampToValueAtTime(0.24 * gainScale, now + 0.025);
    kickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    kick.connect(kickGain).connect(ctx.destination);
    kick.start(now);
    kick.stop(now + 0.45);
    playFoleyNoiseBurst(
      ctx,
      noiseBuffer,
      now,
      0.56,
      360 * pitchMultiplier,
      2400 * pitchMultiplier,
      1.1,
      0.28 * gainScale,
    );
    playWarmHarmonicNote(
      ctx,
      680 * pitchMultiplier,
      now + 0.04,
      0.28,
      0.08 * gainScale,
      2100,
    );
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.evoPhoenixLand) {
    // Punchy fiery touchdown boom transitioning into a roaring forward flame slide jet
    const sub = ctx.createOscillator();
    sub.type = "sine";
    sub.frequency.setValueAtTime(155 * pitchMultiplier, now);
    sub.frequency.exponentialRampToValueAtTime(
      34 * pitchMultiplier,
      now + 0.42,
    );
    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.exponentialRampToValueAtTime(0.42 * gainScale, now + 0.01);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
    sub.connect(subGain).connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.52);
    // Impact flame burst
    playFoleyNoiseBurst(
      ctx,
      noiseBuffer,
      now,
      0.42,
      1650 * pitchMultiplier,
      220 * pitchMultiplier,
      0.8,
      0.34 * gainScale,
    );
    // Roaring forward slide jet
    playFoleyNoiseBurst(
      ctx,
      noiseBuffer,
      now + 0.06,
      0.78,
      920 * pitchMultiplier,
      340 * pitchMultiplier,
      1.3,
      0.26 * gainScale,
    );
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.evoMonolithLaunch) {
    // Massive rock push-off thud + roaring skyward wind rush
    const kick = ctx.createOscillator();
    kick.type = "triangle";
    kick.frequency.setValueAtTime(165 * pitchMultiplier, now);
    kick.frequency.exponentialRampToValueAtTime(
      48 * pitchMultiplier,
      now + 0.22,
    );
    const kickGain = ctx.createGain();
    kickGain.gain.setValueAtTime(0.001, now);
    kickGain.gain.exponentialRampToValueAtTime(0.32 * gainScale, now + 0.01);
    kickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    kick.connect(kickGain).connect(ctx.destination);
    kick.start(now);
    kick.stop(now + 0.28);
    playFoleyNoiseBurst(
      ctx,
      noiseBuffer,
      now + 0.02,
      0.48,
      280 * pitchMultiplier,
      1650 * pitchMultiplier,
      1.2,
      0.26 * gainScale,
    );
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.evoMonolithCrash) {
    // Earth-shattering meteor slam + sub-bass drop + crystal shimmer + rolling rubble
    const sub = ctx.createOscillator();
    sub.type = "sine";
    sub.frequency.setValueAtTime(150 * pitchMultiplier, now);
    sub.frequency.exponentialRampToValueAtTime(
      30 * pitchMultiplier,
      now + 0.55,
    );
    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.exponentialRampToValueAtTime(0.46 * gainScale, now + 0.008);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.62);
    sub.connect(subGain).connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.65);
    playFoleyNoiseBurst(
      ctx,
      noiseBuffer,
      now,
      0.52,
      1400 * pitchMultiplier,
      120 * pitchMultiplier,
      0.85,
      0.36 * gainScale,
    );
    playWarmHarmonicNote(
      ctx,
      620 * pitchMultiplier,
      now + 0.01,
      0.22,
      0.09 * gainScale,
      1800,
    );
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.evoTectonicTear) {
    // Snapping fault-line fracture zip racing outward with rising tension
    playFoleyNoiseBurst(
      ctx,
      noiseBuffer,
      now,
      0.34,
      1100 * pitchMultiplier,
      2400 * pitchMultiplier,
      1.8,
      0.24 * gainScale,
    );
    const hum = ctx.createOscillator();
    hum.type = "triangle";
    hum.frequency.setValueAtTime(190 * pitchMultiplier, now);
    hum.frequency.exponentialRampToValueAtTime(
      360 * pitchMultiplier,
      now + 0.36,
    );
    const humGain = ctx.createGain();
    humGain.gain.setValueAtTime(0.001, now);
    humGain.gain.exponentialRampToValueAtTime(0.14 * gainScale, now + 0.04);
    humGain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    hum.connect(humGain).connect(ctx.destination);
    hum.start(now);
    hum.stop(now + 0.44);
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.evoTectonicBurst) {
    // Crisp crystal-boulder upward detonation + sparkling mineral glint
    const boom = ctx.createOscillator();
    boom.type = "triangle";
    boom.frequency.setValueAtTime(145 * pitchMultiplier, now);
    boom.frequency.exponentialRampToValueAtTime(
      40 * pitchMultiplier,
      now + 0.32,
    );
    const boomGain = ctx.createGain();
    boomGain.gain.setValueAtTime(0.001, now);
    boomGain.gain.exponentialRampToValueAtTime(0.32 * gainScale, now + 0.008);
    boomGain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    boom.connect(boomGain).connect(ctx.destination);
    boom.start(now);
    boom.stop(now + 0.38);
    playFoleyNoiseBurst(
      ctx,
      noiseBuffer,
      now,
      0.28,
      1800 * pitchMultiplier,
      260 * pitchMultiplier,
      1.1,
      0.26 * gainScale,
    );
    playWarmHarmonicNote(
      ctx,
      740 * pitchMultiplier,
      now + 0.015,
      0.18,
      0.1 * gainScale,
      2200,
    );
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.evoCragStomp) {
    // Deep seismic stomp + heavy boulders heaving upward out of cracked stone
    const thud = ctx.createOscillator();
    thud.type = "sine";
    thud.frequency.setValueAtTime(128 * pitchMultiplier, now);
    thud.frequency.exponentialRampToValueAtTime(
      32 * pitchMultiplier,
      now + 0.36,
    );
    const thudGain = ctx.createGain();
    thudGain.gain.setValueAtTime(0.001, now);
    thudGain.gain.exponentialRampToValueAtTime(0.4 * gainScale, now + 0.008);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.44);
    thud.connect(thudGain).connect(ctx.destination);
    thud.start(now);
    thud.stop(now + 0.46);
    playFoleyNoiseBurst(
      ctx,
      noiseBuffer,
      now + 0.06,
      0.42,
      240 * pitchMultiplier,
      980 * pitchMultiplier,
      0.95,
      0.26 * gainScale,
    );
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.evoBoulderClack) {
    // Dry resonant granite-on-granite billiard knock + tiny gravel scatter
    const knock = ctx.createOscillator();
    knock.type = "triangle";
    knock.frequency.setValueAtTime(240 * pitchMultiplier, now);
    knock.frequency.exponentialRampToValueAtTime(
      76 * pitchMultiplier,
      now + 0.09,
    );
    const knockGain = ctx.createGain();
    knockGain.gain.setValueAtTime(0.001, now);
    knockGain.gain.exponentialRampToValueAtTime(0.32 * gainScale, now + 0.004);
    knockGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    knock.connect(knockGain).connect(ctx.destination);
    knock.start(now);
    knock.stop(now + 0.14);
    playFoleyNoiseBurst(
      ctx,
      noiseBuffer,
      now,
      0.16,
      1900 * pitchMultiplier,
      480 * pitchMultiplier,
      1.6,
      0.24 * gainScale,
    );
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.evoBoulderCrumble) {
    // Soft dry rock crack settling into trickling gravel dust
    playFoleyNoiseBurst(
      ctx,
      noiseBuffer,
      now,
      0.14,
      1500 * pitchMultiplier,
      520 * pitchMultiplier,
      1.3,
      0.16 * gainScale,
    );
    playFoleyNoiseBurst(
      ctx,
      noiseBuffer,
      now + 0.09,
      0.38,
      780 * pitchMultiplier,
      220 * pitchMultiplier,
      0.9,
      0.13 * gainScale,
    );
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.evoCragCharge) {
    // Swelling magma-stone rumble building heavy tension
    const swell = ctx.createOscillator();
    swell.type = "sawtooth";
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(160 * pitchMultiplier, now);
    lp.frequency.exponentialRampToValueAtTime(
      420 * pitchMultiplier,
      now + 0.55,
    );
    swell.frequency.setValueAtTime(48 * pitchMultiplier, now);
    swell.frequency.exponentialRampToValueAtTime(
      84 * pitchMultiplier,
      now + 0.55,
    );
    const swellGain = ctx.createGain();
    swellGain.gain.setValueAtTime(0.001, now);
    swellGain.gain.exponentialRampToValueAtTime(0.18 * gainScale, now + 0.12);
    swellGain.gain.exponentialRampToValueAtTime(0.001, now + 0.62);
    swell.connect(lp).connect(swellGain).connect(ctx.destination);
    swell.start(now);
    swell.stop(now + 0.65);
    playFoleyNoiseBurst(
      ctx,
      noiseBuffer,
      now,
      0.48,
      180 * pitchMultiplier,
      440 * pitchMultiplier,
      1.0,
      0.14 * gainScale,
    );
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.evoCataclysmInhale) {
    // Deep volcanic vacuum inhale building heavy low-end rumble tension
    const sub = ctx.createOscillator();
    sub.type = "sawtooth";
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(110 * pitchMultiplier, now);
    lp.frequency.exponentialRampToValueAtTime(
      340 * pitchMultiplier,
      now + 1.15,
    );
    sub.frequency.setValueAtTime(42 * pitchMultiplier, now);
    sub.frequency.exponentialRampToValueAtTime(
      76 * pitchMultiplier,
      now + 1.15,
    );
    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.exponentialRampToValueAtTime(0.24 * gainScale, now + 0.18);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 1.25);
    sub.connect(lp).connect(subGain).connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 1.28);
    playFoleyNoiseBurst(
      ctx,
      noiseBuffer,
      now,
      1.12,
      220 * pitchMultiplier,
      980 * pitchMultiplier,
      0.7,
      0.16 * gainScale,
    );
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.evoArchmageDrift) {
    // Arcane flame blink whoosh + shimmering golden rune chime + sizzling ember trail
    playFoleyNoiseBurst(
      ctx,
      noiseBuffer,
      now,
      0.34,
      2200 * pitchMultiplier,
      360 * pitchMultiplier,
      0.95,
      0.26 * gainScale,
    );
    const chime = ctx.createOscillator();
    chime.type = "triangle";
    chime.frequency.setValueAtTime(660 * pitchMultiplier, now);
    chime.frequency.exponentialRampToValueAtTime(
      990 * pitchMultiplier,
      now + 0.14,
    );
    const chimeGain = ctx.createGain();
    chimeGain.gain.setValueAtTime(0.001, now);
    chimeGain.gain.exponentialRampToValueAtTime(0.14 * gainScale, now + 0.01);
    chimeGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    chime.connect(chimeGain).connect(ctx.destination);
    chime.start(now);
    chime.stop(now + 0.26);
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.evoArchmageStorm) {
    // Resonant golden arcane gong swelling into a roaring overhead firestorm vortex
    playFoleyNoiseBurst(
      ctx,
      noiseBuffer,
      now,
      0.95,
      420 * pitchMultiplier,
      1950 * pitchMultiplier,
      0.7,
      0.34 * gainScale,
    );
    const gong = ctx.createOscillator();
    gong.type = "sawtooth";
    gong.frequency.setValueAtTime(146 * pitchMultiplier, now);
    gong.frequency.exponentialRampToValueAtTime(
      110 * pitchMultiplier,
      now + 0.65,
    );
    const gongFilter = ctx.createBiquadFilter();
    gongFilter.type = "lowpass";
    gongFilter.frequency.setValueAtTime(950, now);
    gongFilter.frequency.exponentialRampToValueAtTime(240, now + 0.72);
    const gongGain = ctx.createGain();
    gongGain.gain.setValueAtTime(0.001, now);
    gongGain.gain.exponentialRampToValueAtTime(0.24 * gainScale, now + 0.03);
    gongGain.gain.exponentialRampToValueAtTime(0.001, now + 0.78);
    gong.connect(gongFilter).connect(gongGain).connect(ctx.destination);
    gong.start(now);
    gong.stop(now + 0.8);
    const halo = ctx.createOscillator();
    halo.type = "sine";
    halo.frequency.setValueAtTime(587 * pitchMultiplier, now);
    halo.frequency.exponentialRampToValueAtTime(
      880 * pitchMultiplier,
      now + 0.42,
    );
    const haloGain = ctx.createGain();
    haloGain.gain.setValueAtTime(0.001, now);
    haloGain.gain.exponentialRampToValueAtTime(0.11 * gainScale, now + 0.02);
    haloGain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
    halo.connect(haloGain).connect(ctx.destination);
    halo.start(now);
    halo.stop(now + 0.52);
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.evoArchmageImpact) {
    // Punchy spinning fireball slam + crisp crackle
    playFoleyNoiseBurst(
      ctx,
      noiseBuffer,
      now,
      0.32,
      1450 * pitchMultiplier,
      180 * pitchMultiplier,
      0.85,
      0.24 * gainScale,
    );
    const thump = ctx.createOscillator();
    thump.type = "sine";
    thump.frequency.setValueAtTime(165 * pitchMultiplier, now);
    thump.frequency.exponentialRampToValueAtTime(
      48 * pitchMultiplier,
      now + 0.16,
    );
    const thumpGain = ctx.createGain();
    thumpGain.gain.setValueAtTime(0.001, now);
    thumpGain.gain.exponentialRampToValueAtTime(0.28 * gainScale, now + 0.008);
    thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    thump.connect(thumpGain).connect(ctx.destination);
    thump.start(now);
    thump.stop(now + 0.21);
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.evoWildfireFlash) {
    // Crisp blazing shinobi flash-step snap + high-velocity flame whoosh
    playFoleyNoiseBurst(
      ctx,
      noiseBuffer,
      now,
      0.24,
      2400 * pitchMultiplier,
      480 * pitchMultiplier,
      1.1,
      0.28 * gainScale,
    );
    const snap = ctx.createOscillator();
    snap.type = "triangle";
    snap.frequency.setValueAtTime(520 * pitchMultiplier, now);
    snap.frequency.exponentialRampToValueAtTime(
      140 * pitchMultiplier,
      now + 0.14,
    );
    const snapGain = ctx.createGain();
    snapGain.gain.setValueAtTime(0.001, now);
    snapGain.gain.exponentialRampToValueAtTime(0.22 * gainScale, now + 0.006);
    snapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    snap.connect(snapGain).connect(ctx.destination);
    snap.start(now);
    snap.stop(now + 0.18);
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.evoWildfireBurst) {
    // Radial wildfire spirit release: punchy ignition + fluttering crackling flare
    playFoleyNoiseBurst(
      ctx,
      noiseBuffer,
      now,
      0.52,
      1800 * pitchMultiplier,
      260 * pitchMultiplier,
      0.85,
      0.34 * gainScale,
    );
    const boom = ctx.createOscillator();
    boom.type = "sine";
    boom.frequency.setValueAtTime(195 * pitchMultiplier, now);
    boom.frequency.exponentialRampToValueAtTime(
      52 * pitchMultiplier,
      now + 0.34,
    );
    const boomGain = ctx.createGain();
    boomGain.gain.setValueAtTime(0.001, now);
    boomGain.gain.exponentialRampToValueAtTime(0.32 * gainScale, now + 0.008);
    boomGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    boom.connect(boomGain).connect(ctx.destination);
    boom.start(now);
    boom.stop(now + 0.4);
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.evoWildfirePhantomHit) {
    // Tight bright ember snap + sizzling ricochet pop
    playFoleyNoiseBurst(
      ctx,
      noiseBuffer,
      now,
      0.16,
      2800 * pitchMultiplier,
      620 * pitchMultiplier,
      1.3,
      0.22 * gainScale,
    );
    const pop = ctx.createOscillator();
    pop.type = "sine";
    pop.frequency.setValueAtTime(380 * pitchMultiplier, now);
    pop.frequency.exponentialRampToValueAtTime(
      115 * pitchMultiplier,
      now + 0.11,
    );
    const popGain = ctx.createGain();
    popGain.gain.setValueAtTime(0.001, now);
    popGain.gain.exponentialRampToValueAtTime(0.2 * gainScale, now + 0.004);
    popGain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    pop.connect(popGain).connect(ctx.destination);
    pop.start(now);
    pop.stop(now + 0.15);
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.evoCataclysmBurst) {
    // Colossal furnace eruption boom + wide fiery shockwave + fading scorched rumble
    const sub = ctx.createOscillator();
    sub.type = "sine";
    sub.frequency.setValueAtTime(128 * pitchMultiplier, now);
    sub.frequency.exponentialRampToValueAtTime(
      26 * pitchMultiplier,
      now + 0.85,
    );
    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.exponentialRampToValueAtTime(0.5 * gainScale, now + 0.008);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 1.05);
    sub.connect(subGain).connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 1.1);
    playFoleyNoiseBurst(
      ctx,
      noiseBuffer,
      now,
      0.95,
      1500 * pitchMultiplier,
      120 * pitchMultiplier,
      0.75,
      0.38 * gainScale,
    );
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.evoBasaltCrownRise) {
    const sub = ctx.createOscillator();
    sub.type = "triangle";
    sub.frequency.setValueAtTime(118 * pitchMultiplier, now);
    sub.frequency.exponentialRampToValueAtTime(
      42 * pitchMultiplier,
      now + 0.42,
    );
    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.exponentialRampToValueAtTime(0.36 * gainScale, now + 0.015);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    sub.connect(subGain).connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.5);
    playFoleyNoiseBurst(
      ctx,
      noiseBuffer,
      now,
      0.55,
      820 * pitchMultiplier,
      260 * pitchMultiplier,
      1.1,
      0.32 * gainScale,
    );
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.evoBasaltFireball) {
    playFoleyNoiseBurst(
      ctx,
      noiseBuffer,
      now,
      0.24,
      1800 * pitchMultiplier,
      540 * pitchMultiplier,
      1.2,
      0.28 * gainScale,
    );
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.evoWarlordStampede) {
    const rush = ctx.createOscillator();
    rush.type = "sawtooth";
    rush.frequency.setValueAtTime(92 * pitchMultiplier, now);
    rush.frequency.exponentialRampToValueAtTime(
      148 * pitchMultiplier,
      now + 0.35,
    );
    const rushGain = ctx.createGain();
    rushGain.gain.setValueAtTime(0.001, now);
    rushGain.gain.exponentialRampToValueAtTime(0.2 * gainScale, now + 0.02);
    rushGain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    rush.connect(rushGain).connect(ctx.destination);
    rush.start(now);
    rush.stop(now + 0.45);
    playFoleyNoiseBurst(
      ctx,
      noiseBuffer,
      now,
      0.5,
      1100 * pitchMultiplier,
      360 * pitchMultiplier,
      0.9,
      0.32 * gainScale,
    );
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.evoWarlordBlast) {
    const boom = ctx.createOscillator();
    boom.type = "sine";
    boom.frequency.setValueAtTime(160 * pitchMultiplier, now);
    boom.frequency.exponentialRampToValueAtTime(
      36 * pitchMultiplier,
      now + 0.34,
    );
    const boomGain = ctx.createGain();
    boomGain.gain.setValueAtTime(0.001, now);
    boomGain.gain.exponentialRampToValueAtTime(0.42 * gainScale, now + 0.008);
    boomGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    boom.connect(boomGain).connect(ctx.destination);
    boom.start(now);
    boom.stop(now + 0.4);
    playFoleyNoiseBurst(
      ctx,
      noiseBuffer,
      now,
      0.38,
      1750 * pitchMultiplier,
      240 * pitchMultiplier,
      0.85,
      0.36 * gainScale,
    );
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.evoStarfallImpact) {
    const slam = ctx.createOscillator();
    slam.type = "sine";
    slam.frequency.setValueAtTime(190 * pitchMultiplier, now);
    slam.frequency.exponentialRampToValueAtTime(
      44 * pitchMultiplier,
      now + 0.32,
    );
    const slamGain = ctx.createGain();
    slamGain.gain.setValueAtTime(0.001, now);
    slamGain.gain.exponentialRampToValueAtTime(0.36 * gainScale, now + 0.008);
    slamGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    slam.connect(slamGain).connect(ctx.destination);
    slam.start(now);
    slam.stop(now + 0.4);
    playWarmHarmonicNote(
      ctx,
      880 * pitchMultiplier,
      now + 0.01,
      0.24,
      0.11 * gainScale,
      2600,
    );
    playFoleyNoiseBurst(
      ctx,
      noiseBuffer,
      now,
      0.32,
      1500 * pitchMultiplier,
      320 * pitchMultiplier,
      1.0,
      0.28 * gainScale,
    );
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.evoStarfallHop) {
    playWarmHarmonicNote(
      ctx,
      740 * pitchMultiplier,
      now,
      0.18,
      0.1 * gainScale,
      2400,
    );
    playFoleyNoiseBurst(
      ctx,
      noiseBuffer,
      now,
      0.22,
      720 * pitchMultiplier,
      2200 * pitchMultiplier,
      1.3,
      0.22 * gainScale,
    );
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.evoSolarSun) {
    const swell = ctx.createOscillator();
    swell.type = "triangle";
    swell.frequency.setValueAtTime(78 * pitchMultiplier, now);
    swell.frequency.exponentialRampToValueAtTime(
      145 * pitchMultiplier,
      now + 0.55,
    );
    const swellGain = ctx.createGain();
    swellGain.gain.setValueAtTime(0.001, now);
    swellGain.gain.exponentialRampToValueAtTime(0.28 * gainScale, now + 0.08);
    swellGain.gain.exponentialRampToValueAtTime(0.001, now + 0.68);
    swell.connect(swellGain).connect(ctx.destination);
    swell.start(now);
    swell.stop(now + 0.7);
    playFoleyNoiseBurst(
      ctx,
      noiseBuffer,
      now,
      0.7,
      420 * pitchMultiplier,
      1600 * pitchMultiplier,
      0.8,
      0.3 * gainScale,
    );
    return;
  }

  if (id === THE_WANDERERS_AUDIO_IDS.evoCragDetonate) {
    // Massive molten obsidian shatter blast + deep seismic boom
    const sub = ctx.createOscillator();
    sub.type = "sine";
    sub.frequency.setValueAtTime(142 * pitchMultiplier, now);
    sub.frequency.exponentialRampToValueAtTime(
      28 * pitchMultiplier,
      now + 0.48,
    );
    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.exponentialRampToValueAtTime(0.44 * gainScale, now + 0.006);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
    sub.connect(subGain).connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.58);
    playFoleyNoiseBurst(
      ctx,
      noiseBuffer,
      now,
      0.46,
      1700 * pitchMultiplier,
      140 * pitchMultiplier,
      0.85,
      0.34 * gainScale,
    );
    return;
  }
}

/**
 * Plays one warm plucked/marimba-like harmonic note (fundamental + soft octave overtone)
 * shaped with a gentle attack and controlled exponential decay to avoid harsh synth beeps.
 * @param ctx - Active Web Audio context
 * @param freqHz - Fundamental frequency in Hz
 * @param startTime - AudioContext start time in seconds
 * @param duration - Note decay duration in seconds
 * @param peakGain - Peak amplitude in `[0, 1]`
 * @param brightnessHz - Low-pass cutoff frequency in Hz
 */
function playWarmHarmonicNote(
  ctx: AudioContext,
  freqHz: number,
  startTime: number,
  duration: number,
  peakGain: number,
  brightnessHz = 3200,
): void {
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(brightnessHz, startTime);
  filter.frequency.exponentialRampToValueAtTime(
    Math.max(420, brightnessHz * 0.42),
    startTime + duration,
  );

  const fundamental = ctx.createOscillator();
  fundamental.type = "triangle";
  fundamental.frequency.setValueAtTime(freqHz, startTime);

  const shimmer = ctx.createOscillator();
  shimmer.type = "sine";
  shimmer.frequency.setValueAtTime(freqHz * 2, startTime);

  const fundGain = ctx.createGain();
  fundGain.gain.setValueAtTime(0.0008, startTime);
  fundGain.gain.exponentialRampToValueAtTime(peakGain, startTime + 0.008);
  fundGain.gain.exponentialRampToValueAtTime(0.0008, startTime + duration);

  const shimmerGain = ctx.createGain();
  shimmerGain.gain.setValueAtTime(0.0008, startTime);
  shimmerGain.gain.exponentialRampToValueAtTime(
    peakGain * 0.32,
    startTime + 0.006,
  );
  shimmerGain.gain.exponentialRampToValueAtTime(
    0.0008,
    startTime + duration * 0.65,
  );

  fundamental.connect(fundGain).connect(filter);
  shimmer.connect(shimmerGain).connect(filter);
  filter.connect(ctx.destination);

  fundamental.start(startTime);
  shimmer.start(startTime);
  fundamental.stop(startTime + duration + 0.02);
  shimmer.stop(startTime + duration + 0.02);
}

/**
 * Plays a short filtered noise transient for tactile foley clicks, leather grips, and metallic slides.
 * @param ctx - Active Web Audio context
 * @param noiseBuffer - Reusable white-noise buffer
 * @param startTime - AudioContext start time in seconds
 * @param duration - Transient length in seconds
 * @param freqStartHz - Initial bandpass center frequency
 * @param freqEndHz - Ending bandpass center frequency
 * @param q - Filter resonance Q
 * @param peakGain - Peak amplitude
 */
function playFoleyNoiseBurst(
  ctx: AudioContext,
  noiseBuffer: AudioBuffer,
  startTime: number,
  duration: number,
  freqStartHz: number,
  freqEndHz: number,
  q: number,
  peakGain: number,
): void {
  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuffer;
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(freqStartHz, startTime);
  filter.frequency.exponentialRampToValueAtTime(
    Math.max(120, freqEndHz),
    startTime + duration,
  );
  filter.Q.setValueAtTime(q, startTime);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0008, startTime);
  gain.gain.exponentialRampToValueAtTime(
    peakGain,
    startTime + Math.min(0.012, duration * 0.25),
  );
  gain.gain.exponentialRampToValueAtTime(0.0008, startTime + duration);

  noise.connect(filter).connect(gain).connect(ctx.destination);
  noise.start(startTime, Math.random() * 0.25, duration + 0.02);
}

/**
 * Shared audio bus graph with a soft-ceiling master limiter and a dedicated
 * warmth EQ bus for UI, inventory, pickup, and progression cues.
 */
interface WanderersAudioBuses {
  weaponInput: GainNode;
  masterInput: AudioNode;
  uiWarmthInput: AudioNode;
}

/**
 * Builds the master soft-limiter bus and warmth-filtered UI/pickup bus.
 * @param ctx - Active Web Audio context
 * @returns Master and UI warmth input nodes
 */
function createWanderersAudioBuses(ctx: AudioContext): WanderersAudioBuses {
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.setValueAtTime(-14, ctx.currentTime);
  limiter.knee.setValueAtTime(10, ctx.currentTime);
  limiter.ratio.setValueAtTime(6, ctx.currentTime);
  limiter.attack.setValueAtTime(0.004, ctx.currentTime);
  limiter.release.setValueAtTime(0.12, ctx.currentTime);

  const masterGain = ctx.createGain();
  masterGain.gain.setValueAtTime(0.78, ctx.currentTime);
  limiter.connect(masterGain).connect(ctx.destination);

  // Tame brittle/piercing 6-10 kHz highs on repeated UI, weapon, and chime cues
  const highShelf = ctx.createBiquadFilter();
  highShelf.type = "highshelf";
  highShelf.frequency.setValueAtTime(5500, ctx.currentTime);
  highShelf.gain.setValueAtTime(-4.5, ctx.currentTime);

  const lowPass = ctx.createBiquadFilter();
  lowPass.type = "lowpass";
  lowPass.frequency.setValueAtTime(9500, ctx.currentTime);

  highShelf.connect(lowPass).connect(limiter);
  const weaponInput = ctx.createGain();
  weaponInput.connect(limiter);

  return {
    masterInput: limiter,
    uiWarmthInput: highShelf,
    weaponInput,
  };
}

/**
 * Plays a pre-decoded Web Audio `AudioBuffer` with zero DOM element allocation.
 */
function playDecodedAudioBuffer(
  ctx: AudioContext,
  buffer: AudioBuffer,
  volume: number,
  playbackRate: number,
  destination: AudioNode = ctx.destination,
  shortImpact = false,
): void {
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.playbackRate.setValueAtTime(playbackRate, ctx.currentTime);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(Math.min(1, Math.max(0, volume)), ctx.currentTime);
  source.connect(gain).connect(destination);
  const now = ctx.currentTime;
  if (shortImpact && buffer.duration / playbackRate > 0.18) {
    gain.gain.setValueAtTime(Math.min(1, volume), now + 0.14);
    gain.gain.linearRampToValueAtTime(0, now + 0.18);
  }
  source.start(now);
  if (shortImpact) source.stop(now + 0.18);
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
  const ambienceGainRef = useRef<GainNode | null>(null);
  const musicNodesRef = useRef<
    Partial<
      Record<
        TheWanderersMusicId,
        { gain: GainNode; source: AudioBufferSourceNode }
      >
    >
  >({});
  const audioCtxRef = useRef<AudioContext | null>(null);
  const busesRef = useRef<WanderersAudioBuses | null>(null);
  const noiseBufferRef = useRef<AudioBuffer | null>(null);
  const stepBagRef = useRef<number[]>([]);
  const lastVariationRef = useRef<number>(-1);
  const lastStepTimeRef = useRef<number>(0);
  const lastPartyStepTimeRef = useRef<number>(0);
  const alternateImpact = useRef(new Set<TheWanderersAudioId>());
  const lastPartyTimeRef = useRef<Partial<Record<TheWanderersAudioId, number>>>(
    {},
  );
  const lastEffectTimeRef = useRef<
    Partial<Record<TheWanderersAudioId, number>>
  >({});
  const [loadedCount, setLoadedCount] = useState(0);
  const [ambienceReady, setAmbienceReady] = useState(false);
  const [musicReadyVersion, setMusicReadyVersion] = useState(0);
  const [activeRegionName, setActiveRegionName] =
    useState<string>("Origin Clearing");
  const activeRegionNameRef = useRef<string>("Origin Clearing");
  activeRegionNameRef.current = activeRegionName;
  const lastMusicRegionRef = useRef<string>("Origin Clearing");
  const [unlocked, setUnlocked] = useState(false);
  const [muted, setMuted] = useState(false);
  const [musicVolume, setMusicVolumeState] = useState(1);
  const [sfxVolume, setSfxVolumeState] = useState(1);
  const musicVolumeRef = useRef(1);
  musicVolumeRef.current = musicVolume;
  const sfxVolumeRef = useRef(1);
  sfxVolumeRef.current = sfxVolume;

  // Restore saved audio preferences after mount so SSR and initial hydration always match.
  useEffect(() => {
    if (readSavedWanderersMuted()) {
      setMuted(true);
    }
    const savedMusic = readSavedWanderersVolume(
      WANDERERS_MUSIC_VOLUME_STORAGE_KEY,
    );
    const savedSfx = readSavedWanderersVolume(WANDERERS_SFX_VOLUME_STORAGE_KEY);
    setMusicVolumeState(savedMusic);
    musicVolumeRef.current = savedMusic;
    setSfxVolumeState(savedSfx);
    sfxVolumeRef.current = savedSfx;
  }, []);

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
        busesRef.current = createWanderersAudioBuses(ctx);
        noiseBufferRef.current = createNoiseBuffer(ctx, 1.0);
      }
      resumeAudioContextIfNeeded(audioCtxRef.current);
    };
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { capture: true, once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock, true);
    };
  }, []);

  useEffect(() => {
    return () => {
      for (const entry of Object.values(musicNodesRef.current)) {
        if (!entry) continue;
        try {
          entry.source.stop();
        } catch {
          // Node may already be stopped after context teardown.
        }
      }
      musicNodesRef.current = {};
      if (ambienceSourceRef.current) {
        try {
          ambienceSourceRef.current.stop();
        } catch {
          // Node may already be stopped after context teardown.
        }
        ambienceSourceRef.current = null;
      }
      decodedBuffersRef.current = {};
      void audioCtxRef.current?.close().catch(() => undefined);
      audioCtxRef.current = null;
      busesRef.current = null;
      ambienceGainRef.current = null;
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
      let options = SFX_NORMALIZATION_OPTIONS;
      if (id === THE_WANDERERS_AUDIO_IDS.evoCataclysmInhale) {
        // Preserve the quiet-to-loud inhale buildup instead of trimming its onset
        options = { ...SFX_NORMALIZATION_OPTIONS, onsetDb: -42, padMs: 12 };
      } else if (
        clip.cue === "attack" &&
        (id.startsWith("weapon-") ||
          id.startsWith("combat-") ||
          id.startsWith("evo-"))
      ) {
        options = { ...SFX_NORMALIZATION_OPTIONS, onsetDb: -15, padMs: 6 };
      }
      if (id.startsWith("impact-") || id === THE_WANDERERS_AUDIO_IDS.enemyHit) {
        options = {
          ...SFX_NORMALIZATION_OPTIONS,
          onsetDb: -16,
          padMs: 3,
          targetRmsDb: -14,
        };
      }
      if (id === THE_WANDERERS_AUDIO_IDS.ambience) {
        options = AMBIENCE_NORMALIZATION_OPTIONS;
      } else if (MUSIC_TRACK_IDS.has(id)) {
        options = MUSIC_NORMALIZATION_OPTIONS;
      }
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
          } else if (MUSIC_TRACK_IDS.has(id)) {
            setMusicReadyVersion((v) => v + 1);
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
    if (
      !unlocked ||
      muted ||
      !ctx ||
      ctx.state === "closed" ||
      !ambienceReady ||
      !ambienceBuffer
    ) {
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

    resumeAudioContextIfNeeded(ctx);

    const source = ctx.createBufferSource();
    source.buffer = ambienceBuffer;
    source.loop = true;
    const gain = ctx.createGain();
    const initialAmbienceVolume = shouldPlayMeadowAmbienceInRegion(
      activeRegionNameRef.current,
    )
      ? NORMALIZED_AMBIENCE_VOLUME * musicVolumeRef.current
      : 0;
    gain.gain.setValueAtTime(initialAmbienceVolume, ctx.currentTime);
    const dest = busesRef.current?.masterInput ?? ctx.destination;
    source.connect(gain).connect(dest);
    source.start(ctx.currentTime);
    ambienceSourceRef.current = source;
    ambienceGainRef.current = gain;

    return () => {
      try {
        source.stop();
      } catch {
        // Node may already be stopped after context teardown.
      }
      if (ambienceSourceRef.current === source) {
        ambienceSourceRef.current = null;
        ambienceGainRef.current = null;
      }
    };
  }, [ambienceReady, muted, unlocked]);

  // Smoothly crossfade per-region music beds & meadow ambience as the player moves between biomes.
  useEffect(() => {
    const ctx = audioCtxRef.current;
    if (!unlocked || !ctx || ctx.state === "closed" || musicReadyVersion < 0)
      return;

    const now = ctx.currentTime;
    const regionChanged = lastMusicRegionRef.current !== activeRegionName;
    lastMusicRegionRef.current = activeRegionName;
    const fadeTimeConstant = regionChanged
      ? MUSIC_CROSSFADE_TIME_CONSTANT
      : MUSIC_VOLUME_TIME_CONSTANT;
    const targetMusicId = getMusicAudioIdForRegion(activeRegionName);
    const targetMusicGain = NORMALIZED_MUSIC_VOLUME * musicVolume;
    const targetAmbience = shouldPlayMeadowAmbienceInRegion(activeRegionName)
      ? NORMALIZED_AMBIENCE_VOLUME * musicVolume
      : 0;

    if (ambienceGainRef.current) {
      scheduleGainTarget(
        ambienceGainRef.current.gain,
        muted ? 0 : targetAmbience,
        now,
        fadeTimeConstant,
      );
    }

    if (muted || musicVolume <= 0.001) {
      for (const entry of Object.values(musicNodesRef.current)) {
        if (!entry) continue;
        scheduleGainTarget(entry.gain.gain, 0, now, MUSIC_VOLUME_TIME_CONSTANT);
      }
      return;
    }

    resumeAudioContextIfNeeded(ctx);

    const dest = busesRef.current?.masterInput ?? ctx.destination;
    for (const id of THE_WANDERERS_MUSIC_IDS) {
      const buffer = decodedBuffersRef.current[id];
      const existing = musicNodesRef.current[id];
      const isTarget = id === targetMusicId;

      if (buffer && !existing) {
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0, now);
        source.connect(gain).connect(dest);
        source.start(now);
        musicNodesRef.current[id] = { gain, source };
        if (isTarget) {
          gain.gain.setTargetAtTime(
            targetMusicGain,
            now,
            MUSIC_CROSSFADE_TIME_CONSTANT,
          );
        }
        continue;
      }

      if (!existing) continue;
      scheduleGainTarget(
        existing.gain.gain,
        isTarget ? targetMusicGain : 0,
        now,
        fadeTimeConstant,
      );
    }
  }, [activeRegionName, musicReadyVersion, musicVolume, muted, unlocked]);

  const playFootstep = useCallback(
    (context: FootstepContext) => {
      const ctx = audioCtxRef.current;
      const noise = noiseBufferRef.current;
      if (!ctx || !noise || muted || sfxVolumeRef.current <= 0.001) return;
      const volumeScale = Math.max(0, Math.min(1, context.volumeScale ?? 1));
      const effectiveVolume = sfxVolumeRef.current * volumeScale;
      if (effectiveVolume <= 0.001) return;

      const nowMs = performance.now();
      const throttleRef = context.remote
        ? lastPartyStepTimeRef
        : lastStepTimeRef;
      const minIntervalMs = context.remote ? 110 : MIN_STEP_INTERVAL_MS;
      if (nowMs - throttleRef.current < minIntervalMs) return;
      throttleRef.current = nowMs;

      const idx = nextVariationIndex(
        stepBagRef.current,
        lastVariationRef.current,
      );
      lastVariationRef.current = idx;
      const variation = STEP_VARIATIONS[idx] ?? STEP_VARIATIONS[0];
      if (!variation) return;

      if (ctx.state === "suspended") {
        void ctx.resume().catch(() => undefined);
      }
      playLayeredFootstepSynth(ctx, noise, context, variation, effectiveVolume);
    },
    [muted],
  );

  const playEffect = useCallback(
    (id: TheWanderersAudioId, options?: PlayEffectOptions) => {
      if (!audioCtxRef.current || muted || sfxVolumeRef.current <= 0.001)
        return;
      const nowMs = performance.now();
      const history = options?.remote
        ? lastPartyTimeRef.current
        : lastEffectTimeRef.current;
      // One shared contact every 60 ms and a 180 ms tail bound the group to three voices.
      const impact =
        id === THE_WANDERERS_AUDIO_IDS.enemyHit || id.startsWith("impact-");
      const group = impact ? THE_WANDERERS_AUDIO_IDS.enemyHit : id;
      let repeatMs = 45;
      if (impact) repeatMs = 60;
      if (id === THE_WANDERERS_AUDIO_IDS.crit) repeatMs = 90;
      if (id === THE_WANDERERS_AUDIO_IDS.evoArchmageImpact) repeatMs = 90;
      if (id === THE_WANDERERS_AUDIO_IDS.evoTectonicBurst) repeatMs = 160;
      if (nowMs - (history[group] ?? -Infinity) < repeatMs) return;
      history[group] = nowMs;
      const alternate = alternateHits[id];
      if (alternate && decodedBuffersRef.current[alternate]) {
        if (
          alternateImpact.current.delete(id) ||
          !decodedBuffersRef.current[id]
        )
          id = alternate;
        else alternateImpact.current.add(id);
      }

      const jitter = options?.pitchJitter ?? 0;
      const pitchMultiplier =
        jitter > 0 ? 1 + (Math.random() * 2 - 1) * jitter : 1;
      const scale = (options?.volumeScale ?? 1) * sfxVolumeRef.current;
      const currentMusicVol = musicVolumeRef.current;

      const ctx = audioCtxRef.current;
      // Gently duck ambience & active music by ~4 dB under major level-up fanfares and boss roars
      if (
        ctx &&
        currentMusicVol > 0.001 &&
        (id === THE_WANDERERS_AUDIO_IDS.levelUp ||
          id === THE_WANDERERS_AUDIO_IDS.golemRoar ||
          id === THE_WANDERERS_AUDIO_IDS.evoArchmageStorm ||
          id === THE_WANDERERS_AUDIO_IDS.evoMonolithCrash ||
          id === THE_WANDERERS_AUDIO_IDS.evoPhoenixLand)
      ) {
        const duckHoldSeconds =
          id === THE_WANDERERS_AUDIO_IDS.golemRoar ? 1.15 : 0.65;
        const now = ctx.currentTime;
        const fullAmbience = NORMALIZED_AMBIENCE_VOLUME * currentMusicVol;
        const fullMusic = NORMALIZED_MUSIC_VOLUME * currentMusicVol;
        if (
          ambienceGainRef.current &&
          shouldPlayMeadowAmbienceInRegion(activeRegionNameRef.current)
        ) {
          const g = ambienceGainRef.current.gain;
          g.cancelScheduledValues(now);
          g.setTargetAtTime(fullAmbience * 0.62, now, 0.04);
          g.setTargetAtTime(fullAmbience, now + duckHoldSeconds, 0.25);
        }
        const activeMusicId = getMusicAudioIdForRegion(
          activeRegionNameRef.current,
        );
        const musicEntry = musicNodesRef.current[activeMusicId];
        if (musicEntry) {
          const mg = musicEntry.gain.gain;
          mg.cancelScheduledValues(now);
          mg.setTargetAtTime(fullMusic * 0.55, now, 0.04);
          mg.setTargetAtTime(fullMusic, now + duckHoldSeconds + 0.1, 0.35);
        }
      }

      const decoded = decodedBuffersRef.current[id];
      if (ctx && decoded) {
        if (ctx.state === "suspended") {
          void ctx.resume().catch(() => undefined);
        }
        const baseVolume = VOLUME_BY_ID[id] ?? 0.2;
        const weapons = busesRef.current?.weaponInput;
        if (impact && weapons) {
          const now = ctx.currentTime;
          // Let the initial swing through; briefly lower its tail, not boss warnings or music.
          weapons.gain.cancelScheduledValues(now);
          weapons.gain.setTargetAtTime(0.68, now + 0.009, 0.008);
          weapons.gain.setTargetAtTime(1, now + 0.075, 0.04);
        }
        let destination = UI_WARMTH_BUS_IDS.has(id)
          ? (busesRef.current?.uiWarmthInput ?? ctx.destination)
          : (busesRef.current?.masterInput ?? ctx.destination);
        if (weapons && weaponVoices.has(id)) destination = weapons;
        playDecodedAudioBuffer(
          ctx,
          decoded,
          baseVolume * scale,
          pitchMultiplier,
          destination,
          impact,
        );
        return;
      }

      const noise = noiseBufferRef.current;
      if (!ctx || !noise) return;
      if (ctx.state === "suspended") {
        void ctx.resume().catch(() => undefined);
      }
      playEffectSynthFallback(
        ctx,
        noise,
        combatFallback(id),
        pitchMultiplier,
        scale * (weaponVoices.has(id) ? 2.4 : 0.65),
      );
    },
    [muted],
  );

  const setMusicRegion = useCallback((regionName: string) => {
    setActiveRegionName((current) =>
      current === regionName ? current : regionName,
    );
  }, []);

  const setMusicVolume = useCallback((volume: number) => {
    const clamped = clampWanderersVolume(volume);
    musicVolumeRef.current = clamped;
    setMusicVolumeState(clamped);
    writeSavedWanderersVolume(WANDERERS_MUSIC_VOLUME_STORAGE_KEY, clamped);
    if (clamped > 0.001) {
      resumeAudioContextIfNeeded(audioCtxRef.current);
      setMuted(false);
      writeSavedWanderersMuted(false);
    }
  }, []);

  const setSfxVolume = useCallback((volume: number) => {
    const clamped = clampWanderersVolume(volume);
    sfxVolumeRef.current = clamped;
    setSfxVolumeState(clamped);
    writeSavedWanderersVolume(WANDERERS_SFX_VOLUME_STORAGE_KEY, clamped);
    if (clamped > 0.001) {
      resumeAudioContextIfNeeded(audioCtxRef.current);
      setMuted(false);
      writeSavedWanderersMuted(false);
    }
  }, []);

  const toggleMuted = useCallback(() => {
    setMuted((current) => {
      const next = !current;
      writeSavedWanderersMuted(next);
      return next;
    });
  }, []);

  return useMemo(
    () => ({
      loadedCount,
      musicVolume,
      muted,
      playEffect,
      playFootstep,
      setMusicRegion,
      setMusicVolume,
      setSfxVolume,
      sfxVolume,
      toggleMuted,
    }),
    [
      loadedCount,
      musicVolume,
      muted,
      playEffect,
      playFootstep,
      setMusicRegion,
      setMusicVolume,
      setSfxVolume,
      sfxVolume,
      toggleMuted,
    ],
  );
}
