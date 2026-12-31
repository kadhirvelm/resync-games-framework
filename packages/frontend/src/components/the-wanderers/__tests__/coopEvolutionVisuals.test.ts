import { describe, expect, test } from "bun:test";
import {
  WANDERERS_COOP_MAX_VISUALS_CHARS,
  type WanderersCoopFrameBroadcast,
} from "@resync-game-framework/api";
import { readCoopVisuals } from "../logic/coop/visuals";
import {
  applyIncomingCoopFrame,
  buildLocalCoopPlayerState,
  createCoopWildsSession,
  drainQueuedCoopEvents,
  observeAndStepCoopTick,
} from "../logic/coopWildsRuntime";
import {
  beginEvolutionAbilityCharge,
  releaseEvolutionAbilityCharge,
} from "../logic/evolutionRuntime";
import {
  EVOLUTION_SKILLS,
  type EvolutionSkillKey,
} from "../logic/evolutionSkills";
import {
  buildClassAbilityForEvolution,
  buildClassMovementAbilityForEvolution,
  EVOLUTION_BRANCH_FORMS,
} from "../logic/evolutions";
import {
  castEquippedAbility,
  createEmptyGameplayState,
  createInitialGameplayState,
  type GameplayState,
  selectEvolutionChoice,
  setEquippedAbilityAtSlot,
  setEquippedMovementAbility,
  stepGameplayLoop,
} from "../logic/gameplayLoop";
import { castEquippedMovementAbility, liveCollision } from "../logic/livePower";
import {
  releaseActiveBullRush,
  releaseActiveCyclone,
  releaseActiveLeap,
  releaseActiveRammingRoll,
} from "../logic/powerLab/integration/waveBRuntime";
import {
  createInitialWandererState,
  DEFAULT_WANDERER_CONFIG,
} from "../logic/wandererSimulation";
import { generateSketchWorld } from "../logic/worldMap";
import {
  drawTeammateBody,
  drawTeammateGroundVisuals,
  drawTeammateOverheadVisuals,
} from "../views/canvas/teammateVisualsRenderer";
import { createFakeContext } from "./fakeCanvas";

const world = generateSketchWorld();
const collision = liveCollision(world);
const HOME = { x: -236, y: 0 };
const AIM = { x: 1, y: 0 };
const roster = [
  { id: "caster", name: "Caster" },
  { id: "viewer", name: "Viewer" },
];

function stage(key: EvolutionSkillKey) {
  const affinity = key.split("-")[0] as "ember" | "frost" | "verdant";
  const form = Object.values(EVOLUTION_BRANCH_FORMS).find(
    (entry) => entry.formId === key,
  );
  const base = createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1);
  const slime = base.enemies.find((e) => e.kind === "slime" && !e.isBoss);
  if (!slime) throw new Error("Missing slime");
  const tier = form?.tier ?? 1;
  const evolved = selectEvolutionChoice(
    { ...base, level: 30, pendingEvolutionChoice: true },
    affinity,
  ).gameplay;
  const game = setEquippedMovementAbility(
    setEquippedAbilityAtSlot(
      evolved,
      1,
      buildClassAbilityForEvolution(affinity, tier, form?.formId),
    ),
    buildClassMovementAbilityForEvolution(affinity, tier, form?.formId),
  );
  const actor = {
    ...createInitialWandererState(world.bounds, DEFAULT_WANDERER_CONFIG),
    mana: 999,
    position: { ...HOME },
    target: { ...HOME },
  };
  return {
    actor,
    game: {
      ...game,
      activeEffects: [],
      enemies: [0, 1, 2].map((index) => ({
        ...slime,
        behaviorState: undefined,
        construct: undefined,
        health: 1e7,
        id: `dummy-${index}`,
        maxHealth: 1e7,
        position: { x: HOME.x + 2 + index * 0.8, y: HOME.y },
        stunRemainingSeconds: 60,
      })),
      groundHazards: [],
    } satisfies GameplayState,
  };
}

/** Names of all evolution visuals present in some state. */
function visualNames(state: {
  activeEffects?: GameplayState["activeEffects"];
  companions?: GameplayState["companions"];
  evolution?: Partial<NonNullable<GameplayState["evolutionRuntime"]>>;
  hazards?: GameplayState["groundHazards"];
  lab?: Partial<NonNullable<GameplayState["powerLab"]>>;
  projectiles?: GameplayState["playerProjectiles"];
}): string[] {
  const names: string[] = [];
  for (const effect of state.activeEffects ?? []) {
    if (effect.visualSourceKey === "player-ability") {
      names.push(`effect:${effect.visualParticleSlot}`);
    }
  }
  for (const hazard of state.hazards ?? []) {
    if (hazard.ownerTeam !== "enemy") {
      names.push(`hazard:${hazard.visualParticleSlot ?? hazard.kind}`);
    }
  }
  for (const shot of state.projectiles ?? []) {
    if (shot.visualSlot) names.push(`shot:${shot.visualSlot}`);
  }
  for (const companion of state.companions ?? []) {
    names.push(`companion:${companion.archetypeId}`);
  }
  for (const key of [
    "activeCharge",
    "basaltCrowns",
    "citadels",
    "echoes",
    "fallenStars",
    "firePhantoms",
    "firestorms",
    "obeliskForm",
    "starfallHop",
  ] as const) {
    const value = state.evolution?.[key];
    if (Array.isArray(value) ? value.length > 0 : value) names.push(key);
  }
  for (const effect of state.lab?.activeMovementEffects ?? []) {
    names.push(`movement:${effect.kind}`);
  }
  if (state.lab?.activeLeap?.active) names.push("leap");
  if (state.lab?.activeBurrow?.active) names.push("burrow");
  if ((state.lab?.movementForm?.transformRemainingSeconds ?? 0) > 0) {
    names.push("transform");
  }
  return names;
}

