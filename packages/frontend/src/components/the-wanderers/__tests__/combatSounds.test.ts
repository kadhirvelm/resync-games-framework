import { expect, test } from "bun:test";
import {
  collectRelayablePartyCues,
  playCombatEventSounds,
  playEnemyAction,
  playLivePowerCastSounds,
  playPartySound,
  playTeammateHitSound,
} from "../audio/combatSounds";
import { THE_WANDERERS_AUDIO_IDS as ids, WEAPON_SOUNDS } from "../data/audio";
import {
  createInitialGameplayState,
  setEquippedAbilityAtSlot,
  stepGameplayLoop,
} from "../logic/gameplayLoop";
import { castLivePower } from "../logic/livePower";
import { createInitialWandererState } from "../logic/wandererSimulation";
import {
  compileWeaponToAbility,
  grantWeaponToArsenal,
  WEAPON_BASE_LIST,
} from "../logic/weaponGems";
import { generateSketchWorld } from "../logic/worldMap";

test("every forged weapon sounds on a live cast but not its rejected repeat", () => {
  const world = generateSketchWorld();
  const actor = {
    ...createInitialWandererState(world.bounds),
    position: { x: -236, y: 0 },
  };
  const base = createInitialGameplayState();
  for (const def of WEAPON_BASE_LIST) {
    const { weapon } = grantWeaponToArsenal(base, def.id);
    if (!weapon) throw Error(def.id);
    const ability = compileWeaponToAbility(weapon);
    const before = setEquippedAbilityAtSlot(base, 0, ability);
    const cast = castLivePower(before, actor, 0, { x: 1, y: 0 }, world);
    const sounds: string[] = [];
    playLivePowerCastSounds(ability, before, cast, (id) => sounds.push(id));
    const again = castLivePower(
      cast.gameplay,
      cast.wanderer,
      0,
      { x: 1, y: 0 },
      world,
    );
    playLivePowerCastSounds(ability, cast.gameplay, again, (id) =>
      sounds.push(id),
    );
    expect(sounds).toEqual([WEAPON_SOUNDS[def.weaponKey]]);
  }
});

test("punch, finisher, crit, kill and defense cues prioritize meaningful contacts", () => {
  const sounds: string[] = [];
  for (const batch of [
    ["attack"],
    ["attack", "combo-finisher", "enemy-hit", "crit"],
    ["enemy-hit", "enemy-killed"],
    ["player-parried"],
    ["nova"],
    ["boss-defeated", "enemy-killed"],
  ] as const)
    playCombatEventSounds(batch, (id) => sounds.push(id));
  expect(sounds).toEqual([
    ids.punch,
    ids.finisher,
    ids.enemyHit,
    ids.crit,
    ids.enemyHit,
    ids.enemyKilled,
    ids.parry,
    ids.nova,
    ids.collapse,
  ]);
});

test("seeded Earth encounters release audible attacks including all three Alpha patterns", () => {
  const seen = new Set<string>();
  const heard = new Set<string>();
  for (let seed = 1; seed <= 8; seed++) {
    const game = createInitialGameplayState(undefined, 1, null, seed);
    for (const enemy of game.enemies) {
      if (enemy.position.x >= -76 || enemy.isBoss || seen.has(enemy.name))
        continue;
      seen.add(enemy.name);
      let state = { ...game, enemies: [enemy] };
      const listener = { x: enemy.position.x + 1, y: enemy.position.y };
      for (let i = 0; i < 480; i++) {
        const result = stepGameplayLoop(
          state,
          listener,
          false,
          1 / 60,
          (p) => p,
          () => 0.5,
        );
        state = result.gameplay;
        for (const beat of result.enemyActions ?? [])
          playEnemyAction(beat, listener, (id) => heard.add(id));
      }
    }
  }
  for (const id of [
    ids.slime,
    ids.thorn,
    ids.briar,
    ids.mimic,
    ids.burrow,
    ids.root,
    ids.volley,
    ids.snare,
    ids.lunge,
  ])
    expect(heard.has(id)).toBe(true);
});

test("nearby party and boss attacks fade out before reaching distant players", () => {
  const heard: string[] = [];
  const origin = { x: 0, y: 0 };
  for (const listener of [origin, { x: 80, y: 0 }]) {
    playEnemyAction({ action: "boss-slam", origin }, listener, (id) =>
      heard.push(id),
    );
    playPartySound(
      {
        actorId: "ally",
        affinity: null,
        angle: 0,
        color: "#fff",
        effectKind: "projectile",
        eventId: "1",
        kind: "vfx-cast",
        origin,
        radius: 1,
        weaponKind: "bow",
      },
      listener,
      (id) => heard.push(id),
    );
  }
  expect(heard).toEqual([ids.golemSlam, ids.weaponRangedBow]);
});

