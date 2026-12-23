import { describe, expect, test } from "bun:test";
import {
  addPassive,
  createInitialGameplayState,
  dropCollectedRelic,
  dropStandalonePassive,
  stepGameplayLoop,
} from "../logic/gameplayLoop";
import { PASSIVE_CATALOG } from "../logic/passives";

describe("Boosts & Relics drop/transfer", () => {
  test("drops an Armory relic along with its attached passive and restores both when picked back up", () => {
    const start = createInitialGameplayState(undefined, 1, null, 21);
    const armory = start.itemPickups.find(
      (p) => !p.guardianId && p.onPickup?.passives?.length,
    );
    expect(armory).toBeDefined();
    if (!armory) return;
    const expectedPassiveId = armory.onPickup?.passives?.[0]?.id;
    expect(expectedPassiveId).toBeDefined();

    // Pick up the Armory relic
    const picked = stepGameplayLoop(start, armory.point, false, 0.05).gameplay;
    expect(picked.collectedItems).toHaveLength(1);
    expect(picked.passives.some((p) => p.id === expectedPassiveId)).toBe(true);
    expect(picked.collectedItems[0]?.attachedPassiveIds).toEqual(
      expectedPassiveId ? [expectedPassiveId] : [],
    );

    // Drop it cleanly away from the player
    const dropPos = { x: armory.point.x + 4, y: armory.point.y };
    const dropped = dropCollectedRelic(picked, 0, dropPos);
    expect(dropped.ok).toBe(true);
    expect(dropped.gameplay.collectedItems).toHaveLength(0);
    expect(
      dropped.gameplay.passives.some((p) => p.id === expectedPassiveId),
    ).toBe(false);
    const groundPickup = dropped.gameplay.itemPickups.find((p) =>
      p.id.startsWith("dropped-item-"),
    );
    expect(groundPickup).toBeDefined();
    expect(groundPickup?.onPickup?.passives?.[0]?.id).toBe(expectedPassiveId);

    // Walk over the dropped relic -> restores BOTH relic stats and passive
    const reclaimed = stepGameplayLoop(
      dropped.gameplay,
      dropPos,
      false,
      0.05,
    ).gameplay;
    expect(reclaimed.collectedItems).toHaveLength(1);
    expect(reclaimed.passives.some((p) => p.id === expectedPassiveId)).toBe(
      true,
    );
  });

  test("drops a standalone passive token without adding a phantom relic into collectedItems", () => {
    const start = addPassive(
      createInitialGameplayState(undefined, 1, null, 22),
      PASSIVE_CATALOG["keen-edge"],
    );
    expect(start.passives.some((p) => p.id === "keen-edge")).toBe(true);

    const dropPos = { x: -230, y: 2 };
    const dropped = dropStandalonePassive(start, "keen-edge", dropPos, "Ally");
    expect(dropped.ok).toBe(true);
    expect(dropped.message).toContain("Ally");
    expect(dropped.gameplay.passives.some((p) => p.id === "keen-edge")).toBe(
      false,
    );
    expect(
      dropped.gameplay.itemPickups.some((p) =>
        p.id.startsWith("dropped-passive-keen-edge-"),
      ),
    ).toBe(true);

    const reclaimed = stepGameplayLoop(
      dropped.gameplay,
      dropPos,
      false,
      0.05,
    ).gameplay;
    expect(reclaimed.passives.some((p) => p.id === "keen-edge")).toBe(true);
    expect(reclaimed.collectedItems).toHaveLength(0);
  });
});
