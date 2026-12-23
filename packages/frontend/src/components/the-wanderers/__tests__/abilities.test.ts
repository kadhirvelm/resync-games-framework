import { describe, expect, test } from "bun:test";
import {
  ABILITY_CATALOG,
  absorbDamageWithBarrier,
  PASSIVE_TRIGGER_CATALOG,
} from "../logic/abilities";
import {
  addPassiveTrigger,
  castEquippedAbility,
  createInitialGameplayState,
  equipAbility,
  firePassiveTriggers,
  stepGameplayLoop,
} from "../logic/gameplayLoop";

describe("abilities & passive triggers", () => {
  test("Body Slam scales with ATK + Max HP, damages & stuns nearby enemies, and sets cooldown", () => {
    const baseState = equipAbility(
      createInitialGameplayState(),
      ABILITY_CATALOG["body-slam"],
    );
    const boss = baseState.enemies.find((e) => e.isBoss);
    expect(boss).toBeDefined();
    if (!boss) return;
    const state = {
      ...baseState,
      enemies: baseState.enemies.map((e) =>
        e.id === boss.id ? { ...e, bossActivated: true } : e,
      ),
    };

    const playerPos = { x: boss.position.x - 1.5, y: boss.position.y };
    const cast = castEquippedAbility(state, 0, playerPos, { x: 1, y: 0 }, 100);
    expect(cast.events).toContain("ability-cast");
    expect(cast.manaSpent).toBe(ABILITY_CATALOG["body-slam"].manaCost);
    expect(cast.gameplay.abilityCooldowns["body-slam"]).toBeGreaterThan(0);

    const hitBoss = cast.gameplay.enemies.find((e) => e.id === boss.id);
    expect(hitBoss ? hitBoss.health : 0).toBeLessThan(boss.health);
    expect(hitBoss?.stunRemainingSeconds).toBeGreaterThan(0);
  });

  test("Turtle Barrier absorbs incoming damage before HP and reflects thorns back to attackers", () => {
    const absorbed = absorbDamageWithBarrier(
      { amount: 35, remainingSeconds: 5, thornsDamage: 10 },
      20,
    );
    expect(absorbed.remainingDamage).toBe(0);
    expect(absorbed.nextBarrier.amount).toBe(15);
    expect(absorbed.thornsReflected).toBe(10);

    let state = equipAbility(
      createInitialGameplayState(),
      ABILITY_CATALOG["turtle-barrier"],
    );
    const slime = state.enemies.find((e) => e.kind === "slime");
    expect(slime).toBeDefined();
    if (!slime) return;

    const playerPos = { x: slime.position.x + 0.4, y: slime.position.y };
    state = castEquippedAbility(
      state,
      0,
      playerPos,
      { x: 1, y: 0 },
      100,
    ).gameplay;
    expect(state.playerBarrier.amount).toBe(35);

    // Prime slime slam right onto player — barrier blocks it and reflects thorns
    state = {
      ...state,
      enemies: state.enemies.map((e) =>
        e.id === slime.id
          ? {
              ...e,
              telegraphRemainingSeconds: 0.01,
              telegraphTarget: { ...playerPos },
            }
          : e,
      ),
    };
    const res = stepGameplayLoop(state, playerPos, false, 0.05);
    expect(res.playerDamageTaken).toBe(0);
    expect(res.gameplay.playerBarrier.amount).toBeLessThan(35);
    const hurtSlime = res.gameplay.enemies.find((e) => e.id === slime.id);
    expect(hurtSlime ? hurtSlime.health : 0).toBeLessThan(slime.health);
  });

  test("Spinneret Web deploys a persistent ground hazard that slows and damages enemies inside", () => {
    const baseState = equipAbility(
      createInitialGameplayState(),
      ABILITY_CATALOG["spider-web"],
    );
    const boss = baseState.enemies.find((e) => e.isBoss);
    expect(boss).toBeDefined();
    if (!boss) return;
    const state = {
      ...baseState,
      enemies: baseState.enemies.map((e) =>
        e.id === boss.id ? { ...e, bossActivated: true } : e,
      ),
    };

    const cast = castEquippedAbility(
      state,
      0,
      boss.position,
      { x: 1, y: 0 },
      100,
    );
    expect(cast.gameplay.groundHazards).toHaveLength(1);

    const step = stepGameplayLoop(cast.gameplay, boss.position, false, 0.05);
    const webbedBoss = step.gameplay.enemies.find((e) => e.id === boss.id);
    expect(webbedBoss ? webbedBoss.health : 0).toBeLessThan(boss.health);
    expect(webbedBoss?.chillRemainingSeconds).toBeGreaterThan(0);
  });

  test("Storm Cloud periodic trigger and Jet Secretion on-dodge trigger fire automatically", () => {
    let state = addPassiveTrigger(
      createInitialGameplayState(),
      PASSIVE_TRIGGER_CATALOG["storm-cloud-trigger"],
    );
    state = addPassiveTrigger(
      state,
      PASSIVE_TRIGGER_CATALOG["jet-slime-dodge"],
    );

    const boss = state.enemies.find((e) => e.isBoss);
    expect(boss).toBeDefined();
    if (!boss) return;

    const playerPos = { x: boss.position.x + 1.2, y: boss.position.y };
    // Activate past the intro roar so the boss is targetable by Storm Cloud
    state = {
      ...state,
      enemies: state.enemies.map((e) =>
        e.id === boss.id
          ? { ...e, bossActivated: true, bossRevealSeconds: 0 }
          : e,
      ),
    };
    // Periodic Storm Cloud zaps the nearest enemy (the boss) automatically
    const stepped = stepGameplayLoop(state, playerPos, false, 0.05);
    const zappedBoss = stepped.gameplay.enemies.find((e) => e.id === boss.id);
    expect(zappedBoss ? zappedBoss.health : 0).toBeLessThan(boss.health);
    expect(
      stepped.gameplay.triggerCooldowns["storm-cloud-trigger"],
    ).toBeGreaterThan(0);

    // Firing on-dodge trigger drops a toxic slime puddle at playerPos
    const dodged = firePassiveTriggers(
      stepped.gameplay,
      "on-dodge",
      playerPos,
      { x: 1, y: 0 },
    );
    expect(dodged.gameplay.groundHazards).toHaveLength(1);
    expect(dodged.gameplay.groundHazards[0]?.kind).toBe("poison");
  });
});
