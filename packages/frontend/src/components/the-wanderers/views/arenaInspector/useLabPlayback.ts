"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  buildBeamChargeVisualCue,
  getBeamPreviewTiming,
  getBeamSpecFromRecipe,
} from "../../logic/beamSkills";
import type { GameplayState } from "../../logic/gameplayLoop";
import { getConstructPreviewDurationSeconds } from "../../logic/spatialFields";
import "../../logic/powerLab/registry";
import {
  type ArenaDisplayFlags,
  type ArenaPlaybackSpeed,
  ArenaScenarioDriver,
  createDefaultArenaOptions,
} from "../../logic/powerLab/arena";
import { computePowerMetricsSummary } from "../../logic/powerLab/metrics";
import type {
  ArenaScenarioConfig,
  PowerMetricsSummary,
  PowerRecipe,
  WanderersDomainEvent,
} from "../../logic/powerLab/types";
import { STUDY_FPS } from "../../logic/powerStudy";
import type { ArenaInspectorExtendedProps } from "./types";

/** Manual combat/movement actions dispatched from the Arena preview strip. */
export type LabManualAction = "cast" | "move-left" | "move-right" | "step";

/** Shared playback props spread onto `PowerStudy` alongside `draft` and active `scenario`. */
export interface LabPlaybackStudyProps {
  controlledFrame: number;
  displayFlags: ArenaDisplayFlags;
  isPaused: boolean;
  onAdvanceFrame: () => void;
  onManualAction: (action: LabManualAction) => void;
  onPauseToggle: (paused: boolean) => void;
  onSeekFrame: (frameIndex: number) => void;
  playbackSpeed: ArenaPlaybackSpeed;
  recipe: PowerRecipe;
  scenario: ArenaScenarioConfig;
  scenarioContact: number;
  scenarioDetail: string;
  scenarioDriver: ArenaScenarioDriver;
  scenarioFrames: readonly GameplayState[];
}

/** Shared playback & diagnostics props spread onto `ArenaInspectorPanel`. */
export type LabPlaybackInspectorProps = Omit<
  ArenaInspectorExtendedProps,
  "onScenarioChange"
>;

/** Return bundle produced by `useLabPlayback(recipe, scenario)`. */
export interface UseLabPlaybackResult {
  inspectorProps: LabPlaybackInspectorProps;
  studyProps: LabPlaybackStudyProps;
}

interface LabPlaybackSession {
  contact: number;
  detail: string;
  driver: ArenaScenarioDriver;
  events: WanderersDomainEvent[];
  frames: GameplayState[];
  metrics: PowerMetricsSummary;
  peakEntities: number;
}

const DEFAULT_DISPLAY_FLAGS: ArenaDisplayFlags = {
  manualControl: false,
  showHitboxes: false,
  showPaths: false,
};

function countActiveEntities(frame: GameplayState): number {
  return (
    frame.enemies.length +
    frame.playerProjectiles.length +
    frame.projectiles.length +
    frame.companions.length +
    (frame.powerLab?.spatialEntities.length ?? 0)
  );
}

function findContactFrame(frames: readonly GameplayState[]): number {
  return frames.findIndex(
    (frame) =>
      frame.enemies.some((enemy) => enemy.hitFlashSeconds > 0) ||
      frame.dyingEnemies.length > 0,
  );
}

function buildMetricsForFrames(
  frames: readonly GameplayState[],
  events: readonly WanderersDomainEvent[],
  recipe: PowerRecipe,
  scenario: ArenaScenarioConfig,
  peakEntities: number,
): PowerMetricsSummary {
  const baseline = frames[0];
  const windowSeconds = Math.max(0, (frames.length - 1) / STUDY_FPS);
  return computePowerMetricsSummary({
    events,
    gameplay: baseline,
    observationWindowSeconds: Number(windowSeconds.toFixed(3)),
    observedPeakEntities: peakEntities,
    recipe,
    seed: scenario.seed,
    targetCount: baseline?.enemies.length ?? scenario.targetCount,
  });
}

function buildScenarioDetail(scenario: ArenaScenarioConfig): string {
  return `Arena: ${scenario.presetId} (seed ${scenario.seed})`;
}

