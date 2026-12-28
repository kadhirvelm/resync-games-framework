/** @file Public co-op API. Implementation lives in `logic/coop/`, one file per concern. */

export {
  applyCoopRecoverySnapshot,
  applyIncomingCoopFrame,
  observeAndStepCoopTick,
} from "./coop/frames";
export {
  captureCoopGameplayDiff,
  isPerPlayerBossDrop,
} from "./coop/gameplayDiff";
export {
  buildDueHostWorldUpdate,
  buildHostCoopWorldCheckpoint,
  buildLocalCoopPlayerState,
} from "./coop/hostWorld";
export {
  extractLocalPlayerRecoveryState,
  projectCoopPartyHud,
  stepCoopPeersAndRevives,
} from "./coop/peers";
export {
  type CoopWildsSession,
  createCoopWildsSession,
  drainQueuedCoopEvents,
  type InterpolatedCoopPeer,
  notifyCoopAdminLevelChange,
  queueEnemyAction,
  queuePartySound,
  queueTowerVoteEvent,
  requeueCoopEvents,
} from "./coop/session";
