/** @file Draws a teammate's transformations, auras, charges and movement effects. */

import type { LiveCoopVisuals } from "../../logic/coop/visuals";
import type { CoopPartyMember } from "../../logic/coopMultiplayer";
import {
  createEmptyGameplayState,
  type GameplayState,
} from "../../logic/gameplayLoop";
import { createInitialPowerLabRuntime } from "../../logic/powerLab/dispatcher";
import { starfallHopToLeapState } from "../../logic/starfallStars";
import type { WorldCamera } from "../../logic/wandererSimulation";
import { drawTeammate } from "./actorsRenderer";
import { drawCharacterEvolutionFlair } from "./characterFlairRenderer";
import {
  drawActiveAuras,
  drawAttackEffects,
  drawEvolutionAbilityCharge,
  drawMonolithLeapGroundOverlay,
  drawMonolithLeapSkyIndicator,
  drawObeliskForm,
  drawPhoenixSwoopForm,
  drawStarfallHopOverlay,
} from "./combatVfxRenderer";
import { heroBodyScale } from "./heroSize";
import {
  drawBeastShiftForm,
  drawPowerLabVisualCues,
  drawWispWalkForm,
} from "./powerLabVfxRenderer";

/** Canvas and clock shared by all teammate draw calls. */
export interface TeammateDrawContext {
  camera: WorldCamera;
  ctx: CanvasRenderingContext2D;
  height: number;
  timeSeconds: number;
  width: number;
}

let emptyGameplay: GameplayState | null = null;

/** Minimal state for renderers that read a whole `GameplayState`. */
function toRenderState(
  teammate: CoopPartyMember,
  visuals: LiveCoopVisuals,
  timeSeconds: number,
): GameplayState {
  emptyGameplay ??= createEmptyGameplayState();
  return {
    ...emptyGameplay,
    affinityPath: teammate.affinityPath,
    level: teammate.level,
    playerBarrier: visuals.barrier ?? emptyGameplay.playerBarrier,
    playerDefenseState: visuals.defense ?? emptyGameplay.playerDefenseState,
    powerLab: {
      ...createInitialPowerLabRuntime(),
      ...visuals.lab,
      elapsedSeconds: timeSeconds,
    },
    stats: {
      ...emptyGameplay.stats,
      characterScale: teammate.characterScale ?? 1,
    },
  };
}

/**
 * Draws a teammate's effects that lie beneath characters.
 * @param draw - Canvas, camera and clock
 * @param teammate - Teammate at their drawn position
 * @param visuals - Their current effects
 */
export function drawTeammateGroundVisuals(
  draw: TeammateDrawContext,
  teammate: CoopPartyMember,
  visuals: LiveCoopVisuals,
): void {
  const { camera, ctx, height, timeSeconds, width } = draw;
  const { evolution, lab } = visuals;
  const { position } = teammate;
  drawActiveAuras(
    ctx,
    visuals.auras ?? [],
    position,
    camera,
    width,
    height,
    timeSeconds,
  );
  if (evolution?.activeCharge) {
    drawEvolutionAbilityCharge(
      ctx,
      evolution.activeCharge,
      position,
      camera,
      width,
      height,
      timeSeconds,
      visuals.echoes,
    );
  }
  if (lab) {
    drawPowerLabVisualCues(
      ctx,
      toRenderState(teammate, visuals, timeSeconds),
      camera,
      width,
      height,
      true,
      "ground",
      position,
    );
  }
  drawMonolithLeapGroundOverlay(
    ctx,
    lab?.activeLeap,
    camera,
    width,
    height,
    timeSeconds,
  );
  drawStarfallHopOverlay(
    ctx,
    evolution?.starfallHop,
    camera,
    width,
    height,
    timeSeconds,
  );
}

/**
 * Draws a teammate's effects that pass above characters.
 * @param draw - Canvas, camera and clock
 * @param teammate - Teammate at their drawn position
 * @param visuals - Their current effects
 */
