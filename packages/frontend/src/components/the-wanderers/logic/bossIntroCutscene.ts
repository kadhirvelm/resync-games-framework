import type { EnemyInstance, GameplayState } from "./gameplayTypes";
import type { GridPoint } from "./wandererSimulation";

/** Total authoritative duration of a boss arena entrance cutscene (pan-in + roar + pan-out). */
export const BOSS_INTRO_CUTSCENE_SECONDS = 2.65;

/** Normalized fraction (`0..1`) spent panning the camera from the player to the boss. */
export const BOSS_INTRO_PAN_IN_END = 0.2;

/** Normalized fraction (`0..1`) when the roar finishes and the camera starts returning. */
export const BOSS_INTRO_PAN_OUT_START = 0.78;

/** Extra distance outside a boss's arena radius that still pulls nearby co-op allies into the cutscene. */
export const BOSS_INTRO_VIEWER_MARGIN = 5;

/** Default viewer radius when a boss does not define an explicit `bossZoneRadius`. */
const DEFAULT_BOSS_INTRO_VIEWER_RADIUS = 18;

/** Peak camera zoom multiplier during the boss focus hold. */
const BOSS_INTRO_PEAK_ZOOM = 1.32;

/** Native playback span (ms) of a boss's 6-frame `intro-strip.png` roar clip. */
const BOSS_INTRO_ROAR_CLIP_MS = 1550;

/** Normalized start/end of the roar shockwave & shake burst. */
const BOSS_INTRO_ROAR_START = 0.22;
const BOSS_INTRO_ROAR_END = 0.7;

/** Computed per-frame snapshot driving the boss intro camera, title overlay, and roar timing. */
export interface BossIntroCutsceneState {
  accentColor: string;
  bossId: string;
  bossPosition: GridPoint;
  /** `0` = centered on player, `1` = centered on boss. */
  cameraBlend: number;
  isRoaring: boolean;
  /** `0..1` slide/opacity factor for top & bottom cinema bars. */
  letterboxProgress: number;
  name: string;
  progress: number;
  remainingSeconds: number;
  /** Milliseconds into the boss's `intro` strip (holds frame 0 during pan-in). */
  roarElapsedMs: number;
  /** Decaying roar screen-shake intensity in CSS pixels. */
  roarShakeIntensity: number;
  /** `0..1` normalized roar progress while `isRoaring` is true. */
  roarShockwaveProgress: number;
  subtitle: string;
  titleOpacity: number;
  titleScale: number;
  zoomMultiplier: number;
}

