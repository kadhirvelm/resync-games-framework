import { describe, expect, test } from "bun:test";
import {
  createInitialCoopState,
  getCoopEnemyHealthMultiplier,
  isPartyWiped,
  MAX_COOP_PLAYERS,
  REVIVE_DURATION_SECONDS,
  REVIVE_RESTORE_HP_RATIO,
  stepPartyRevives,
  upsertCoopMember,
} from "../logic/coopMultiplayer";
import { createInitialGameplayState } from "../logic/gameplayLoop";
import {
  applyOnlineDomainEvents,
  ONLINE_HOTBAR_SLOTS,
  onlineScene,
  stepOnlineCosmetics,
} from "../logic/onlineProjection";

describe("coopMultiplayer", () => {
  test("scales enemy HP smoothly for 1–4 player parties", () => {
    expect(MAX_COOP_PLAYERS).toBe(4);
    expect(getCoopEnemyHealthMultiplier(1)).toBe(1);
    expect(getCoopEnemyHealthMultiplier(2)).toBeGreaterThan(1);
    expect(getCoopEnemyHealthMultiplier(4)).toBeGreaterThan(
      getCoopEnemyHealthMultiplier(2),
    );

    const solo = createInitialGameplayState(undefined, 1, null, 12345);
    const duo = createInitialGameplayState(undefined, 2, null, 12345);
    const quad = createInitialGameplayState(undefined, 4, null, 12345);
    const soloBoss = solo.enemies.find((e) => e.isBoss);
    const quadBoss = quad.enemies.find((e) => e.isBoss);
    expect(quadBoss?.maxHealth).toBeGreaterThan(soloBoss?.maxHealth ?? 0);
    expect(quadBoss?.bossConstruct?.stats.attackDamage).toBeGreaterThan(
      soloBoss?.bossConstruct?.stats.attackDamage ?? 0,
    );

    // Co-op spawns extra normal mobs deterministically without duplicating bosses or Alphas
    const soloNormal = solo.enemies.filter((e) => !e.isBoss && !e.isAlpha);
    const duoNormal = duo.enemies.filter((e) => !e.isBoss && !e.isAlpha);
    const quadNormal = quad.enemies.filter((e) => !e.isBoss && !e.isAlpha);
    expect(duoNormal.length).toBeGreaterThan(soloNormal.length);
    expect(quadNormal.length).toBeGreaterThan(duoNormal.length);
    expect(quad.enemies.filter((e) => e.isBoss).length).toBe(
      solo.enemies.filter((e) => e.isBoss).length,
    );
    expect(quad.enemies.filter((e) => e.isAlpha).length).toBe(
      solo.enemies.filter((e) => e.isAlpha).length,
    );
  });

  test("party only wipes when every player is downed, not when one player falls", () => {
    let state = createInitialCoopState("p1", "Host");
    state = upsertCoopMember(state, {
      affinityPath: null,
      color: "#16a34a",
      facing: 1,
      health: 0,
      id: "p2",
      level: 1,
      maxHealth: 100,
      name: "Ally",
      position: { x: 2, y: 0 },
      ready: true,
      reviveProgress: 0,
      status: "downed",
    });

    // p1 is still alive -> NOT wiped!
    expect(isPartyWiped(Object.values(state.members))).toBe(false);

    // When p1 also goes down -> full party wipe!
    const p1 = state.members.p1;
    expect(p1).toBeDefined();
    if (!p1) return;
    state = upsertCoopMember(state, { ...p1, health: 0, status: "downed" });
    expect(isPartyWiped(Object.values(state.members))).toBe(true);
  });

  test("living teammates standing inside a downed ally's revive circle resurrect them with 60% HP", () => {
    let state = createInitialCoopState("p1", "Host");
    state = upsertCoopMember(state, {
      affinityPath: null,
      color: "#16a34a",
      facing: 1,
      health: 0,
      id: "p2",
      level: 1,
      maxHealth: 100,
      name: "Ally",
      position: { x: 1.0, y: 0 },
      ready: true,
      reviveProgress: 0,
      status: "downed",
    });

    // Halfway through channel -> progress rises, still downed
    const half = stepPartyRevives(state.members, REVIVE_DURATION_SECONDS * 0.5);
    expect(half.revivedIds).toHaveLength(0);
    expect(half.members.p2?.reviveProgress).toBeGreaterThan(0.45);
    expect(half.members.p2?.status).toBe("downed");

    // Completing the channel resurrects p2 with 60% max HP
    const done = stepPartyRevives(half.members, REVIVE_DURATION_SECONDS * 0.6);
    expect(done.revivedIds).toEqual(["p2"]);
    expect(done.members.p2?.status).toBe("alive");
    expect(done.members.p2?.health).toBe(
      Math.round(100 * REVIVE_RESTORE_HP_RATIO),
    );
    expect(done.members.p2?.reviveProgress).toBe(0);
  });

  test("online hotbar maps LMB/RMB/Q/E consistently with Punch icon on LMB", () => {
    expect(ONLINE_HOTBAR_SLOTS[0].serverSlot).toBe("basic-melee");
    expect(ONLINE_HOTBAR_SLOTS[0].iconUrl).toBe(
      "/the-wanderers/weapons/punch/icon.png?v=2",
    );
    expect(ONLINE_HOTBAR_SLOTS[1].serverSlot).toBe(0);
    expect(ONLINE_HOTBAR_SLOTS[2].serverSlot).toBe(1);
    expect(ONLINE_HOTBAR_SLOTS[3].serverSlot).toBe(2);
  });

  test("applyOnlineDomainEvents and stepOnlineCosmetics render punches, bolts, damage numbers, and reactions cleanly", () => {
    let scene = onlineScene();
    scene = applyOnlineDomainEvents(
      scene,
      [
        {
          actorId: "p1",
          aim: { x: 1, y: 0 },
          castId: "cast-1",
          depth: 0,
          eventId: "ev-1",
          kind: "ability-cast",
          origin: { x: 0, y: 0 },
          originEntityKind: "player",
          seq: 1,
          tags: ["cast", "melee", "basic-melee"],
          team: "player",
          tick: 1,
        },
        {
          actorId: "p2",
          aim: { x: 0, y: 1 },
          castId: "cast-2",
          depth: 0,
          eventId: "ev-2",
          kind: "ability-cast",
          origin: { x: 2, y: 1 },
          originEntityKind: "player",
          seq: 2,
          tags: ["cast", "projectile", "slot-2"],
          team: "player",
          tick: 1,
        },
        {
          actorId: "p2",
          aim: { x: 0, y: 1 },
          castId: "cast-2",
          depth: 0,
          eventId: "ev-3",
          kind: "projectile-spawned",
          origin: { x: 2, y: 1 },
          originEntityKind: "projectile",
          seq: 3,
          tags: ["projectile"],
          team: "player",
          tick: 1,
        },
        {
          actorId: "p1",
          castId: "cast-1",
          damage: 24,
          depth: 0,
          eventId: "ev-4",
          isCrit: true,
          kind: "damage-dealt",
          origin: { x: 1.5, y: 0 },
          originEntityKind: "player",
          seq: 4,
          tags: ["hit"],
          targetId: "enemy-1",
          team: "player",
          tick: 1,
        },
        {
          actorId: "p2",
          castId: "cast-2",
          depth: 1,
          eventId: "ev-5",
          kind: "reaction-triggered",
          origin: { x: 1.5, y: 0 },
          originEntityKind: "enemy",
          reactionId: "conduct",
          seq: 5,
          tags: ["reaction"],
          targetId: "enemy-1",
          team: "player",
          tick: 1,
        },
      ],
      "p1",
    );

    expect(
      scene.activeEffects.some(
        (e) => e.kind === "slash" && e.weaponKind === "punch",
      ),
    ).toBe(true);
    expect(scene.playerProjectiles).toHaveLength(1);
    expect(scene.playerProjectiles[0]?.homing).not.toBeNull();
    expect(scene.floatingTexts.map((t) => t.text)).toEqual(["24!", "CONDUCT!"]);

    // Stepping cosmetics advances projectiles and cleans up expired effects
    const stepped = stepOnlineCosmetics(scene, 0.5);
    expect(stepped.activeEffects).toHaveLength(0);
    expect(stepped.playerProjectiles[0]?.distanceTraveled).toBeGreaterThan(5);

    const expired = stepOnlineCosmetics(stepped, 2.0);
    expect(expired.playerProjectiles).toHaveLength(0);
    expect(expired.floatingTexts).toHaveLength(0);
  });
});
