import type { GameplayState } from "../../gameplayLoop";
import { type ExtendedStatusId, STATUS_CATALOG } from "../../statusReactions";
import {
  createSpatialRuntimeState,
  stepSpatialProjectiles,
} from "../spatial/runtime";
import type { WorldCollisionAdapter } from "../types";

/** Project field contacts before swept hits; ranged physics alone advances unredirected shots. */
export function prepareFieldShots(
  game: GameplayState,
  dt: number,
  world?: WorldCollisionAdapter,
) {
  const lab = game.powerLab;
  if (!lab?.spatialEntities.length || !game.playerProjectiles.length)
    return { events: [], runtime: lab, shots: game.playerProjectiles };
  const step = stepSpatialProjectiles(
    game.playerProjectiles.map((p) => ({
      ...p,
      pierce: p.pierceRemaining,
      team: "player",
    })),
    lab.spatialEntities,
    dt,
    lab.spatialRuntimeState ?? createSpatialRuntimeState(),
    world,
    game.enemies.map((e) => ({ ...e, radius: 0.5, team: "enemy" })),
  );
  const projectileRuntime = { ...lab.projectileRuntime };
  const shots = game.playerProjectiles.flatMap((p, i) => {
    const next = step.projectiles[i];
    if (!next || next.destroyed || next.absorbed || next.blocked) return [];
    const rt = projectileRuntime[p.id];
    const statuses =
      next.appliedStatuses?.filter((id): id is ExtendedStatusId =>
        Object.hasOwn(STATUS_CATALOG, id),
      ) ?? [];
    if (rt && statuses.length)
      projectileRuntime[p.id] = {
        ...rt,
        orderedStatuses: [...new Set([...rt.orderedStatuses, ...statuses])],
      };
    const redirected = next.teleportedByPortalId || next.reflectedByWallId;
    return [
      {
        ...p,
        angle: redirected
          ? Math.atan2(next.velocity.y, next.velocity.x)
          : p.angle,
        damage: next.damage,
        homing: next.grantsHoming
          ? { acquireRadius: 8, turnRateRadPerSec: 4.8 }
          : p.homing,
        pierceRemaining: next.pierce,
        position: redirected ? next.position : p.position,
        velocity: next.velocity,
      },
    ];
  });
  return {
    events: step.events,
    runtime: {
      ...lab,
      projectileRuntime,
      spatialEntities: step.entities,
      spatialRuntimeState: step.state,
    },
    shots,
  };
}
