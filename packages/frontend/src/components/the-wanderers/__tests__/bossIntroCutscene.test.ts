import { describe, expect, test } from "bun:test";
import {
  BOSS_INTRO_CUTSCENE_SECONDS,
  blendCutsceneCameraTarget,
  computeBossIntroCutsceneState,
  findActiveBossIntro,
} from "../logic/bossIntroCutscene";
import {
  BOSS_REVEAL_DURATION_SECONDS,
  createInitialGameplayState,
  stepGameplayLoop,
} from "../logic/gameplayLoop";
import type { EnemyInstance } from "../logic/gameplayTypes";

function makeBoss(overrides: Partial<EnemyInstance> = {}): EnemyInstance {
  const base = createInitialGameplayState();
  const existing = base.enemies.find((e) => e.isBoss);
  if (!existing) throw new Error("Expected at least one boss in initial state");
  return {
    ...existing,
    bossActivated: true,
    bossRevealSeconds: BOSS_INTRO_CUTSCENE_SECONDS,
    bossZoneRadius: 10.2,
    homePoint: { x: -84, y: 0 },
    position: { x: -84, y: 0 },
    ...overrides,
  };
}

describe("boss intro cutscene", () => {
  test("BOSS_REVEAL_DURATION_SECONDS matches the full cutscene timeline", () => {
    expect(BOSS_REVEAL_DURATION_SECONDS).toBe(BOSS_INTRO_CUTSCENE_SECONDS);
  });

  test("findActiveBossIntro pulls in nearby players and skips distant co-op allies", () => {
    const boss = makeBoss();
    expect(findActiveBossIntro({ enemies: [boss] }, { x: -92, y: 0 })?.id).toBe(
      boss.id,
    );
    expect(
      findActiveBossIntro({ enemies: [boss] }, { x: -120, y: 0 }),
    ).toBeNull();
    expect(
      findActiveBossIntro(
        { enemies: [{ ...boss, bossActivated: false }] },
        { x: -84, y: 0 },
      ),
    ).toBeNull();
    expect(
      findActiveBossIntro(
        { enemies: [{ ...boss, bossRevealSeconds: 0 }] },
        { x: -84, y: 0 },
      ),
    ).toBeNull();
    expect(
      findActiveBossIntro(
        { enemies: [{ ...boss, health: 0 }] },
        { x: -84, y: 0 },
      ),
    ).toBeNull();
  });

  test("camera pans to boss, holds title & roar, then pans smoothly back to player", () => {
    const boss = makeBoss();

    const start = computeBossIntroCutsceneState({
      ...boss,
      bossRevealSeconds: BOSS_INTRO_CUTSCENE_SECONDS,
    });
    expect(start.cameraBlend).toBeCloseTo(0, 4);
    expect(start.zoomMultiplier).toBeCloseTo(1, 4);
    expect(start.roarElapsedMs).toBe(0);
    expect(start.isRoaring).toBe(false);
    expect(start.titleOpacity).toBe(0);

    const midRoar = computeBossIntroCutsceneState({
      ...boss,
      bossRevealSeconds: BOSS_INTRO_CUTSCENE_SECONDS * 0.55,
    });
    expect(midRoar.cameraBlend).toBeCloseTo(1, 4);
    expect(midRoar.zoomMultiplier).toBeGreaterThan(1.25);
    expect(midRoar.isRoaring).toBe(true);
    expect(midRoar.roarShakeIntensity).toBeGreaterThan(0);
    expect(midRoar.roarElapsedMs).toBeGreaterThan(0);
    expect(midRoar.titleOpacity).toBe(1);
    expect(midRoar.titleScale).toBeCloseTo(1, 3);

    const end = computeBossIntroCutsceneState({
      ...boss,
      bossRevealSeconds: 0,
    });
    expect(end.cameraBlend).toBeCloseTo(0, 4);
    expect(end.zoomMultiplier).toBeCloseTo(1, 4);
    expect(end.letterboxProgress).toBeCloseTo(0, 4);
    expect(end.titleOpacity).toBe(0);
    expect(end.isRoaring).toBe(false);
  });

  test("blendCutsceneCameraTarget interpolates and clamps cleanly", () => {
    expect(
      blendCutsceneCameraTarget({ x: -10, y: 2 }, { x: 10, y: 6 }, 0.5),
    ).toEqual({ x: 0, y: 4 });
    expect(
      blendCutsceneCameraTarget({ x: -10, y: 2 }, { x: 10, y: 6 }, 2),
    ).toEqual({ x: 10, y: 6 });
    expect(
      blendCutsceneCameraTarget({ x: -10, y: 2 }, { x: 10, y: 6 }, -1),
    ).toEqual({ x: -10, y: 2 });
  });

  test("stepGameplayLoop protects players from damage while locked in boss intro cutscene", () => {
    const initial = createInitialGameplayState();
    const boss = makeBoss();
    const stateWithIntro = {
      ...initial,
      enemies: [boss],
      projectiles: [
        {
          color: "#ef4444",
          damage: 99,
          id: "test-stray-shot",
          position: { x: -86, y: 0 },
          radius: 1.5,
          remainingSeconds: 2,
          velocity: { x: 0, y: 0 },
        },
      ],
    };
    const res = stepGameplayLoop(stateWithIntro, { x: -86, y: 0 }, false, 0.05);
    expect(res.playerDamageTaken).toBe(0);
    expect(res.playerPositionOverride).toBeUndefined();
  });
});