export function drawTeammateOverheadVisuals(
  draw: TeammateDrawContext,
  teammate: CoopPartyMember,
  visuals: LiveCoopVisuals,
): void {
  const { camera, ctx, height, timeSeconds, width } = draw;
  if (visuals.casts) {
    drawAttackEffects(
      ctx,
      visuals.casts,
      camera,
      width,
      height,
      teammate.position,
      "overhead",
    );
  }
  if (!visuals.lab) return;
  drawMonolithLeapSkyIndicator(
    ctx,
    visuals.lab.activeLeap,
    camera,
    width,
    height,
    timeSeconds,
  );
  drawPowerLabVisualCues(
    ctx,
    toRenderState(teammate, visuals, timeSeconds),
    camera,
    width,
    height,
    true,
    "overhead",
    teammate.position,
  );
}

/** Whether another effect stands in for the teammate's body. */
function isBodyHidden({ lab }: LiveCoopVisuals): boolean {
  const burrow = lab?.activeBurrow;
  const isUnderground =
    burrow?.active === true &&
    burrow.visualTheme !== "quake" &&
    burrow.visualTheme !== "obelisk";
  const isRollingShell = lab?.activeMovementEffects?.some(
    (effect) =>
      (effect.kind === "ramming-roll" &&
        effect.heldMode &&
        effect.visualTheme === "crag" &&
        effect.phase === "rolling") ||
      (effect.kind === "cyclone" && effect.visualTheme === "solar-wheel"),
  );
  return isUnderground || Boolean(isRollingShell);
}

/** Draws the form replacing the teammate's body, if any. */
function drawTransformedBody(
  draw: TeammateDrawContext,
  teammate: CoopPartyMember,
  visuals: LiveCoopVisuals,
): boolean {
  const { camera, ctx, height, timeSeconds, width } = draw;
  const { evolution, lab } = visuals;
  const leap = lab?.activeLeap;
  if (leap?.active && !leap.charging && leap.visualTheme === "phoenix") {
    drawPhoenixSwoopForm(
      ctx,
      leap,
      teammate.position,
      camera,
      width,
      height,
      timeSeconds,
    );
    return true;
  }
  if (evolution?.obeliskForm) {
    drawObeliskForm(
      ctx,
      evolution.obeliskForm,
      camera,
      width,
      height,
      timeSeconds,
    );
    return true;
  }
  const form = lab?.movementForm;
  if (!form || form.transformRemainingSeconds <= 0) return false;
  const velocity = { x: teammate.facing, y: 0 };
  if (form.transformVisualTheme === "wisp-walk") {
    drawWispWalkForm(
      ctx,
      teammate.position,
      teammate.facing,
      velocity,
      form,
      camera,
      width,
      height,
      timeSeconds,
    );
    return true;
  }
  if (form.transformVisualTheme === "beast-shift") {
    drawBeastShiftForm(
      ctx,
      teammate.position,
      teammate.facing,
      velocity,
      form,
      camera,
      width,
      height,
      timeSeconds,
    );
    return true;
  }
  return false;
}

/**
 * Draws a teammate, their shields, and any form that replaces their body.
 * @param draw - Canvas, camera and clock
 * @param teammate - Teammate at their drawn position
 * @param visuals - Their current effects, if any
 */
export function drawTeammateBody(
  draw: TeammateDrawContext,
  teammate: CoopPartyMember,
  visuals: LiveCoopVisuals | undefined,
): void {
  const { camera, ctx, height, timeSeconds, width } = draw;
  if (!visuals || teammate.status === "downed") {
    drawTeammate(ctx, teammate, camera, width, height, timeSeconds);
    return;
  }
  if (isBodyHidden(visuals)) return;
  if (drawTransformedBody(draw, teammate, visuals)) return;
  const leap =
    starfallHopToLeapState(visuals.evolution?.starfallHop) ??
    visuals.lab?.activeLeap;
  const lift = leap?.active && !leap.charging ? leap.height : 0;
  const { x, y } = teammate.position;
  if (visuals.barrier || visuals.defense) {
    drawCharacterEvolutionFlair(
      ctx,
      toRenderState(teammate, visuals, timeSeconds),
      { x, y: y + lift },
      camera,
      width,
      height,
      timeSeconds,
      true,
    );
  }
  drawTeammate(
    ctx,
    { ...teammate, position: { x, y: y + lift } },
    camera,
    width,
    height,
    timeSeconds,
    heroBodyScale(teammate.characterScale, visuals.lab?.activeMovementEffects),
  );
}
