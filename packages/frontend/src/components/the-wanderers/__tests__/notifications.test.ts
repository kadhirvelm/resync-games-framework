import { describe, expect, test } from "bun:test";
import {
  createInitialGameplayState,
  stepGameplayLoop,
} from "../logic/gameplayLoop";
import type { DiscoveryToast } from "../logic/gameplayTypes";
import { createHomeTownGameplayState } from "../logic/homeTown";
import {
  appendNotification,
  formatNotificationAge,
  getNotificationTargetLabel,
  LIVE_TOAST_DURATION_MS,
  pushActiveNotification,
  resolveNotificationBellToggle,
} from "../logic/notifications";
import {
  spawnWorldWeaponPickup,
  WEAPON_BASE_CATALOG,
} from "../logic/weaponGems";
import { nearbyGear, takeGear } from "../logic/weaponGems/loot";
import {
  collectNearestWorldLoot,
  spawnWorldLootPickup,
} from "../logic/wildsLoot";

describe("Notification Center helpers & gameplay targets", () => {
  test("uses a rapid live toast duration and deduplicates consecutive identical toasts", () => {
    expect(LIVE_TOAST_DURATION_MS).toBeGreaterThan(0);
    expect(LIVE_TOAST_DURATION_MS).toBeLessThanOrEqual(2500);

    const toastA: DiscoveryToast = {
      accentColor: "#eab308",
      body: "+2 Stat Points",
      id: "level-up:2:1",
      remainingSeconds: 5,
      target: { page: "Character" },
      title: "LEVEL UP — Level 2!",
    };
    const toastB: DiscoveryToast = {
      accentColor: "#f59e0b",
      body: "Stashed in your Pack.",
      id: "pack:loot-1:2",
      remainingSeconds: 3.6,
      target: { itemId: "sunstone-idol", page: "Pack" },
      title: "Pack Find · Sunstone Idol",
    };

    const first = appendNotification([], toastA, 1000, "n1");
    expect(first.record?.id).toBe("n1");
    expect(first.history).toHaveLength(1);
    expect("read" in (first.record ?? {})).toBe(false);

    // Consecutive duplicate signature is ignored
    const dup = appendNotification(first.history, toastA, 1100, "n2");
    expect(dup.record).toBeNull();
    expect(dup.history).toHaveLength(1);

    // New toast prepends to history
    const second = appendNotification(dup.history, toastB, 2000, "n3");
    expect(second.record?.id).toBe("n3");
    expect(second.history.map((e) => e.id)).toEqual(["n3", "n1"]);
  });

  test("caps active toast stack and formats relative timestamps & target labels", () => {
    const base: DiscoveryToast = {
      accentColor: "#22c55e",
      body: "Test",
      remainingSeconds: 3,
      title: "Test",
    };
    let active = [] as ReturnType<typeof pushActiveNotification>;
    for (let i = 1; i <= 5; i += 1) {
      const { record } = appendNotification(
        [],
        { ...base, id: `id-${i}`, title: `Item ${i}` },
        i * 1000,
        `n-${i}`,
      );
      if (record) {
        active = pushActiveNotification(active, record, 3);
      }
    }
    expect(active.map((e) => e.id)).toEqual(["n-5", "n-4", "n-3"]);

    expect(formatNotificationAge(10_000, 12_000)).toBe("Just now");
    expect(formatNotificationAge(10_000, 35_000)).toBe("25s ago");
    expect(formatNotificationAge(10_000, 190_000)).toBe("3m ago");
    expect(getNotificationTargetLabel({ page: "Character" })).toBe("Character");
    expect(getNotificationTargetLabel({ itemId: "x", page: "Pack" })).toBe(
      "Pack",
    );
    expect(getNotificationTargetLabel(undefined)).toBeNull();
  });

  test("bell toggle hides everything if any notification UI is visible, otherwise opens history", () => {
    expect(resolveNotificationBellToggle(false, 0)).toEqual({
      clearActiveToasts: false,
      isOpen: true,
    });
    expect(resolveNotificationBellToggle(true, 0)).toEqual({
      clearActiveToasts: true,
      isOpen: false,
    });
    expect(resolveNotificationBellToggle(false, 2)).toEqual({
      clearActiveToasts: true,
      isOpen: false,
    });
    expect(resolveNotificationBellToggle(true, 2)).toEqual({
      clearActiveToasts: true,
      isOpen: false,
    });
  });

  test("pack pickups emit a Pack-targeted toast even for common loot", () => {
    let town = createHomeTownGameplayState();
    town = spawnWorldLootPickup(town, "monster-fang", { x: 0, y: 0 }, 1);
    const collected = collectNearestWorldLoot(town, { x: 0.1, y: 0.1 });
    expect(collected.collected).toBe(true);
    expect(collected.gameplay.toast?.target).toEqual({
      itemId: "monster-fang",
      page: "Pack",
    });
  });

  test("relic pickups emit a Boosts-targeted toast with relicId", () => {
    const base = createInitialGameplayState();
    const relicPickup = base.itemPickups[0];
    expect(relicPickup).toBeDefined();
    if (!relicPickup) return;

    const step = stepGameplayLoop(
      { ...base, enemies: [], toast: null },
      relicPickup.point,
      false,
      0.016,
      (p) => p,
    );
    expect(step.gameplay.toast?.target).toEqual({
      page: "Boosts",
      relicId: relicPickup.item.id,
    });
  });

  test("equipping a world weapon emits a Weapons-targeted toast", () => {
    const baseWeapon = Object.values(WEAPON_BASE_CATALOG)[0];
    expect(baseWeapon).toBeDefined();
    if (!baseWeapon) return;

    let state = createInitialGameplayState();
    state = spawnWorldWeaponPickup(state, baseWeapon.id, { x: 0, y: 0 });
    const finds = nearbyGear(state, { x: 0, y: 0 });
    const find = finds[0];
    expect(find).toBeDefined();
    if (!find) return;

    const result = takeGear(state, { x: 0, y: 0 }, find.id, {
      kind: "equip",
      slot: 2,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.gameplay.toast?.target).toEqual({
      page: "Weapons",
      weaponBaseId: baseWeapon.id,
      weaponInstanceId: result.weapon?.instanceId,
    });
  });
});
