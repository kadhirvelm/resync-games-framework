import { describe, expect, test } from "bun:test";
import {
  analyzeAudioSamples,
  computeNormalizedGain,
  dbToLinear,
  linearToDb,
  SFX_NORMALIZATION_OPTIONS,
} from "../audio/audioMix";
import {
  readSavedWanderersMuted,
  WANDERERS_MUTED_STORAGE_KEY,
  writeSavedWanderersMuted,
} from "../audio/useTheWanderersAudio";
import {
  getMusicAudioIdForRegion,
  shouldPlayMeadowAmbienceInRegion,
  THE_WANDERERS_AUDIO_IDS,
} from "../data/audio";

describe("audioMix", () => {
  test("detects peak, active RMS, and onset/end while ignoring leading silence", () => {
    const channel = new Float32Array(100);
    for (let i = 40; i < 65; i += 1) {
      channel[i] = i % 2 === 0 ? 0.5 : -0.5;
    }

    const metrics = analyzeAudioSamples([channel]);
    expect(metrics.peak).toBeCloseTo(0.5, 4);
    expect(metrics.activeRms).toBeCloseTo(0.5, 4);
    expect(metrics.onsetSample).toBe(40);
    expect(metrics.endSample).toBe(65);
  });

  test("rejects effectively silent dud clips so callers fall back to synth", () => {
    const dudPeak = dbToLinear(-44);
    const channel = new Float32Array(100).fill(dudPeak);

    const metrics = analyzeAudioSamples([channel]);
    expect(
      computeNormalizedGain(metrics, SFX_NORMALIZATION_OPTIONS),
    ).toBeNull();
  });

  test("attenuates loud clips and boosts quiet clips while honoring peak ceiling", () => {
    const loud = analyzeAudioSamples([new Float32Array(50).fill(1.0)]);
    const loudGain = computeNormalizedGain(loud, SFX_NORMALIZATION_OPTIONS);
    expect(loudGain).not.toBeNull();
    expect(linearToDb((loudGain ?? 0) * loud.peak)).toBeLessThanOrEqual(-1.99);

    const quiet = analyzeAudioSamples([
      new Float32Array(50).fill(dbToLinear(-28)),
    ]);
    const quietGain = computeNormalizedGain(quiet, SFX_NORMALIZATION_OPTIONS);
    expect(quietGain).not.toBeNull();
    expect(linearToDb((quietGain ?? 0) * quiet.activeRms)).toBeCloseTo(-16, 1);
  });

  test("routes each radial biome section to its dedicated music track and gates meadow ambience", () => {
    expect(getMusicAudioIdForRegion("Origin Clearing")).toBe(
      THE_WANDERERS_AUDIO_IDS.musicSanctuary,
    );
    expect(getMusicAudioIdForRegion("Haven Town Square")).toBe(
      THE_WANDERERS_AUDIO_IDS.musicSanctuary,
    );
    expect(getMusicAudioIdForRegion("Ember Caldera")).toBe(
      THE_WANDERERS_AUDIO_IDS.musicFire,
    );
    expect(getMusicAudioIdForRegion("Frostspire Reach")).toBe(
      THE_WANDERERS_AUDIO_IDS.musicFrost,
    );
    expect(getMusicAudioIdForRegion("Mossroot Hollow")).toBe(
      THE_WANDERERS_AUDIO_IDS.musicEarth,
    );

    expect(shouldPlayMeadowAmbienceInRegion("Origin Clearing")).toBe(true);
    expect(shouldPlayMeadowAmbienceInRegion("Mossroot Hollow")).toBe(true);
    expect(shouldPlayMeadowAmbienceInRegion("Ember Caldera")).toBe(false);
    expect(shouldPlayMeadowAmbienceInRegion("Frostspire Reach")).toBe(false);
  });

  test("persists and restores muted audio preference cleanly across reloads", () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
    };

    expect(readSavedWanderersMuted(storage)).toBe(false);
    writeSavedWanderersMuted(true, storage);
    expect(store.get(WANDERERS_MUTED_STORAGE_KEY)).toBe("true");
    expect(readSavedWanderersMuted(storage)).toBe(true);

    writeSavedWanderersMuted(false, storage);
    expect(readSavedWanderersMuted(storage)).toBe(false);

    // Safe fallback when storage throws or is unavailable
    expect(
      readSavedWanderersMuted({
        getItem: () => {
          throw new Error("denied");
        },
      }),
    ).toBe(false);
    expect(readSavedWanderersMuted(null)).toBe(false);
  });
});