test("every forged weapon confirms damage on the contact frame, not on a miss", () => {
  const world = generateSketchWorld();
  const actor = {
    ...createInitialWandererState(world.bounds),
    position: { x: -236, y: 0 },
  };
  const base = createInitialGameplayState();
  const slime = base.enemies.find((e) => e.id === "slime-1");
  if (!slime) throw Error("missing slime");
  for (const def of WEAPON_BASE_LIST) {
    const { weapon } = grantWeaponToArsenal(base, def.id);
    if (!weapon) throw Error(def.id);
    const ability = compileWeaponToAbility(weapon);
    const position = {
      x: actor.position.x + (def.family === "ranged" ? 3 : 1.2),
      y: 0,
    };
    const target = {
      ...slime,
      health: 500,
      homePoint: position,
      maxHealth: 500,
      position,
    };
    const before = setEquippedAbilityAtSlot(
      { ...base, enemies: [target] },
      0,
      ability,
    );
    const cast = castLivePower(before, actor, 0, { x: 1, y: 0 }, world);
    const sounds: string[] = [];
    playLivePowerCastSounds(ability, before, cast, (id) => sounds.push(id));
    let game = cast.gameplay;
    for (let i = 0; i < 60 && game.enemies[0]?.health === 500; i++) {
      expect(sounds).not.toContain(ids.gel);
      const tick = stepGameplayLoop(
        game,
        actor.position,
        false,
        1 / 60,
        (p) => p,
        () => 0.5,
        cast.wanderer,
      );
      game = tick.gameplay;
      playCombatEventSounds(tick.events, (id) => sounds.push(id));
    }
    expect([def.id, sounds.filter((id) => id === ids.gel).length]).toEqual([
      def.id,
      1,
    ]);
  }
});

test("a crowded strike gets one contact and one outcome accent", () => {
  const sounds: string[] = [];
  playCombatEventSounds(
    [
      "enemy-hit",
      "impact-stone",
      "enemy-hit",
      "impact-wood",
      "crit",
      "enemy-killed",
    ],
    (id) => sounds.push(id),
  );
  expect(sounds).toEqual([ids.stone, ids.enemyKilled]);
});

test("full-circle weapon novas play for teammates while ambient novas stay silent", () => {
  const heard: string[] = [];
  const origin = { x: 0, y: 0 };
  playPartySound(
    {
      actorId: "ally",
      affinity: null,
      angle: 0,
      color: "#fff",
      effectKind: "nova",
      eventId: "nova-weapon",
      kind: "vfx-cast",
      origin,
      radius: 2.5,
      weaponKind: "greatsword",
    },
    origin,
    (id) => heard.push(id),
  );
  playPartySound(
    {
      actorId: "ally",
      affinity: null,
      angle: 0,
      color: "#fff",
      effectKind: "nova",
      eventId: "nova-ambient",
      kind: "vfx-cast",
      origin,
      radius: 2.5,
    },
    origin,
    (id) => heard.push(id),
  );
  expect(heard).toEqual([ids.greatsword]);
});

test("party-sound relays allowlisted evolution/combat cues and ignores unknown cues", () => {
  const origin = { x: 0, y: 0 };
  const relayed = collectRelayablePartyCues([
    "evo-erupt",
    "evo-blizzard",
    "evo-meteor",
    "evo-worldtree",
    "nova",
    "player-parried",
    "player-hurt",
  ]);
  expect(relayed).toEqual([
    "evo-erupt",
    "evo-blizzard",
    "evo-meteor",
    ids.nova,
    ids.parry,
    ids.playerHurt,
  ]);

  const heard: Array<{ id: string; remote?: boolean }> = [];
  for (const cue of ["evo-erupt", "not-a-real-cue", ids.dodge]) {
    playPartySound(
      { actorId: "ally", cue, eventId: cue, kind: "party-sound", origin },
      origin,
      (id, opts) => heard.push({ id, remote: opts?.remote }),
    );
  }
  playPartySound(
    {
      actorId: "ally",
      cue: "evo-erupt",
      eventId: "far",
      kind: "party-sound",
      origin,
    },
    { x: 30, y: 0 },
    (id, opts) => heard.push({ id, remote: opts?.remote }),
  );
  expect(heard).toEqual([
    { id: "evo-erupt", remote: true },
    { id: ids.dodge, remote: true },
  ]);
});

test("teammate hits play subdued material impact and crit within range", () => {
  const game = createInitialGameplayState();
  const slime = game.enemies.find((e) => e.id === "slime-1");
  if (!slime) throw Error("missing slime");
  const heard: Array<{ id: string; remote?: boolean }> = [];
  playTeammateHitSound(slime, true, slime.position, (id, opts) =>
    heard.push({ id, remote: opts?.remote }),
  );
  playTeammateHitSound(
    slime,
    true,
    { x: slime.position.x + 40, y: slime.position.y },
    (id, opts) => heard.push({ id, remote: opts?.remote }),
  );
  expect(heard).toEqual([
    { id: ids.gel, remote: true },
    { id: ids.crit, remote: true },
  ]);
});