function buildSessionFromDriver(
  recipe: PowerRecipe,
  scenario: ArenaScenarioConfig,
  driver: ArenaScenarioDriver,
  frames: GameplayState[],
): LabPlaybackSession {
  let peakEntities = 0;
  for (const frame of frames) {
    peakEntities = Math.max(peakEntities, countActiveEntities(frame));
  }
  const events = driver.getAllRecordedEvents();
  const metrics = buildMetricsForFrames(
    frames,
    events,
    recipe,
    scenario,
    peakEntities,
  );
  return {
    contact: findContactFrame(frames),
    detail: buildScenarioDetail(scenario),
    driver,
    events,
    frames,
    metrics,
    peakEntities,
  };
}

function withBeamChargeOverlay(
  baseFrame: GameplayState,
  recipe: PowerRecipe,
  chargeRatio: number,
): GameplayState {
  const spec = getBeamSpecFromRecipe(recipe);
  const chargeCue = buildBeamChargeVisualCue(
    baseFrame.studyPosition ?? { x: 0, y: 0 },
    { x: 1, y: 0 },
    spec,
    chargeRatio,
    recipe.presentation.accentColor,
  );
  const existingLab = baseFrame.powerLab;
  if (!existingLab) return baseFrame;
  return {
    ...baseFrame,
    powerLab: {
      ...existingLab,
      visualCues: [
        ...existingLab.visualCues.filter((c) => c.kind !== "beam-charge"),
        { ...chargeCue, id: "preview-beam-charge" },
      ],
    },
  };
}

function recordRecipeFrames(
  driver: ArenaScenarioDriver,
  recipe: PowerRecipe,
  initialFrame: GameplayState,
): GameplayState[] {
  const frames: GameplayState[] = [initialFrame];
  if (recipe.delivery !== "beam") {
    const hasRewind = recipe.nodes.some(
      (n) => n.featureId === "movement:rewind",
    );
    const hasDashClone = recipe.nodes.some(
      (n) => n.featureId === "movement:dash-clone",
    );
    const durationSeconds =
      recipe.delivery === "construct"
        ? getConstructPreviewDurationSeconds(recipe)
        : hasDashClone
          ? 2.8
          : 2;
    const totalTicks = Math.max(
      STUDY_FPS * (recipe.tags.includes("combo-weapon") ? 4 : 2),
      Math.ceil(durationSeconds * STUDY_FPS),
    );
    let tick = 1;
    // Pre-walk forward briefly for Rewind so the time-sampled history buffer has real travel to rewind!
    if (hasRewind) {
      const preWalkTicks = 12;
      for (let w = 0; w < preWalkTicks; w += 1) {
        driver.step([
          {
            actorId: "player",
            clientTick: tick,
            moveInput: { x: 1, y: 0 },
            seq: 9000 + w,
            walkSlow: false,
          },
        ]);
        frames.push(driver.getFrameView().gameplay);
        tick += 1;
      }
    }
    driver.repeatCast(recipe);
    frames.push(driver.getFrameView().gameplay);
    tick += 1;
    for (; tick <= totalTicks; tick += 1) {
      driver.step();
      frames.push(driver.getFrameView().gameplay);
    }
    return frames;
  }

  const timing = getBeamPreviewTiming(recipe);
  const chargeTicks = Math.max(0, Math.round(timing.chargeSeconds * STUDY_FPS));
  const baseFrame = initialFrame;
  if (chargeTicks > 0) {
    // Show smooth 0 -> 100% charging buildup frames before unleashing the charged beam.
    for (let i = 1; i <= chargeTicks; i += 1) {
      const ratio = i / chargeTicks;
      frames.push(withBeamChargeOverlay(baseFrame, recipe, ratio));
    }
  }
  const activeTicks = Math.ceil(
    (timing.activeSeconds + timing.tailSeconds) * STUDY_FPS,
  );
  driver.repeatCast(recipe, { chargeRatio: timing.chargeRatioOnRelease });
  frames.push(driver.getFrameView().gameplay);
  for (let tick = 1; tick < activeTicks; tick += 1) {
    driver.step();
    frames.push(driver.getFrameView().gameplay);
  }
  return frames;
}

