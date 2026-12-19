import type {
  ArenaDisplayFlags,
  ArenaPlaybackSpeed,
  ArenaScenarioDriver,
  ReactionBenchRequest,
} from "../../logic/powerLab/arena";
import type {
  ArenaInspectorPanelProps,
  PowerMetricsSummary,
  PowerRecipe,
  WanderersDomainEvent,
} from "../../logic/powerLab/types";

/** Active section filter inside `ArenaInspectorPanel`. */
export type ArenaInspectorSection =
  "all" | "controls" | "numbers" | "reactions" | "timeline";

/**
 * Props accepted by `ArenaInspectorPanel`.
 * Extends the frozen `ArenaInspectorPanelProps` contract with strictly optional
 * playback intent callbacks, display toggles, comparison metrics, and channel
 * separation so the coordinator can mount it with only the 6 frozen props.
 */
export interface ArenaInspectorExtendedProps extends ArenaInspectorPanelProps {
  /** Optional read-only driver reference for displaying checkpoint/ally metadata. */
  arenaDriver?: ArenaScenarioDriver;
  /** Optional display label for the comparison recipe column. */
  comparisonLabel?: string;
  /** Optional pre-computed metrics summary for a second recipe comparison. */
  comparisonMetrics?: PowerMetricsSummary;
  /** Optional second recipe compared against `recipe` using the same scenario & seed. */
  comparisonRecipe?: PowerRecipe;
  /** Optional default section view (`"all"` by default so all panels are immediately visible). */
  defaultSection?: ArenaInspectorSection;
  /** Optional display flags (`showHitboxes`, `showPaths`, `manualControl`). */
  displayFlags?: Partial<ArenaDisplayFlags>;
  /** Optional initial reaction bench request override. */
  initialReactionRequest?: Partial<ReactionBenchRequest>;
  /** Optional paused state controlled by the parent playback clock. */
  isPaused?: boolean;
  /** Optional production-network events displayed separately from preview diagnostics. */
  networkEvents?: readonly WanderersDomainEvent[];
  /** Intent callback when the user toggles display flags. */
  onDisplayFlagsChange?: (next: ArenaDisplayFlags) => void;
  /** Intent callback when the user pauses or resumes parent playback. */
  onPauseToggle?: (paused: boolean) => void;
  /** Intent callback when the user picks `0.25x`, `0.5x`, or `1x` playback speed. */
  onPlaybackSpeedChange?: (speed: ArenaPlaybackSpeed) => void;
  /** Intent callback when the user clicks Repeat Cast. */
  onRepeatCast?: () => void;
  /** Intent callback when the user clicks Reset. */
  onReset?: () => void;
  /** Intent callback when the user clicks Respawn Targets. */
  onRespawnTargets?: () => void;
  /** Intent callback when the user clicks Single Step. */
  onSingleStep?: () => void;
  /** Optional active playback rate controlled by the parent (`1` by default). */
  playbackSpeed?: ArenaPlaybackSpeed;
  /** Optional active recipe enabling DoT, travel time, area, and budget estimates. */
  recipe?: PowerRecipe;
  /** Optional bounded capacity for the internal `CombatTraceStore`. */
  traceStoreCapacity?: number;
}