/** Plays movement then ability, relaying every tick to a second player. */
function playSkill(key: EvolutionSkillKey) {
  let {
    actor,
    game,
  }: { actor: ReturnType<typeof stage>["actor"]; game: GameplayState } =
    stage(key);
  const caster = createCoopWildsSession("caster", "Caster", game);
  let viewerGame = createEmptyGameplayState();
  const viewer = createCoopWildsSession("viewer", "Viewer", viewerGame);
  const viewerActor = { ...actor, position: { x: HOME.x - 3, y: HOME.y } };
  const cast = new Set<string>();
  const seen = new Set<string>();
  let largest = 0;
  let nowMs = 1000;
  const draw = {
    camera: { pixelsPerUnit: 48, zoom: 1, ...HOME } as never,
    ctx: createFakeContext(),
    height: 600,
    timeSeconds: 1,
    width: 800,
  };

  let lastSentMs = 0;
  const relay = () => {
    nowMs += 1000 / 60;
    draw.timeSeconds = nowMs / 1000;
    game = observeAndStepCoopTick(caster, game, actor, {
      dtSeconds: 1 / 60,
      isHost: true,
      nowMs,
      rosterPlayers: roster,
    }).gameplay;
    for (const name of visualNames({
      activeEffects: game.activeEffects,
      companions: game.companions,
      evolution: game.evolutionRuntime,
      hazards: game.groundHazards,
      lab: game.powerLab,
      projectiles: game.playerProjectiles,
    })) {
      cast.add(name);
    }
    if (nowMs - lastSentMs < (caster.queuedEvents.length ? 28 : 55)) return;
    lastSentMs = nowMs;
    const player = buildLocalCoopPlayerState(caster, game, actor, nowMs);
    largest = Math.max(largest, JSON.stringify(player.visuals ?? {}).length);
    const frame: WanderersCoopFrameBroadcast = JSON.parse(
      JSON.stringify({
        events: drainQueuedCoopEvents(caster),
        phase: "playing",
        player,
        roomId: "room",
        runId: "run",
        zone: "wilds",
      }),
    );
    viewerGame = applyIncomingCoopFrame(
      viewer,
      viewerGame,
      viewerActor,
      frame,
      false,
      undefined,
      nowMs,
    ).gameplay;
    const { teammates } = observeAndStepCoopTick(
      viewer,
      viewerGame,
      viewerActor,
      { dtSeconds: 1 / 60, isHost: false, nowMs, rosterPlayers: roster },
    );
    const peer = viewer.remotePlayers.caster;
    const visuals = peer ? readCoopVisuals(peer, nowMs) : null;
    for (const name of visualNames({
      activeEffects: viewerGame.activeEffects,
      companions: visuals?.companions,
      evolution: { ...visuals?.evolution, echoes: visuals?.echoes ?? [] },
      hazards: visuals?.hazards,
      lab: visuals?.lab,
      projectiles: visuals?.projectiles,
    })) {
      seen.add(name);
    }
    const ally = teammates[0];
    if (ally && visuals) {
      drawTeammateGroundVisuals(draw, ally, visuals);
      drawTeammateBody(draw, ally, visuals);
      drawTeammateOverheadVisuals(draw, ally, visuals);
    }
  };
  const run = (frames: number) => {
    for (let i = 0; i < frames; i += 1) {
      const step = stepGameplayLoop(
        { ...game, hitStopSeconds: 0 },
        actor.position,
        false,
        1 / 60,
        collision.resolveCollision,
        () => 0.5,
        actor,
        collision,
      );
      game = step.gameplay;
      if (step.playerPositionOverride) {
        actor = { ...actor, position: step.playerPositionOverride };
      }
      relay();
    }
  };

  const moved = castEquippedMovementAbility(game, actor, AIM, world);
  game = moved.gameplay;
  actor = { ...moved.wanderer, mana: 999 };
  run(20);
  game = {
    ...game,
    powerLab: releaseActiveCyclone(
      releaseActiveRammingRoll(
        releaseActiveLeap(releaseActiveBullRush(game.powerLab)),
      ),
    ),
  };
  run(70);
  const ability = game.equippedAbilitySlotMap?.[1];
  if (!ability) throw new Error("Missing ability");
  const charging = beginEvolutionAbilityCharge(
    game,
    ability.id,
    1,
    AIM,
    ability.color,
  );
  if (charging) {
    game = charging;
    run(30);
    game =
      releaseEvolutionAbilityCharge(game, actor.position, AIM)?.gameplay ??
      game;
  } else {
    game = castEquippedAbility(
      game,
      1,
      actor.position,
      AIM,
      999,
      undefined,
      () => 0.5,
    ).gameplay;
  }
  run(150);
  return { cast, largest, missing: [...cast].filter((n) => !seen.has(n)) };
}

describe("evolution skills in co-op", () => {
  test("a teammate sees everything all 39 evolutions show their caster", () => {
    const problems: string[] = [];
    for (const key of Object.keys(EVOLUTION_SKILLS) as EvolutionSkillKey[]) {
      const { cast, largest, missing } = playSkill(key);
      if (cast.size === 0) problems.push(`${key}: nothing was cast`);
      if (missing.length > 0) problems.push(`${key}: ${missing.join(", ")}`);
      if (largest > WANDERERS_COOP_MAX_VISUALS_CHARS / 2) {
        problems.push(`${key}: snapshot is ${largest} characters`);
      }
    }
    expect(problems).toEqual([]);
  });
});