function createInitialSession(
  recipe: PowerRecipe,
  scenario: ArenaScenarioConfig,
  display: ArenaDisplayFlags,
  playbackSpeed: ArenaPlaybackSpeed,
): LabPlaybackSession {
  const options = createDefaultArenaOptions(scenario.presetId, {
    ...scenario,
    display,
    repeatCastRecipe: recipe,
  });
  const driver = new ArenaScenarioDriver(options);
  driver.setPlaybackSpeed(playbackSpeed);
  driver.pause();

  const frames = recordRecipeFrames(
    driver,
    recipe,
    driver.getFrameView().gameplay,
  );
  // Start cursor cleanly at tick 0 so timeline/scrubber/preview align.
  driver.seek(0);

  return buildSessionFromDriver(recipe, scenario, driver, frames);
}

function appendOrBranchFrame(
  prevFrames: readonly GameplayState[],
  tick: number,
  nextGameplay: GameplayState,
): GameplayState[] {
  if (tick <= 0) {
    return [nextGameplay];
  }
  if (tick < prevFrames.length) {
    return [...prevFrames.slice(0, tick), nextGameplay];
  }
  return [...prevFrames, nextGameplay];
}

/**
 * Shared deterministic Arena playback hook backing both `PowerStudy` and
 * `ArenaInspectorPanel`. Owns exactly ONE `ArenaScenarioDriver` and ONE
 * visibility-aware playback clock so frames, domain events, metrics, display
 * toggles, manual actions, and transport controls always stay in lockstep.
 *
 * Usage in `AdminDebugDrawer`:
 * ```tsx
 * const lab = useLabPlayback(activeRecipe, arenaScenario);
 * <ArenaInspectorPanel {...lab.inspectorProps} onScenarioChange={setArenaScenario} />
 * <PowerStudy draft={draft} key={branch} {...lab.studyProps} scenario={isArenaStep ? arenaScenario : undefined} />
 * ```
 *
 * @param recipe - Active `PowerRecipe`
 * @param scenario - Active `ArenaScenarioConfig`
 * @returns `{ studyProps, inspectorProps }` ready to spread onto `PowerStudy` and `ArenaInspectorPanel`
 */