/** Clamps `value` to `[min, max]`. */
function clampRange(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** Cubic smoothstep easing curve over `[0, 1]`. */
function easeInOutCubic(t: number): number {
  const x = clampRange(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
}

/** Fast-out cubic easing for bold title slam entrances. */
function easeOutCubic(t: number): number {
  const x = clampRange(t, 0, 1);
  return 1 - (1 - x) ** 3;
}

/**
 * Finds the awakened boss whose intro cutscene should currently take over the
 * local player's camera and controls. Only players near the boss's arena are
 * pulled in so distant co-op teammates stay uninterrupted.
 * @param gameplay - Current gameplay state
 * @param playerPos - Local player world position
 * @returns Active intro boss, or `null` when no cutscene applies locally
 */
export function findActiveBossIntro(
  gameplay: Pick<GameplayState, "enemies">,
  playerPos: GridPoint,
): EnemyInstance | null {
  for (const enemy of gameplay.enemies) {
    if (!enemy.isBoss || !enemy.bossActivated || enemy.health <= 0) continue;
    if ((enemy.bossRevealSeconds ?? 0) <= 0) continue;
    const anchor = enemy.homePoint ?? enemy.position;
    const maxDist =
      (enemy.bossZoneRadius ?? DEFAULT_BOSS_INTRO_VIEWER_RADIUS) +
      BOSS_INTRO_VIEWER_MARGIN;
    const dist = Math.hypot(playerPos.x - anchor.x, playerPos.y - anchor.y);
    if (dist <= maxDist) {
      return enemy;
    }
  }
  return null;
}

/**
 * Computes the camera pan, zoom, letterbox, title slam, and roar timing for a
 * boss currently playing its entrance cutscene.
 * @param boss - Awakened boss with `bossRevealSeconds > 0`
 * @param totalDurationSeconds - Total cutscene duration (defaults to {@link BOSS_INTRO_CUTSCENE_SECONDS})
 * @returns Pure animation snapshot for both the canvas renderer and React HUD
 */
export function computeBossIntroCutsceneState(
  boss: Pick<
    EnemyInstance,
    "bossConstruct" | "bossRevealSeconds" | "id" | "name" | "position"
  >,
  totalDurationSeconds = BOSS_INTRO_CUTSCENE_SECONDS,
): BossIntroCutsceneState {
  const safeDuration = Math.max(0.1, totalDurationSeconds);
  const remainingSeconds = clampRange(
    boss.bossRevealSeconds ?? 0,
    0,
    safeDuration,
  );
  const progress = clampRange(1 - remainingSeconds / safeDuration, 0, 1);

  let cameraBlend = 1;
  if (progress < BOSS_INTRO_PAN_IN_END) {
    cameraBlend = easeInOutCubic(progress / BOSS_INTRO_PAN_IN_END);
  } else if (progress > BOSS_INTRO_PAN_OUT_START) {
    cameraBlend =
      1 -
      easeInOutCubic(
        (progress - BOSS_INTRO_PAN_OUT_START) / (1 - BOSS_INTRO_PAN_OUT_START),
      );
  }

  let letterboxProgress = 1;
  if (progress < 0.14) {
    letterboxProgress = easeOutCubic(progress / 0.14);
  } else if (progress > 0.84) {
    letterboxProgress = 1 - easeInOutCubic((progress - 0.84) / 0.16);
  }

  let titleOpacity = 0;
  let titleScale = 1;
  if (progress >= 0.16 && progress <= 0.84) {
    if (progress < 0.28) {
      const enter = easeOutCubic((progress - 0.16) / 0.12);
      titleOpacity = enter;
      titleScale = 1.24 - 0.24 * enter;
    } else if (progress > 0.72) {
      const exit = easeInOutCubic((progress - 0.72) / 0.12);
      titleOpacity = 1 - exit;
      titleScale = 1 - 0.04 * exit;
    } else {
      titleOpacity = 1;
      titleScale = 1;
    }
  }

  const isRoaring =
    progress >= BOSS_INTRO_ROAR_START && progress <= BOSS_INTRO_ROAR_END;
  const roarShockwaveProgress = clampRange(
    (progress - BOSS_INTRO_ROAR_START) /
      (BOSS_INTRO_ROAR_END - BOSS_INTRO_ROAR_START),
    0,
    1,
  );

  // Start the `intro-strip.png` roar right as the camera arrives on the boss.
  const roarWindowSpan = BOSS_INTRO_PAN_OUT_START - BOSS_INTRO_PAN_IN_END;
  const roarWindowProgress = clampRange(
    (progress - BOSS_INTRO_PAN_IN_END) / Math.max(0.01, roarWindowSpan),
    0,
    1,
  );
  const roarElapsedMs = roarWindowProgress * BOSS_INTRO_ROAR_CLIP_MS;

  // Sharp initial roar jolt that peaks fast as the jaws snap open, then rumbles down smoothly.
  const roarAttack = Math.min(1, roarShockwaveProgress / 0.14);
  const roarDecay = (1 - roarShockwaveProgress) ** 0.7;
  const roarShakeIntensity = isRoaring
    ? Math.max(0, roarAttack * roarDecay * 12)
    : 0;

  return {
    accentColor: boss.bossConstruct?.accentColor ?? "#f59e0b",
    bossId: boss.id,
    bossPosition: { ...boss.position },
    cameraBlend,
    isRoaring,
    letterboxProgress,
    name: boss.name,
    progress,
    remainingSeconds,
    roarElapsedMs,
    roarShakeIntensity,
    roarShockwaveProgress,
    subtitle: boss.bossConstruct?.subtitle ?? "Boss Encounter",
    titleOpacity,
    titleScale,
    zoomMultiplier: 1 + (BOSS_INTRO_PEAK_ZOOM - 1) * cameraBlend,
  };
}

/**
 * Linearly blends between the player's camera focus and the boss's position.
 * @param playerPos - Local player world position
 * @param bossPos - Target boss world position
 * @param cameraBlend - Blend ratio (`0` = player, `1` = boss)
 * @returns Blended world focus point
 */
export function blendCutsceneCameraTarget(
  playerPos: GridPoint,
  bossPos: GridPoint,
  cameraBlend: number,
): GridPoint {
  const t = clampRange(cameraBlend, 0, 1);
  return {
    x: playerPos.x + (bossPos.x - playerPos.x) * t,
    y: playerPos.y + (bossPos.y - playerPos.y) * t,
  };
}
