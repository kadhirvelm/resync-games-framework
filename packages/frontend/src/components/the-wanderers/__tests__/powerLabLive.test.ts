import { expect, test } from "bun:test";
import { createWanderersClientWorldState } from "../logic/coopMultiplayer";
import {
  getEquippedMovementAbility,
  setEquippedAbilityAtSlot,
  setEquippedMovementAbility,
} from "../logic/gameplayLoop";
import {
  castEquippedMovementAbility,
  castLivePower,
  liveCollision,
} from "../logic/livePower";
import { onlineScene, projectOnlineFrame } from "../logic/onlineProjection";
import {
  buildAbilityDefinitionFromRecipe,
  createConductThreeTargetScenario,
  DEMO_CONDUCT_RECIPE,
  draftToPowerRecipe,
  powerRecipeToDraft,
  SAMPLE_SERVER_ROOM_STATE,
} from "../logic/powerLab";
import {
  buildCustomAbilityFromDraft,
  createDefaultSandboxDraft,
  sandboxLocks,
} from "../logic/sandboxBuilder";
import { createInitialWandererState } from "../logic/wandererSimulation";
import { generateSketchWorld } from "../logic/worldMap";

test("live numbered slot spends once and rejects a second cast on cooldown", () => {
  const world = generateSketchWorld();
  const scene = createConductThreeTargetScenario();
  const game = setEquippedAbilityAtSlot(
    scene.gameplay,
    1,
    buildAbilityDefinitionFromRecipe(DEMO_CONDUCT_RECIPE),
  );
  const first = castLivePower(game, scene.wanderer, 1, { x: 1, y: 0 }, world);
  expect(first.gameplay.playerProjectiles).toHaveLength(3);
  expect(first.wanderer.mana).toBe(scene.wanderer.mana - 15);
  const second = castLivePower(
    first.gameplay,
    first.wanderer,
    1,
    { x: 1, y: 0 },
    world,
  );
  expect(second.wanderer.mana).toBe(first.wanderer.mana);
  expect(second.gameplay.playerProjectiles).toHaveLength(3);
  expect(
    liveCollision(world).isWalkable({ x: world.bounds.maxX + 50, y: 0 }),
  ).toBe(false);
});

test("authoritative projection keeps solo loot out of the room and mirrors downed and wipe state", () => {
  const room = structuredClone(SAMPLE_SERVER_ROOM_STATE);
  const member = room.members["player-1"];
  if (!member) throw new Error("Missing fixture player");
  member.status = "downed";
  member.health = 0;
  const game = onlineScene();
  const actor = createInitialWandererState();
  const net = createWanderersClientWorldState(member.id, {
    roomState: room,
    seq: 1,
  });
  const frame = projectOnlineFrame(net, game, actor);
  expect(frame?.gameplay.runStatus).toBe("downed");
  expect(frame?.wanderer.health).toBe(0);
  expect(frame?.gameplay.itemPickups).toEqual([]);
  expect(frame?.gameplay.enemies.map((e) => e.id)).toEqual(
    room.enemies.map((e) => e.id),
  );
  expect(
    projectOnlineFrame(
      { ...net, roomState: { ...room, phase: "wiped" } },
      game,
      actor,
    )?.gameplay.runStatus,
  ).toBe("dead");
  expect(actor.health).toBeGreaterThan(0);
});

test("saved defense recipe retains heal instead of granting a default barrier", () => {
  const draft = createDefaultSandboxDraft();
  draft.abilityFamily = "defense";
  draft.defenseMode = "heal";
  const recipe = JSON.parse(JSON.stringify(draftToPowerRecipe(draft)));
  expect(
    powerRecipeToDraft(recipe, createDefaultSandboxDraft()).defenseMode,
  ).toBe("heal");
  const scene = createConductThreeTargetScenario();
  const game = setEquippedAbilityAtSlot(
    scene.gameplay,
    2,
    buildAbilityDefinitionFromRecipe(recipe),
  );
  const cast = castLivePower(
    game,
    { ...scene.wanderer, health: 40 },
    2,
    { x: 1, y: 0 },
    generateSketchWorld(),
  );
  expect(cast.wanderer.health).toBeGreaterThan(40);
  expect(cast.gameplay.playerBarrier.amount).toBe(0);
});

test("movement slot swaps out default dodge, enforces single movement mechanic, and resets cleanly", () => {
  const scene = createConductThreeTargetScenario();
  const world = generateSketchWorld();

  // Default state has no custom movement override (Space uses standard dodge).
  expect(getEquippedMovementAbility(scene.gameplay)).toBeUndefined();
  const unequippedCast = castEquippedMovementAbility(
    scene.gameplay,
    scene.wanderer,
    { x: 1, y: 0 },
    world,
  );
  expect(unequippedCast.castSucceeded).toBe(false);

  // Builder lock allows exactly 1 movement mechanic and blocks >1.
  const singleBlinkDraft = {
    ...createDefaultSandboxDraft(),
    abilityCooldown: 1.5,
    abilityFamily: "movement" as const,
    abilityManaCost: 12,
    movementMechanicKeys: ["blink" as const],
  };
  expect(sandboxLocks(singleBlinkDraft, scene.gameplay).action).toBeUndefined();

  const multiMoveDraft = {
    ...singleBlinkDraft,
    movementMechanicKeys: ["blink" as const, "phase" as const],
  };
  expect(sandboxLocks(multiMoveDraft, scene.gameplay).action).toContain(
    "Only one movement mechanic",
  );

  // Equip Blink onto Space and cast it: moves player, spends mana, sets cooldown.
  const blinkAb = buildCustomAbilityFromDraft(singleBlinkDraft, "blink-1");
  const withBlink = setEquippedMovementAbility(scene.gameplay, blinkAb);
  expect(getEquippedMovementAbility(withBlink)?.id).toBe(blinkAb.id);

  const startPos = { x: 0, y: 0 };
  const startActor = { ...scene.wanderer, mana: 50, position: startPos };
  const cast1 = castEquippedMovementAbility(
    withBlink,
    startActor,
    { x: 1, y: 0 },
    world,
  );
  expect(cast1.castSucceeded).toBe(true);
  expect(cast1.wanderer.position.x).toBeGreaterThan(startPos.x);
  expect(cast1.wanderer.mana).toBe(50 - blinkAb.manaCost);
  expect(cast1.gameplay.abilityCooldowns[blinkAb.id]).toBe(
    blinkAb.cooldownSeconds,
  );

  // Second cast while on cooldown is rejected.
  const cast2 = castEquippedMovementAbility(
    cast1.gameplay,
    cast1.wanderer,
    { x: 1, y: 0 },
    world,
  );
  expect(cast2.castSucceeded).toBe(false);

  // Cast with insufficient mana is rejected.
  const castNoMana = castEquippedMovementAbility(
    withBlink,
    { ...startActor, mana: blinkAb.manaCost - 1 },
    { x: 1, y: 0 },
    world,
  );
  expect(castNoMana.castSucceeded).toBe(false);

  // Swapping to another movement skill replaces Blink on Space.
  const leapAb = buildCustomAbilityFromDraft(
    { ...singleBlinkDraft, movementMechanicKeys: ["leap" as const] },
    "leap-1",
  );
  const withLeap = setEquippedMovementAbility(withBlink, leapAb);
  expect(getEquippedMovementAbility(withLeap)?.id).toBe(leapAb.id);

  // Resetting clears the custom movement ability back to default Dodge.
  const reset = setEquippedMovementAbility(withLeap, undefined);
  expect(getEquippedMovementAbility(reset)).toBeUndefined();
});
