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

describe("coopMultiplayer", () => {
  test("scales enemy HP smoothly for 1–4 player parties", () => {
    expect(MAX_COOP_PLAYERS).toBe(4);
    expect(getCoopEnemyHealthMultiplier(1)).toBe(1);
    expect(getCoopEnemyHealthMultiplier(2)).toBeGreaterThan(1);
    expect(getCoopEnemyHealthMultiplier(4)).toBeGreaterThan(
      getCoopEnemyHealthMultiplier(2),
    );

    const solo = createInitialGameplayState(undefined, 1);
    const quad = createInitialGameplayState(undefined, 4);
    const soloBoss = solo.enemies.find((e) => e.isBoss);
    const quadBoss = quad.enemies.find((e) => e.isBoss);
    expect(quadBoss?.maxHealth).toBeGreaterThan(soloBoss?.maxHealth ?? 0);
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
});
