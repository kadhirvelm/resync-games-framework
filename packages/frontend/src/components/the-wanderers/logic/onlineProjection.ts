import type { WanderersClientWorldState } from "./coopMultiplayer";
import {
  createInitialGameplayState,
  type GameplayState,
  type RunStatus,
  spawnDebugEnemy,
} from "./gameplayLoop";
import { createInitialPowerLabRuntime } from "./powerLab/dispatcher";
import { applyInitialStatusesToEnemyRuntime } from "./powerLab/simulationAdapter";
import { type ExtendedStatusId, STATUS_CATALOG } from "./statusReactions";
import type { WandererState } from "./wandererSimulation";

/** Create an empty rendering surface for a server-owned encounter; never run solo combat against it. */
export function onlineScene(): GameplayState {
  const base = createInitialGameplayState();
  return {
    ...base,
    boostPickups: [],
    enemies: [],
    foragePickups: [],
    itemPickups: [],
    toast: null,
  };
}

/** Reconcile an accepted frame without treating a local input prediction as damage or a revive. */
export function projectOnlineFrame(
  net: WanderersClientWorldState,
  game: GameplayState,
  actor: WandererState,
) {
  const room = net.roomState;
  const player = room?.members[net.localPlayerId];
  if (!room?.runId || !player) return;
  let runStatus: RunStatus = "playing";
  if (room.phase === "victory") runStatus = "victory";
  else if (room.phase === "wiped") runStatus = "dead";
  else if (player.status === "downed") runStatus = "downed";
  const byId = new Map(game.enemies.map((e) => [e.id, e]));
  let lab = createInitialPowerLabRuntime();
  const enemies = room.enemies.flatMap((e) => {
    const prev = byId.get(e.id);
    const template =
      prev ??
      spawnDebugEnemy({ ...game, enemies: [] }, e.kind, e.position, e.isAlpha)
        .enemies[0];
    if (!template) return [];
    const statuses = e.statuses
      .map((s) => s.id)
      .filter((id): id is ExtendedStatusId =>
        Object.hasOwn(STATUS_CATALOG, id),
      );
    if (statuses.length)
      lab = applyInitialStatusesToEnemyRuntime(lab, e.id, statuses);
    return [
      {
        ...template,
        health: e.health,
        hitFlashSeconds: prev && prev.health > e.health ? 0.2 : 0,
        id: e.id,
        maxHealth: e.maxHealth,
        position: e.position,
      },
    ];
  });
  const gameplay: GameplayState = {
    ...game,
    enemies,
    level: player.level,
    powerLab: lab,
    runStats: {
      ...game.runStats,
      bossDefeated: room.phase === "victory",
      enemiesDefeated: room.defeatedEnemyIds.length,
    },
    runStatus,
    stats: {
      ...game.stats,
      maxHealth: player.maxHealth,
      maxMana: player.maxMana,
    },
  };
  const wanderer: WandererState = {
    ...actor,
    facing: net.predictedLocalFacing,
    health: player.health,
    mana: player.mana,
    maxHealth: player.maxHealth,
    maxMana: player.maxMana,
    position: net.predictedLocalPosition,
  };
  return { gameplay, wanderer };
}
