import { describe, expect, test } from "bun:test";
import {
  analyzeAudioSamples,
  computeNormalizedGain,
  dbToLinear,
  linearToDb,
  SFX_NORMALIZATION_OPTIONS,
} from "../audio/audioMix";
import {
  clampWanderersVolume,
  readSavedWanderersMuted,
  readSavedWanderersVolume,
  WANDERERS_MUSIC_VOLUME_STORAGE_KEY,
  WANDERERS_MUTED_STORAGE_KEY,
  WANDERERS_SFX_VOLUME_STORAGE_KEY,
  writeSavedWanderersMuted,
  writeSavedWanderersVolume,
} from "../audio/useTheWanderersAudio";
import {
  getMusicAudioIdForRegion,
  resolveWeaponAttackSound,
  shouldPlayMeadowAmbienceInRegion,
  THE_WANDERERS_AUDIO_IDS,
  THE_WANDERERS_AUDIO_SPECS,
  theWanderersAudioTag,
  WEAPON_SOUNDS,
} from "../data/audio";
import {
  createBossSignatureSlot,
  createInitialBossRuntime,
  createMossrootGolemBossConstruct,
  executeBossAttackSlot,
  projectBossPhaseToEnemyConstruct,
  stepBossEncounter,
} from "../logic/bossLab";
import { createInitialBehaviorRuntime } from "../logic/enemyLab/runtime";
import { createInitialGameplayState } from "../logic/gameplayLoop";
import {
  compileWeaponToAbility,
  grantWeaponToArsenal,
  WEAPON_BASE_LIST,
} from "../logic/weaponGems";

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

  test("registers tagged Blueprint Workshop specs for every Mossroot Golem roar & attack clip", () => {
    const golemIds = [
      THE_WANDERERS_AUDIO_IDS.golemRoar,
      THE_WANDERERS_AUDIO_IDS.golemLeap,
      THE_WANDERERS_AUDIO_IDS.golemSlam,
      THE_WANDERERS_AUDIO_IDS.golemDonutRing,
      THE_WANDERERS_AUDIO_IDS.golemDash,
      THE_WANDERERS_AUDIO_IDS.golemFissure,
    ];
    for (const id of golemIds) {
      const spec = THE_WANDERERS_AUDIO_SPECS.find((entry) => entry.id === id);
      expect(spec).toBeDefined();
      expect(spec?.loop).toBe(false);
      expect(spec?.role).toBe("effect");
      expect(spec?.prompt.startsWith(theWanderersAudioTag(id))).toBe(true);
    }
  });

  test("emits boss audio events for Mossroot Golem roar and every attack beat", () => {
    const boss = createMossrootGolemBossConstruct();
    boss.warnBeforeRoar = true;
    const baseEnemy = projectBossPhaseToEnemyConstruct(boss, 0);
    const makeBehavior = () => createInitialBehaviorRuntime(baseEnemy, 1);
    const nextIdRef = { value: 1 };
    const noopResolve = (pt: { x: number; y: number }) => pt;

    // 1. Leap slam: takeoff emits boss-leap, landing emits boss-slam
    const leapExec = executeBossAttackSlot(
      boss,
      createBossSignatureSlot("leap-slam"),
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      nextIdRef,
      0,
    );
    expect(leapExec.events).toEqual(["boss-leap"]);
    const leapLand = stepBossEncounter({
      attackCooldownSeconds: 0,
      behaviorState: makeBehavior(),
      boss,
      bossPos: { x: 0, y: 0 },
      bossRuntime: {
        ...createInitialBossRuntime(),
        activeMechanic: leapExec.activeMechanic,
      },
      dt: 0.8,
      facing: 1,
      health: boss.stats.maxHealth,
      homePoint: { x: 0, y: 0 },
      livingEnemyIds: new Set<string>(),
      maxHealth: boss.stats.maxHealth,
      nextIdRef,
      patrolPhase: 0,
      playerPos: { x: 4, y: 0 },
      resolveCollision: noopResolve,
      speedMult: 1,
      stunRemainingSeconds: 0,
      telegraphRemainingSeconds: 0,
      telegraphTarget: null,
    });
    expect(leapLand.events).toContain("boss-slam");

    // 2. Colossal Root Slam (non-signature melee draft slot) emits boss-slam
    const slamSlot = boss.phases[0]?.attackSlots.find((s) => !s.bossSignature);
    expect(slamSlot).toBeDefined();
    if (slamSlot) {
      expect(
        executeBossAttackSlot(
          boss,
          slamSlot,
          { x: 0, y: 0 },
          { x: 2, y: 0 },
          nextIdRef,
          0,
        ).events,
      ).toEqual(["boss-slam"]);
    }

    // 3. Donut ring emits boss-donut-ring on burst
    const donutExec = executeBossAttackSlot(
      boss,
      createBossSignatureSlot("donut-ring"),
      { x: 0, y: 0 },
      { x: 3, y: 0 },
      nextIdRef,
      0,
    );
    const donutBurst = stepBossEncounter({
      attackCooldownSeconds: 0,
      behaviorState: makeBehavior(),
      boss,
      bossPos: { x: 0, y: 0 },
      bossRuntime: {
        ...createInitialBossRuntime(),
        activeMechanic: donutExec.activeMechanic,
      },
      dt: 0.7,
      facing: 1,
      health: boss.stats.maxHealth,
      homePoint: { x: 0, y: 0 },
      livingEnemyIds: new Set<string>(),
      maxHealth: boss.stats.maxHealth,
      nextIdRef,
      patrolPhase: 0,
      playerPos: { x: 3, y: 0 },
      resolveCollision: noopResolve,
      speedMult: 1,
      stunRemainingSeconds: 0,
      telegraphRemainingSeconds: 0,
      telegraphTarget: null,
    });
    expect(donutBurst.events).toContain("boss-donut-ring");

    // 4. Fissure lines emits boss-fissure on each eruption batch
    const fissureExec = executeBossAttackSlot(
      boss,
      createBossSignatureSlot("fissure-lines"),
      { x: 0, y: 0 },
      { x: 5, y: 0 },
      nextIdRef,
      0,
    );
    const fissureBurst = stepBossEncounter({
      attackCooldownSeconds: 0,
      behaviorState: makeBehavior(),
      boss,
      bossPos: { x: 0, y: 0 },
      bossRuntime: {
        ...createInitialBossRuntime(),
        activeMechanic: fissureExec.activeMechanic,
      },
      dt: 0.9,
      facing: 1,
      health: boss.stats.maxHealth,
      homePoint: { x: 0, y: 0 },
      livingEnemyIds: new Set<string>(),
      maxHealth: boss.stats.maxHealth,
      nextIdRef,
      patrolPhase: 0,
      playerPos: { x: 5, y: 0 },
      resolveCollision: noopResolve,
      speedMult: 1,
      stunRemainingSeconds: 0,
      telegraphRemainingSeconds: 0,
      telegraphTarget: null,
    });
    expect(
      fissureBurst.events.filter((e) => e === "boss-fissure"),
    ).toHaveLength(2);

    // 5. Triple dash chain emits boss-dash on pass 1 and subsequent passes
    const dashExec = executeBossAttackSlot(
      boss,
      createBossSignatureSlot("triple-dash-chain"),
      { x: 0, y: 0 },
      { x: 5, y: 0 },
      nextIdRef,
      0,
    );
    expect(dashExec.events).toEqual(["boss-dash"]);

    // 6. Phase transition roar emits boss-roar and delayed shockwave emits boss-slam
    const phaseShift = stepBossEncounter({
      attackCooldownSeconds: 0,
      behaviorState: makeBehavior(),
      boss,
      bossPos: { x: 0, y: 0 },
      bossRuntime: createInitialBossRuntime(),
      dt: 0.05,
      facing: 1,
      health: Math.round(boss.stats.maxHealth * 0.6),
      homePoint: { x: 0, y: 0 },
      livingEnemyIds: new Set<string>(),
      maxHealth: boss.stats.maxHealth,
      nextIdRef,
      patrolPhase: 0,
      playerPos: { x: 3, y: 0 },
      resolveCollision: noopResolve,
      speedMult: 1,
      stunRemainingSeconds: 0,
      telegraphRemainingSeconds: 0,
      telegraphTarget: null,
    });
    expect(phaseShift.events).toContain("boss-roar");
    const roarBurst = stepBossEncounter({
      attackCooldownSeconds: 0,
      behaviorState: phaseShift.behaviorState,
      boss,
      bossPos: { x: 0, y: 0 },
      bossRuntime: phaseShift.bossRuntime,
      dt: 1.2,
      facing: 1,
      health: Math.round(boss.stats.maxHealth * 0.6),
      homePoint: { x: 0, y: 0 },
      livingEnemyIds: new Set<string>(),
      maxHealth: boss.stats.maxHealth,
      nextIdRef,
      patrolPhase: 0,
      playerPos: { x: 3, y: 0 },
      resolveCollision: noopResolve,
      speedMult: 1,
      stunRemainingSeconds: 0,
      telegraphRemainingSeconds: 0,
      telegraphTarget: null,
    });
    expect(roarBurst.events).toContain("boss-slam");
  });

  test("all 32 weapons use an audible registered attack, including distinct beam identities", () => {
    const weaponSoundIds = new Set(Object.values(WEAPON_SOUNDS));
    for (const id of weaponSoundIds) {
      const spec = THE_WANDERERS_AUDIO_SPECS.find((entry) => entry.id === id);
      expect(spec?.cue).toBe("attack");
      expect(spec?.volume).toBeGreaterThanOrEqual(0.4);
      expect(spec?.volume).toBeLessThanOrEqual(0.8);
    }
    const baseGame = createInitialGameplayState();
    const seenSoundIds = new Set<string>();
    for (const weaponDef of WEAPON_BASE_LIST) {
      const { weapon } = grantWeaponToArsenal(baseGame, weaponDef.id);
      expect(weapon).toBeDefined();
      if (!weapon) continue;
      const ability = compileWeaponToAbility(weapon);
      expect(ability.powerRecipe).toBeDefined();
      if (!ability.powerRecipe) continue;
      const cue = resolveWeaponAttackSound(ability.powerRecipe, {
        weaponKey: ability.weaponKey,
      });
      expect(cue.id).toBe(WEAPON_SOUNDS[weaponDef.weaponKey]);
      seenSoundIds.add(cue.id);
      if (weaponDef.id === "ranged:machine-gun") {
        expect(cue.volumeScale).toBeLessThanOrEqual(0.7);
      }
    }
    expect(seenSoundIds.size).toBe(WEAPON_BASE_LIST.length);
    expect(seenSoundIds.size).toBe(weaponSoundIds.size);
  });

  test("clamps and persists separate BG music and SFX volume levels", () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
    };

    expect(
      readSavedWanderersVolume(WANDERERS_MUSIC_VOLUME_STORAGE_KEY, storage),
    ).toBe(1);
    expect(
      readSavedWanderersVolume(WANDERERS_SFX_VOLUME_STORAGE_KEY, storage),
    ).toBe(1);

    expect(clampWanderersVolume(-0.5)).toBe(0);
    expect(clampWanderersVolume(1.8)).toBe(1);
    expect(clampWanderersVolume(Number.NaN)).toBe(1);

    writeSavedWanderersVolume(
      WANDERERS_MUSIC_VOLUME_STORAGE_KEY,
      0.35,
      storage,
    );
    writeSavedWanderersVolume(WANDERERS_SFX_VOLUME_STORAGE_KEY, 0.8, storage);

    expect(
      readSavedWanderersVolume(WANDERERS_MUSIC_VOLUME_STORAGE_KEY, storage),
    ).toBeCloseTo(0.35, 4);
    expect(
      readSavedWanderersVolume(WANDERERS_SFX_VOLUME_STORAGE_KEY, storage),
    ).toBeCloseTo(0.8, 4);

    store.set(WANDERERS_MUSIC_VOLUME_STORAGE_KEY, "invalid");
    expect(
      readSavedWanderersVolume(WANDERERS_MUSIC_VOLUME_STORAGE_KEY, storage),
    ).toBe(1);
  });
});