export function useLabPlayback(
  recipe: PowerRecipe,
  scenario: ArenaScenarioConfig,
): UseLabPlaybackResult {
  const [displayFlags, setDisplayFlags] = useState<ArenaDisplayFlags>(
    DEFAULT_DISPLAY_FLAGS,
  );
  const [playbackSpeed, setPlaybackSpeed] = useState<ArenaPlaybackSpeed>(1);
  const [isPaused, setIsPaused] = useState(true);
  const [currentFrame, setCurrentFrame] = useState(0);

  // Serialize inputs so referentially new identical objects do not reset playback state.
  const rebuildKey = useMemo(
    () => `${JSON.stringify(recipe)}::${JSON.stringify(scenario)}`,
    [recipe, scenario],
  );
  const recipeRef = useRef(recipe);
  const scenarioRef = useRef(scenario);
  const displayFlagsRef = useRef(displayFlags);
  const playbackSpeedRef = useRef(playbackSpeed);
  const manualSeqRef = useRef(10_000);
  recipeRef.current = recipe;
  scenarioRef.current = scenario;
  displayFlagsRef.current = displayFlags;
  playbackSpeedRef.current = playbackSpeed;

  const [session, setSession] = useState<LabPlaybackSession>(() =>
    createInitialSession(recipe, scenario, displayFlags, playbackSpeed),
  );
  const lastRebuildKeyRef = useRef(rebuildKey);
  const sessionRef = useRef(session);
  sessionRef.current = session;

  const currentFrameRef = useRef(currentFrame);
  currentFrameRef.current = currentFrame;

  // Rebuild the shared driver whenever recipe or scenario contents change.
  useEffect(() => {
    if (lastRebuildKeyRef.current === rebuildKey) return;
    lastRebuildKeyRef.current = rebuildKey;
    sessionRef.current.driver.stop();
    const nextSession = createInitialSession(
      recipeRef.current,
      scenarioRef.current,
      displayFlagsRef.current,
      playbackSpeedRef.current,
    );
    setSession(nextSession);
    setCurrentFrame(0);
    setIsPaused(true);
  }, [rebuildKey]);

  // Stop active driver on unmount so no work leaks after drawer close.
  useEffect(() => {
    return () => {
      sessionRef.current.driver.stop();
    };
  }, []);

  // Sync visibility changes cleanly without creating any timers in views/arenaInspector.
  // The single playback timer lives in `PowerStudy.tsx` and calls `onAdvanceFrame()`.
  useEffect(() => {
    const activeDriver = session.driver;

    const handleVisibility = () => {
      const hidden = typeof document !== "undefined" && document.hidden;
      activeDriver.setVisible(!hidden);
      if (hidden) {
        activeDriver.pause();
        setIsPaused(true);
      }
    };

    if (typeof document !== "undefined") {
      activeDriver.setVisible(!document.hidden);
      document.addEventListener("visibilitychange", handleVisibility);
    }

    if (isPaused || session.frames.length <= 1) {
      activeDriver.pause();
    } else {
      activeDriver.resume();
    }

    return () => {
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", handleVisibility);
      }
    };
  }, [isPaused, session.driver, session.frames.length]);

  const handleAdvanceFrame = useCallback(() => {
    if (typeof document !== "undefined" && document.hidden) return;
    const active = sessionRef.current;
    const totalFrames = active.frames.length;
    if (totalFrames <= 1) return;
    const next = (currentFrameRef.current + 1) % totalFrames;
    active.driver.seek(next);
    currentFrameRef.current = next;
    setCurrentFrame(next);
  }, []);

  const handleSeekFrame = useCallback((frameIndex: number) => {
    const active = sessionRef.current;
    const maxIndex = Math.max(0, active.frames.length - 1);
    const clamped = Math.max(0, Math.min(maxIndex, Math.floor(frameIndex)));
    active.driver.pause();
    active.driver.seek(clamped);
    setIsPaused(true);
    currentFrameRef.current = clamped;
    setCurrentFrame(clamped);
  }, []);

  const handlePauseToggle = useCallback((paused: boolean) => {
    const active = sessionRef.current;
    if (paused) {
      active.driver.pause();
    } else {
      active.driver.resume();
    }
    setIsPaused(paused);
  }, []);

  const handlePlaybackSpeedChange = useCallback((speed: ArenaPlaybackSpeed) => {
    sessionRef.current.driver.setPlaybackSpeed(speed);
    setPlaybackSpeed(speed);
  }, []);

  const handleDisplayFlagsChange = useCallback((next: ArenaDisplayFlags) => {
    sessionRef.current.driver.setDisplayFlags(next);
    setDisplayFlags(next);
  }, []);

  const handleReset = useCallback(() => {
    const active = sessionRef.current;
    const options = createDefaultArenaOptions(scenarioRef.current.presetId, {
      ...scenarioRef.current,
      display: displayFlagsRef.current,
      repeatCastRecipe: recipeRef.current,
    });
    const resetView = active.driver.reset(options);
    active.driver.setPlaybackSpeed(playbackSpeedRef.current);
    active.driver.pause();
    const nextSession = buildSessionFromDriver(
      recipeRef.current,
      scenarioRef.current,
      active.driver,
      [resetView.gameplay],
    );
    setSession(nextSession);
    setIsPaused(true);
    currentFrameRef.current = 0;
    setCurrentFrame(0);
  }, []);

  const commitDriverMutation = useCallback(
    (
      nextView: ReturnType<ArenaScenarioDriver["getFrameView"]>,
      replaceAtTick = false,
    ) => {
      const active = sessionRef.current;
      active.driver.pause();
      const nextFrames = replaceAtTick
        ? [...active.frames.slice(0, nextView.currentTick), nextView.gameplay]
        : appendOrBranchFrame(
            active.frames,
            nextView.currentTick,
            nextView.gameplay,
          );
      const nextSession = buildSessionFromDriver(
        recipeRef.current,
        scenarioRef.current,
        active.driver,
        nextFrames,
      );
      setSession(nextSession);
      setIsPaused(true);
      currentFrameRef.current = nextView.currentTick;
      setCurrentFrame(nextView.currentTick);
    },
    [],
  );

  const handleRepeatCast = useCallback(() => {
    const active = sessionRef.current;
    const recipe = recipeRef.current;
    const baseView = active.driver.getFrameView();
    const timing =
      recipe.delivery === "beam" ? getBeamPreviewTiming(recipe) : null;
    const view = active.driver.repeatCast(recipe, {
      chargeRatio: timing?.chargeRatioOnRelease ?? 0,
    });
    const frames = appendOrBranchFrame(
      active.frames,
      view.currentTick,
      view.gameplay,
    );
    const followTicks = timing
      ? Math.ceil((timing.activeSeconds + timing.tailSeconds) * STUDY_FPS)
      : recipe.delivery === "construct"
        ? Math.ceil(getConstructPreviewDurationSeconds(recipe) * STUDY_FPS)
        : STUDY_FPS * 2;
    for (let i = 1; i < followTicks; i++)
      frames.push(active.driver.step().gameplay);
    active.driver.seek(baseView.currentTick);
    active.driver.pause();
    setSession(
      buildSessionFromDriver(
        recipe,
        scenarioRef.current,
        active.driver,
        frames,
      ),
    );
    currentFrameRef.current = view.currentTick;
    setCurrentFrame(view.currentTick);
    setIsPaused(true);
  }, []);

  const handleRespawnTargets = useCallback(() => {
    const active = sessionRef.current;
    const nextView = active.driver.respawnTargets();
    commitDriverMutation(nextView, true);
  }, [commitDriverMutation]);

  const handleSingleStep = useCallback(() => {
    const active = sessionRef.current;
    const next = currentFrameRef.current + 1;
    if (next < active.frames.length) {
      handleSeekFrame(next);
      return;
    }
    commitDriverMutation(active.driver.step());
  }, [commitDriverMutation, handleSeekFrame]);

  const handleManualAction = useCallback(
    (action: LabManualAction) => {
      const active = sessionRef.current;
      if (action === "cast") {
        commitDriverMutation(active.driver.repeatCast(recipeRef.current));
        return;
      }
      if (action === "step") {
        commitDriverMutation(active.driver.step());
        return;
      }
      const seq = manualSeqRef.current;
      manualSeqRef.current += 1;
      const moveX = action === "move-left" ? -1 : 1;
      const nextView = active.driver.step([
        {
          actorId: "player",
          clientTick: active.driver.getFrameView().currentTick,
          moveInput: { x: moveX, y: 0 },
          seq,
          walkSlow: false,
        },
      ]);
      commitDriverMutation(nextView);
    },
    [commitDriverMutation],
  );

  const maxFrameIndex = Math.max(0, session.frames.length - 1);
  const clampedFrame = Math.max(0, Math.min(maxFrameIndex, currentFrame));

  const inspectorProps = useMemo<LabPlaybackInspectorProps>(
    () => ({
      arenaDriver: session.driver,
      currentFrame: clampedFrame,
      displayFlags,
      events: session.events,
      isPaused,
      metrics: session.metrics,
      onDisplayFlagsChange: handleDisplayFlagsChange,
      onPauseToggle: handlePauseToggle,
      onPlaybackSpeedChange: handlePlaybackSpeedChange,
      onRepeatCast: handleRepeatCast,
      onReset: handleReset,
      onRespawnTargets: handleRespawnTargets,
      onSeekFrame: handleSeekFrame,
      onSingleStep: handleSingleStep,
      playbackSpeed,
      recipe,
      scenario,
    }),
    [
      clampedFrame,
      displayFlags,
      handleDisplayFlagsChange,
      handlePauseToggle,
      handlePlaybackSpeedChange,
      handleRepeatCast,
      handleReset,
      handleRespawnTargets,
      handleSeekFrame,
      handleSingleStep,
      isPaused,
      playbackSpeed,
      recipe,
      scenario,
      session.driver,
      session.events,
      session.metrics,
    ],
  );

  const studyProps = useMemo<LabPlaybackStudyProps>(
    () => ({
      controlledFrame: clampedFrame,
      displayFlags,
      isPaused,
      onAdvanceFrame: handleAdvanceFrame,
      onManualAction: handleManualAction,
      onPauseToggle: handlePauseToggle,
      onSeekFrame: handleSeekFrame,
      playbackSpeed,
      recipe,
      scenario,
      scenarioContact: session.contact,
      scenarioDetail: session.detail,
      scenarioDriver: session.driver,
      scenarioFrames: session.frames,
    }),
    [
      clampedFrame,
      displayFlags,
      handleAdvanceFrame,
      handleManualAction,
      handlePauseToggle,
      handleSeekFrame,
      isPaused,
      playbackSpeed,
      recipe,
      scenario,
      session.contact,
      session.detail,
      session.driver,
      session.frames,
    ],
  );

  return { inspectorProps, studyProps };
}
