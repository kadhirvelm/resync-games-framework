import type { ActiveAbilityDefinition } from "../abilities";
import {
  type ActionBindingsConfig,
  DEFAULT_ACTION_BINDINGS,
  getActionKeyLabelForContent,
} from "../actionBindings";
import {
  getEquippedAbilityInSlot,
  setEquippedAbilityAtSlot,
} from "../gameplayLoop";
import {
  type GameplayState,
  getHotbarSlotUnlockLevel,
  getUnlockedHotbarSlots,
  type HotbarSlotIndex,
  INK_NOVA_COOLDOWN_SECONDS,
  INK_NOVA_MANA_COST,
  INK_NOVA_RADIUS,
  isHotbarSlotUnlocked,
  isRunControllable,
  isWeaponHotbarSlot,
  WEAPON_HOTBAR_SLOT_INDICES,
  type WorldBoostPickup,
  type WorldItemPickup,
} from "../gameplayTypes";
import {
  addItemToBackpack,
  type BackpackItemDefinition,
  type BackpackStack,
  getBackpackState,
  ITEM_CATEGORY_LABELS,
  ITEM_RARITY_COLORS,
  removeFromBackpackSlot,
} from "../inventory";
import { validateEffectivePowerRecipe } from "../powerLab/validation";
import type { GridPoint } from "../wandererSimulation";
import { getWeaponBaseById, getWeaponGemById } from "./catalog";
import {
  checkGemCompatibilityForMovement,
  checkGemCompatibilityForWeapon,
  checkGemUnslotSafety,
  compileWeaponToRecipe,
  equipWeaponToSlot,
  getMovementGemSockets,
  getWeaponArsenal,
  grantGemToPouch,
  grantWeaponToArsenal,
  installGemIntoMovement,
  installGemIntoWeapon,
  MOVEMENT_WEAPON_TARGET_ID,
  spawnWorldGemPickup,
  spawnWorldWeaponPickup,
} from "./runtime";
import {
  WEAPON_GEM_SOCKET_INDICES,
  type WeaponBaseDefinition,
  type WeaponGemDefinition,
  type WeaponGemSocketIndex,
  type WeaponGemSockets,
  type WeaponInstance,
  type WorldGemPickup,
} from "./types";

export type Find = { id: string; distance: number } & (
  | { kind: "ability"; def: ActiveAbilityDefinition }
  | { kind: "gem"; def: WeaponGemDefinition }
  | { kind: "weapon"; def: WeaponBaseDefinition; gems?: readonly string[] }
);
export type LootAction =
  | { kind: "keep" }
  | { kind: "equip"; slot: HotbarSlotIndex }
  | { kind: "install"; weaponId: string; socket: WeaponGemSocketIndex };

/** Builds the standard slotted `ActiveAbilityDefinition` for a boost-shrine ability (e.g. Ink Nova). */
function buildBoostAbilityDefinition(
  game: GameplayState,
  pickup: WorldBoostPickup,
): ActiveAbilityDefinition | undefined {
  if (
    pickup.boost.kind !== "ability" ||
    pickup.boost.abilityId !== "ink-nova"
  ) {
    return undefined;
  }
  return {
    color: pickup.boost.color,
    cooldownSeconds: INK_NOVA_COOLDOWN_SECONDS,
    description:
      "Unleashes a radial burst of sketchbook ink around you, damaging every nearby enemy.",
    effect: {
      color: pickup.boost.color,
      damageScale: Math.max(
        1,
        game.stats.inkNovaDamage / Math.max(1, game.stats.attackDamage),
      ),
      kind: "aoe-burst",
      radius: INK_NOVA_RADIUS,
    },
    id: "ink-nova",
    manaCost: INK_NOVA_MANA_COST,
    name: pickup.boost.name,
  };
}

/** Narrowing helper for world item pickups that carry a slotted `unlockAbility`. */
function readUnlockAbility(
  pickup: WorldItemPickup,
): ActiveAbilityDefinition | undefined {
  const candidate = pickup as WorldItemPickup & {
    unlockAbility?: ActiveAbilityDefinition;
  };
  return candidate.unlockAbility;
}

/** Reach radius (world units) for inspecting and selecting weapons, gems, and unlocked abilities with `[G]`. */
export const GEAR_INTERACT_RADIUS = 1.35;

import { WORLD_LOOT_INTERACT_RADIUS } from "../wildsLoot";

/** Preview/selection radius (world units) for highlighting treasures, supplies, relics, boosts, and forage spots. */
export const WORLD_PICKUP_PREVIEW_RADIUS = WORLD_LOOT_INTERACT_RADIUS;

/** Unified bottom-HUD prompt descriptor for non-gear world pickups. */
export interface WorldPickupPrompt {
  accentColor: string;
  distance: number;
  id: string;
  kind: "boost" | "forage" | "item" | "loot";
  label: string;
}

/** Stable drag-drop placement ID for storing a ground gem inside the Pack. */
export const PACK_DROP_PLACEMENT_ID = "pack-stash-gem";

const GEM_PACK_VALUES: Record<WeaponGemDefinition["rarity"], number> = {
  common: 20,
  epic: 85,
  rare: 55,
  relic: 120,
  uncommon: 35,
};

/**
 * Converts a `WeaponGemDefinition` into a storable `BackpackItemDefinition`
 * under the dedicated `"gem"` Pack category.
 * @param gemDef - Weapon gem blueprint
 * @returns Backpack item blueprint referencing the gem via `metadata.gemId`
 */
export function gemDefToBackpackItem(
  gemDef: WeaponGemDefinition,
): BackpackItemDefinition {
  return {
    baseValue: GEM_PACK_VALUES[gemDef.rarity] ?? 35,
    category: "gem",
    color: gemDef.color,
    description: gemDef.description,
    droppable: true,
    id: gemDef.id,
    loreNote: `Compatible with ${gemDef.compatibleFamilies.join(" / ")} weapons.`,
    maxStack: 10,
    metadata: { gemId: gemDef.id },
    name: gemDef.name,
    rarity: gemDef.rarity,
    sellable: true,
    tags: ["weapon-gem", ...gemDef.compatibleFamilies],
    tradable: true,
  };
}

/**
 * Extracts the underlying `WeaponGemDefinition` id from a backpack stack if
 * that stack represents a stored weapon gem.
 * @param stack - Occupied backpack slot
 * @returns Canonical `gem:*` ID or `null`
 */
export function getGemIdFromBackpackStack(stack: BackpackStack): string | null {
  if (stack.definition.category !== "gem") return null;
  const metaGemId = stack.definition.metadata?.gemId;
  if (typeof metaGemId === "string" && getWeaponGemById(metaGemId)) {
    return metaGemId;
  }
  return getWeaponGemById(stack.itemId) ? stack.itemId : null;
}

/**
 * Checks whether the player's Pack currently has room to store 1 copy of `gemDef`.
 * @param game - Active gameplay state
 * @param gemDef - Candidate weapon gem definition
 * @returns Compatibility verdict with human-readable reason when full
 */
export function canPackStoreGem(
  game: GameplayState,
  gemDef: WeaponGemDefinition,
): { allowed: boolean; reason?: string } {
  const probe = addItemToBackpack(
    getBackpackState(game),
    gemDefToBackpackItem(gemDef),
    1,
  );
  if (probe.added <= 0) {
    return { allowed: false, reason: "Pack is full" };
  }
  return { allowed: true };
}

/**
 * Removes 1 stored weapon gem from a Pack slot and drops it into the world as
 * a real `WorldGemPickup` so stored gems can be equipped or shared safely.
 * @param game - Active gameplay state
 * @param slotIndex - Backpack slot index containing the stored gem
 * @param point - World position where the gem pickup should spawn
 * @param resolvePoint - Optional collision resolver keeping the drop out of walls
 * @returns Result containing updated state and the spawned gem pickup ID
 */
export function takeGemFromPackToGround(
  game: GameplayState,
  slotIndex: number,
  point: GridPoint,
  resolvePoint?: (point: GridPoint) => GridPoint,
):
  | { ok: false; gameplay: GameplayState; message: string }
  | {
      ok: true;
      gameplay: GameplayState;
      gemDef: WeaponGemDefinition;
      gemPickupId: string;
      message: string;
    } {
  const bag = getBackpackState(game);
  const stack = bag.slots[slotIndex];
  if (!stack) {
    return {
      gameplay: game,
      message: "That Pack slot is empty.",
      ok: false,
    };
  }
  const gemId = getGemIdFromBackpackStack(stack);
  const gemDef = gemId ? getWeaponGemById(gemId) : undefined;
  if (!gemDef) {
    return {
      gameplay: game,
      message: "That item is not a weapon gem.",
      ok: false,
    };
  }
  const removed = removeFromBackpackSlot(bag, slotIndex, 1);
  if (!removed.ok) {
    return {
      gameplay: game,
      message: "Could not remove gem from Pack.",
      ok: false,
    };
  }
  const gemPickupId = `world-gem-${game.nextEffectId}`;
  const withGem = spawnWorldGemPickup(
    {
      ...game,
      backpack: removed.backpack,
    },
    gemDef.id,
    point,
    resolvePoint,
  );
  return {
    gameplay: withGem,
    gemDef,
    gemPickupId,
    message: `Took ${gemDef.name} from Pack.`,
    ok: true,
  };
}

/** Return reachable gear (weapons, gems, and spawned abilities) in stable distance order, without taking ownership. */
export function nearbyGear(game: GameplayState, position: GridPoint): Find[] {
  const finds: Find[] = [];
  if (!isRunControllable(game.runStatus)) return finds;
  for (const drop of [
    ...(game.gemPickups ?? []),
    ...(game.weaponPickups ?? []),
  ]) {
    const distance = Math.hypot(
      drop.point.x - position.x,
      drop.point.y - position.y,
    );
    if (!(distance <= GEAR_INTERACT_RADIUS)) continue;
    const common = { distance, id: drop.id };
    if ("gemId" in drop) {
      const def = getWeaponGemById(drop.gemId);
      if (def) finds.push({ ...common, def, kind: "gem" });
    } else {
      const def = getWeaponBaseById(drop.baseId);
      if (def)
        finds.push({
          ...common,
          def,
          gems: drop.preInstalledGemIds,
          kind: "weapon",
        });
    }
  }
  for (const pickup of game.itemPickups ?? []) {
    const unlockAbility = readUnlockAbility(pickup);
    if (!unlockAbility) continue;
    const distance = Math.hypot(
      pickup.point.x - position.x,
      pickup.point.y - position.y,
    );
    if (!(distance <= GEAR_INTERACT_RADIUS)) continue;
    finds.push({
      def: unlockAbility,
      distance,
      id: pickup.id,
      kind: "ability",
    });
  }
  for (const pickup of game.boostPickups ?? []) {
    const boostAbility = buildBoostAbilityDefinition(game, pickup);
    if (!boostAbility) continue;
    const distance = Math.hypot(
      pickup.point.x - position.x,
      pickup.point.y - position.y,
    );
    if (!(distance <= GEAR_INTERACT_RADIUS)) continue;
    finds.push({
      def: boostAbility,
      distance,
      id: pickup.id,
      kind: "ability",
    });
  }
  return finds.sort((a, b) => a.distance - b.distance);
}

/**
 * Returns the nearest non-gear world pickup (treasure, supply, consumable, relic,
 * boost shrine, or forage/fountain) within `WORLD_PICKUP_PREVIEW_RADIUS` so its
 * title renders strictly in the bottom `[G]` bar matching the gem UX.
 * @param game - Active gameplay state
 * @param position - Current player world position
 * @returns Nearest prompt descriptor, or `null` when nothing is in range
 */
export function findNearestWorldPrompt(
  game: GameplayState,
  position: GridPoint,
): WorldPickupPrompt | null {
  if (!isRunControllable(game.runStatus)) return null;
  let best: WorldPickupPrompt | null = null;
  const consider = (candidate: WorldPickupPrompt) => {
    if (!best || candidate.distance < best.distance) best = candidate;
  };

  for (const pickup of game.lootPickups ?? []) {
    const distance = Math.hypot(
      pickup.point.x - position.x,
      pickup.point.y - position.y,
    );
    if (distance > WORLD_PICKUP_PREVIEW_RADIUS) continue;
    const qtyText = pickup.quantity > 1 ? ` ×${pickup.quantity}` : "";
    const categoryLabel = ITEM_CATEGORY_LABELS[pickup.definition.category];
    consider({
      accentColor:
        pickup.definition.color ??
        ITEM_RARITY_COLORS[pickup.definition.rarity ?? "common"],
      distance,
      id: pickup.id,
      kind: "loot",
      label: `${categoryLabel} · ${pickup.definition.name}${qtyText} → Pack`,
    });
  }

  for (const pickup of game.itemPickups ?? []) {
    if (readUnlockAbility(pickup)) continue;
    const distance = Math.hypot(
      pickup.point.x - position.x,
      pickup.point.y - position.y,
    );
    if (distance > WORLD_PICKUP_PREVIEW_RADIUS) continue;
    const guardian = pickup.guardianId
      ? game.enemies.find((e) => e.id === pickup.guardianId)
      : undefined;
    const deferDying =
      !guardian &&
      pickup.guardianId &&
      game.dyingEnemies.some(
        (d) => d.enemyId === pickup.guardianId && d.deferDropUntilComplete,
      );
    let label = `Relic · ${pickup.item.name} (${pickup.item.shortTag}) → Boosts`;
    if (guardian) {
      label = `Defeat ${guardian.name} · Relic: ${pickup.item.name}`;
    } else if (deferDying) {
      label = `Guardian fading · Relic: ${pickup.item.name}`;
    }
    consider({
      accentColor: pickup.item.color,
      distance,
      id: pickup.id,
      kind: "item",
      label,
    });
  }

  for (const pickup of game.boostPickups ?? []) {
    // Ability boosts (e.g. Ink Nova) flow through `nearbyGear` -> [G] drag-to-slot.
    if (pickup.boost.kind === "ability") continue;
    const distance = Math.hypot(
      pickup.point.x - position.x,
      pickup.point.y - position.y,
    );
    if (distance > WORLD_PICKUP_PREVIEW_RADIUS) continue;
    const isLocked =
      pickup.boost.kind === "evolution" &&
      game.affinityPath !== null &&
      pickup.boost.affinity !== game.affinityPath;
    consider({
      accentColor: pickup.boost.color,
      distance,
      id: pickup.id,
      kind: "boost",
      label: isLocked ? `${pickup.boost.name} (Locked)` : pickup.boost.name,
    });
  }

  for (const spot of game.foragePickups ?? []) {
    const distance = Math.hypot(
      spot.point.x - position.x,
      spot.point.y - position.y,
    );
    if (distance > WORLD_PICKUP_PREVIEW_RADIUS) continue;
    const isFountain = spot.name.toLowerCase().includes("fountain");
    consider({
      accentColor: isFountain ? "#38bdf8" : "#22c55e",
      distance,
      id: spot.id,
      kind: "forage",
      label: isFountain
        ? "Healing Fountain · Full HP & MP"
        : `${spot.name} (+${spot.healAmount} HP)`,
    });
  }

  return best;
}

/** Prefer an equipped compatible weapon and open socket, then unlocked weapon slots. */
export function suggestedTarget(game: GameplayState, find: Find) {
  const weapons = getWeaponArsenal(game).weapons;
  const unlockedSlots = getUnlockedHotbarSlots(game);
  const equipped = unlockedSlots
    .map((slot) => weapons.find((w) => w.equippedSlot === slot))
    .filter((w): w is WeaponInstance => !!w);
  const slot =
    unlockedSlots.find(
      (i) =>
        !getEquippedAbilityInSlot(game, i) &&
        !equipped.some((w) => w.equippedSlot === i),
    ) ?? 0;
  if (find.kind === "gem") {
    for (const occupied of [false, true])
      for (const weapon of equipped)
        for (const socket of WEAPON_GEM_SOCKET_INDICES) {
          if (
            Boolean(weapon.sockets[socket]) === occupied &&
            checkGemCompatibilityForWeapon(weapon, find.def, socket).allowed
          )
            return { slot, socket, weaponId: weapon.instanceId };
        }
  }
  return {
    slot,
    socket: 0 as WeaponGemSocketIndex,
    weaponId: equipped[0]?.instanceId ?? "",
  };
}

/** Result summarizing which gems carry over vs. drop when swapping a weapon. */
export interface GemCarryoverResult {
  gameplay: GameplayState;
  kept: WeaponGemDefinition[];
  lost: WeaponGemDefinition[];
  weapon: WeaponInstance;
}

/**
 * Transfers as many legally compatible gems as possible from `sourceWeapon`
 * into open sockets on `targetWeapon` using a multi-pass loop (so gems whose
 * prerequisites are carried earlier also fit). Enforces all family, duplicate,
 * conflict, prerequisite, and 3-socket rules via `installGemIntoWeapon`.
 * @param gameplay - Working gameplay state holding `targetWeapon`
 * @param sourceWeapon - Previous weapon being replaced and dropped
 * @param targetWeapon - Newly picked up weapon receiving compatible gems
 * @returns Updated gameplay state, final target weapon, and `kept`/`lost` gem lists
 */
export function carryOverGemsBetweenWeapons(
  gameplay: GameplayState,
  sourceWeapon: WeaponInstance,
  targetWeapon: WeaponInstance,
): GemCarryoverResult {
  const sourceGems = WEAPON_GEM_SOCKET_INDICES.map((idx) => {
    const sock = sourceWeapon.sockets[idx];
    return sock ? getWeaponGemById(sock.gemId) : undefined;
  }).filter((gem): gem is WeaponGemDefinition => Boolean(gem));

  if (sourceGems.length === 0) {
    return {
      gameplay,
      kept: [],
      lost: [],
      weapon: targetWeapon,
    };
  }

  let working = gameplay;
  let updatedTarget = targetWeapon;
  let remaining = [...sourceGems];
  const kept: WeaponGemDefinition[] = [];

  // Multi-pass fixed-point loop so prerequisites installed earlier unblock later gems
  let progressed = true;
  while (progressed && remaining.length > 0) {
    progressed = false;
    const stillRemaining: WeaponGemDefinition[] = [];
    for (const gemDef of remaining) {
      const openIdx = WEAPON_GEM_SOCKET_INDICES.find(
        (idx) => updatedTarget.sockets[idx] === null,
      );
      if (openIdx === undefined) {
        stillRemaining.push(gemDef);
        continue;
      }
      const grant = grantGemToPouch(working, gemDef.id);
      if (!grant.gem) {
        stillRemaining.push(gemDef);
        continue;
      }
      const installed = installGemIntoWeapon(
        grant.gameplay,
        updatedTarget.instanceId,
        grant.gem.instanceId,
        openIdx,
      );
      if (installed.ok) {
        working = installed.gameplay;
        const found = getWeaponArsenal(working).weapons.find(
          (w) => w.instanceId === updatedTarget.instanceId,
        );
        if (found) updatedTarget = found;
        kept.push(gemDef);
        progressed = true;
      } else {
        stillRemaining.push(gemDef);
      }
    }
    remaining = stillRemaining;
  }

  // Clear temporary pouch grants created during carryover attempts
  const finalArsenal = getWeaponArsenal(working);
  return {
    gameplay: {
      ...working,
      weaponArsenal: {
        ...finalArsenal,
        gemPouch: [],
      },
    },
    kept,
    lost: remaining,
    weapon: updatedTarget,
  };
}

/**
 * Pure preview helper returning which gems would carry over vs. drop when
 * equipping `find` over `sourceWeapon`.
 * @param game - Current gameplay state
 * @param sourceWeapon - Currently equipped weapon in the target slot
 * @param find - Candidate ground weapon pickup
 * @returns Lists of gems kept and gems lost
 */
export function previewGemCarryover(
  game: GameplayState,
  sourceWeapon: WeaponInstance,
  find: Extract<Find, { kind: "weapon" }>,
): { kept: WeaponGemDefinition[]; lost: WeaponGemDefinition[] } {
  const grant = grantWeaponToArsenal(game, find.def.id, {
    preInstalledGemIds: find.gems,
  });
  if (!grant.weapon) {
    return { kept: [], lost: [] };
  }
  const res = carryOverGemsBetweenWeapons(
    grant.gameplay,
    sourceWeapon,
    grant.weapon,
  );
  return { kept: res.kept, lost: res.lost };
}

/** Stage one named drop on a copy. Re-run at confirmation to reject stale, distant or incompatible choices atomically. */
export function takeGear(
  game: GameplayState,
  position: GridPoint,
  id: string,
  action: LootAction,
  actionBindings: ActionBindingsConfig = DEFAULT_ACTION_BINDINGS,
):
  | { ok: false; message: string; gameplay: GameplayState }
  | {
      ok: true;
      message: string;
      gameplay: GameplayState;
      keptGems?: WeaponGemDefinition[];
      lostGems?: WeaponGemDefinition[];
      weapon?: WeaponInstance;
    } {
  const fail = (message: string) => ({
    gameplay: game,
    message,
    ok: false as const,
  });
  const find = nearbyGear(game, position).find((f) => f.id === id);
  if (!find) return fail("That find is no longer in reach.");
  let next: GameplayState;
  let weapon: WeaponInstance | undefined;
  let message: string;
  let keptGems: WeaponGemDefinition[] = [];
  let lostGems: WeaponGemDefinition[] = [];
  if (find.kind === "gem") {
    if (action.kind === "keep") {
      const itemDef = gemDefToBackpackItem(find.def);
      const added = addItemToBackpack(getBackpackState(game), itemDef, 1);
      if (added.added <= 0) {
        return fail("Your Pack is full.");
      }
      next = {
        ...game,
        backpack: added.backpack,
        gemPickups: game.gemPickups?.filter((g) => g.id !== id),
      };
      message = "Stored in your Pack.";
      return {
        gameplay: {
          ...next,
          toast: {
            accentColor: find.def.color,
            body: message,
            id: `gear:pack:${find.id}`,
            remainingSeconds: 3,
            target: {
              itemId: find.def.id,
              page: "Pack",
            },
            title: find.def.name,
          },
        },
        message,
        ok: true,
      };
    }
    if (action.kind !== "install") return fail("Choose a weapon socket.");
    if (!WEAPON_GEM_SOCKET_INDICES.includes(action.socket))
      return fail("Select a valid socket.");
    if (action.weaponId === MOVEMENT_WEAPON_TARGET_ID) {
      const moveRes = installGemIntoMovement(game, find.def.id, action.socket);
      if (!moveRes.ok) return fail(moveRes.message);
      next = {
        ...moveRes.gameplay,
        gemPickups: game.gemPickups?.filter((g) => g.id !== id),
      };
      message = moveRes.message;
    } else {
      const grant = grantGemToPouch(game, find.def.id);
      if (!grant.gem) return fail("Choose a weapon socket.");
      const result = installGemIntoWeapon(
        grant.gameplay,
        action.weaponId,
        grant.gem.instanceId,
        action.socket,
      );
      if (!result.ok) return fail(result.message);
      const updatedArsenal = getWeaponArsenal(result.gameplay);
      // Equip-or-lose: any displaced gem is discarded rather than stashed in a pouch
      next = {
        ...result.gameplay,
        gemPickups: game.gemPickups?.filter((g) => g.id !== id),
        weaponArsenal: {
          ...updatedArsenal,
          gemPouch: [],
        },
      };
      weapon = updatedArsenal.weapons.find(
        (w) => w.instanceId === action.weaponId,
      );
      message = result.message;
    }
  } else if (find.kind === "ability") {
    if (action.kind !== "equip") return fail("Choose a hotbar slot.");
    if (!isWeaponHotbarSlot(action.slot))
      return fail("Select a valid hotbar slot.");
    if (!isHotbarSlotUnlocked(game, action.slot))
      return fail(
        `Unlocks at Lv. ${getHotbarSlotUnlockLevel(action.slot)} evolution.`,
      );
    const currentArsenal = getWeaponArsenal(game);
    const prevEquipped = currentArsenal.weapons.find(
      (w) => w.equippedSlot === action.slot,
    );
    const pickupPoint =
      game.itemPickups.find((p) => p.id === id)?.point ??
      game.boostPickups.find((b) => b.id === id)?.point ??
      position;
    const cleanedArsenal = {
      ...currentArsenal,
      weapons: currentArsenal.weapons.filter(
        (w) => w.equippedSlot !== action.slot,
      ),
    };
    const nextUnlocked =
      find.def.id === "ink-nova" && !game.unlockedAbilities.includes("ink-nova")
        ? [...game.unlockedAbilities, "ink-nova" as const]
        : game.unlockedAbilities;
    let slotted = setEquippedAbilityAtSlot(
      {
        ...game,
        boostPickups: game.boostPickups.filter((b) => b.id !== id),
        itemPickups: game.itemPickups.filter((p) => p.id !== id),
        unlockedAbilities: nextUnlocked,
        weaponArsenal: cleanedArsenal,
      },
      action.slot,
      find.def,
    );
    if (prevEquipped) {
      const prevGemIds = prevEquipped.sockets
        .filter((s): s is NonNullable<typeof s> => s !== null)
        .map((s) => s.gemId);
      slotted = spawnWorldWeaponPickup(
        slotted,
        prevEquipped.baseId,
        pickupPoint,
        prevGemIds.length > 0 ? prevGemIds : undefined,
      );
    }
    next = slotted;
    const slotLabel = getActionKeyLabelForContent(
      actionBindings.slotOrder,
      actionBindings.keybinds,
      action.slot,
    );
    message = prevEquipped
      ? `Equipped on ${slotLabel} (dropped ${prevEquipped.name}).`
      : `Equipped on ${slotLabel}.`;
  } else {
    if (action.kind !== "equip") return fail("Choose a hotbar slot.");
    const grant = grantWeaponToArsenal(game, find.def.id, {
      preInstalledGemIds: find.gems,
    });
    if (!grant.weapon) return fail("Choose a hotbar slot.");
    if (!isWeaponHotbarSlot(action.slot))
      return fail("Select a valid hotbar slot.");
    if (!isHotbarSlotUnlocked(game, action.slot))
      return fail(
        `Unlocks at Lv. ${getHotbarSlotUnlockLevel(action.slot)} evolution.`,
      );
    weapon = grant.weapon;
    const prevEquipped = getWeaponArsenal(game).weapons.find(
      (w) => w.equippedSlot === action.slot,
    );
    let workingState = grant.gameplay;
    if (prevEquipped) {
      const carryover = carryOverGemsBetweenWeapons(
        workingState,
        prevEquipped,
        weapon,
      );
      workingState = carryover.gameplay;
      weapon = carryover.weapon;
      keptGems = carryover.kept;
      lostGems = carryover.lost;
    }
    const pickupPoint =
      game.weaponPickups?.find((w) => w.id === id)?.point ?? position;
    const equippedState = equipWeaponToSlot(
      workingState,
      weapon.instanceId,
      action.slot,
    );
    const updatedArsenal = getWeaponArsenal(equippedState);
    // Drop any replaced weapon onto the ground where the new pickup was found
    // (preserving any gems that could not carry over without duplicating kept ones).
    next = {
      ...equippedState,
      weaponArsenal: {
        ...updatedArsenal,
        gemPouch: [],
        weapons: updatedArsenal.weapons.filter((w) => w.equippedSlot !== null),
      },
      weaponPickups: game.weaponPickups?.filter((w) => w.id !== id),
    };
    if (prevEquipped) {
      const droppedGemIds = lostGems.map((g) => g.id);
      next = spawnWorldWeaponPickup(
        next,
        prevEquipped.baseId,
        pickupPoint,
        droppedGemIds.length > 0 ? droppedGemIds : undefined,
      );
    }
    const slotLabel = getActionKeyLabelForContent(
      actionBindings.slotOrder,
      actionBindings.keybinds,
      action.slot,
    );
    const parts = [`Equipped on ${slotLabel}.`];
    if (prevEquipped) {
      parts.push(`Dropped ${prevEquipped.name} on the ground.`);
    }
    if (keptGems.length > 0) {
      parts.push(`Kept ${keptGems.map((g) => g.name).join(", ")}.`);
    }
    if (lostGems.length > 0) {
      parts.push(
        `Left ${lostGems.map((g) => g.name).join(", ")} on ${prevEquipped?.name ?? "old weapon"}.`,
      );
    }
    message = parts.join(" ");
  }
  if (weapon) {
    const issue = validateEffectivePowerRecipe(
      compileWeaponToRecipe(weapon),
      game,
      { entryPath: "ui" },
    ).blockingDiagnostics[0];
    if (issue) return fail(issue.message);
  }
  return {
    gameplay: {
      ...next,
      toast: {
        accentColor: find.def.color,
        body: message,
        id: `gear:${find.kind}:${find.id}:${weapon?.instanceId ?? "none"}`,
        remainingSeconds: 3,
        target:
          find.kind === "weapon"
            ? {
                page: "Weapons",
                weaponBaseId: find.def.id,
                weaponInstanceId: weapon?.instanceId,
              }
            : {
                gemId: find.def.id,
                page: "Weapons",
                socketIndex:
                  action.kind === "install" ? action.socket : undefined,
                weaponBaseId: weapon?.baseId,
                weaponInstanceId: weapon?.instanceId,
              },
        title: find.def.name,
      },
    },
    keptGems,
    lostGems,
    message,
    ok: true,
    weapon,
  };
}

/**
 * Extracts one pre-installed gem out of a reachable `WorldWeaponPickup` and
 * drops it beside the weapon as a standalone `WorldGemPickup` so the player
 * can inspect and socket it without replacing their equipped weapon.
 * Preserves per-player boss-drop privacy (`boss-gem-*` prefix when extracted
 * from a `boss-wpn-*` pickup) and enforces Power Lab prerequisite safety.
 * @param game - Current gameplay state
 * @param position - Current player world position
 * @param weaponPickupId - Ground weapon pickup ID to extract from
 * @param gemIndex - Index inside `preInstalledGemIds` (`0..2`)
 * @param resolvePoint - Optional collision resolver keeping the spawned gem out of walls
 * @returns Operation result with updated state, spawned gem pickup ID, and status message
 */
export function extractGemFromWeaponDrop(
  game: GameplayState,
  position: GridPoint,
  weaponPickupId: string,
  gemIndex: number,
  resolvePoint?: (point: GridPoint) => GridPoint,
):
  | { ok: false; gameplay: GameplayState; message: string }
  | {
      ok: true;
      gameplay: GameplayState;
      gemDef: WeaponGemDefinition;
      gemPickupId: string;
      message: string;
    } {
  const fail = (message: string) => ({
    gameplay: game,
    message,
    ok: false as const,
  });
  if (!isRunControllable(game.runStatus)) {
    return fail("Cannot extract gems right now.");
  }
  const pickup = (game.weaponPickups ?? []).find(
    (w) => w.id === weaponPickupId,
  );
  if (!pickup) {
    return fail("That weapon drop is no longer on the ground.");
  }
  const distance = Math.hypot(
    pickup.point.x - position.x,
    pickup.point.y - position.y,
  );
  if (!(distance <= GEAR_INTERACT_RADIUS)) {
    return fail("Move closer to extract a gem from this drop.");
  }
  const gemIds = pickup.preInstalledGemIds ?? [];
  if (
    !Number.isInteger(gemIndex) ||
    gemIndex < 0 ||
    gemIndex >= gemIds.length
  ) {
    return fail("That gem is no longer on this drop.");
  }
  const gemId = gemIds[gemIndex];
  const gemDef = gemId ? getWeaponGemById(gemId) : undefined;
  const baseDef = getWeaponBaseById(pickup.baseId);
  if (!gemDef || !baseDef) {
    return fail("Unknown gem or weapon blueprint.");
  }

  // Build a synthetic WeaponInstance to enforce Power Lab prerequisite rules.
  if (gemIndex <= 2) {
    const sockets: WeaponGemSockets = [null, null, null];
    for (const sIdx of WEAPON_GEM_SOCKET_INDICES) {
      const id = gemIds[sIdx];
      if (id && getWeaponGemById(id)) {
        sockets[sIdx] = { gemId: id, instanceId: `drop-gem-${sIdx}` };
      }
    }
    const syntheticWeapon: WeaponInstance = {
      baseId: baseDef.id,
      color: baseDef.color,
      equippedSlot: null,
      family: baseDef.family,
      instanceId: "drop-preview",
      name: baseDef.name,
      sockets,
      weaponKey: baseDef.weaponKey,
    };
    const safety = checkGemUnslotSafety(
      syntheticWeapon,
      gemIndex as WeaponGemSocketIndex,
    );
    if (!safety.allowed) {
      return fail(safety.reason);
    }
  }

  const remainingGemIds = gemIds.filter((_, idx) => idx !== gemIndex);
  const nextWeaponPickups = (game.weaponPickups ?? []).map((w) =>
    w.id === weaponPickupId
      ? {
          ...w,
          preInstalledGemIds:
            remainingGemIds.length > 0 ? remainingGemIds : undefined,
        }
      : w,
  );

  // Offset the extracted gem slightly off the weapon pedestal toward the player so
  // both pickups remain visually separated and guaranteed within interact reach.
  const dx = position.x - pickup.point.x;
  const dy = position.y - pickup.point.y;
  const angle = distance > 0.35 ? Math.atan2(dy, dx) : gemIndex * 1.45 - 0.65;
  const rawGemPoint: GridPoint = {
    x: pickup.point.x + Math.cos(angle) * 0.68,
    y: pickup.point.y + Math.sin(angle) * 0.68,
  };
  const gemPoint = resolvePoint ? resolvePoint(rawGemPoint) : rawGemPoint;
  const isBossDrop = weaponPickupId.startsWith("boss-wpn-");
  const gemPickupId = isBossDrop
    ? `boss-gem-extracted-${weaponPickupId}-${game.nextEffectId}`
    : `world-gem-${game.nextEffectId}`;
  const spawnedGem: WorldGemPickup = {
    gemId: gemDef.id,
    id: gemPickupId,
    point: { x: gemPoint.x, y: gemPoint.y },
  };
  const message = `Extracted ${gemDef.name} from ${baseDef.name}.`;

  return {
    gameplay: {
      ...game,
      gemPickups: [...(game.gemPickups ?? []), spawnedGem],
      nextEffectId: game.nextEffectId + 1,
      toast: {
        accentColor: gemDef.color,
        body: message,
        id: `extract:${weaponPickupId}:${gemDef.id}:${game.nextEffectId}`,
        remainingSeconds: 3,
        title: gemDef.name,
      },
      weaponPickups: nextWeaponPickups,
    },
    gemDef,
    gemPickupId,
    message,
    ok: true,
  };
}

/**
 * Computes all valid weapon and Movement socket destinations for dragging a
 * single pre-installed gem directly off a reachable ground weapon drop.
 * @param game - Current gameplay state
 * @param position - Current player world position
 * @param weaponPickupId - Ground weapon pickup ID holding the gem
 * @param gemIndex - Index inside `preInstalledGemIds` (`0..2`)
 * @param actionBindings - Current action keybinds and slot order
 * @returns Ordered list of socket `Placement` targets (with `blocked` reasons when invalid)
 */
export function gearPlacementsForDropGem(
  game: GameplayState,
  position: GridPoint,
  weaponPickupId: string,
  gemIndex: number,
  actionBindings: ActionBindingsConfig = DEFAULT_ACTION_BINDINGS,
): Placement[] {
  if (!isRunControllable(game.runStatus)) return [];
  const pickup = (game.weaponPickups ?? []).find(
    (w) => w.id === weaponPickupId,
  );
  if (!pickup) return [];
  const distance = Math.hypot(
    pickup.point.x - position.x,
    pickup.point.y - position.y,
  );
  if (!(distance <= GEAR_INTERACT_RADIUS)) return [];
  const gemIds = pickup.preInstalledGemIds ?? [];
  const gemId = gemIds[gemIndex];
  const gemDef = gemId ? getWeaponGemById(gemId) : undefined;
  const baseDef = getWeaponBaseById(pickup.baseId);
  if (!gemDef || !baseDef) return [];

  let unslotBlockedReason: string | undefined;
  if (gemIndex >= 0 && gemIndex <= 2) {
    const sockets: WeaponGemSockets = [null, null, null];
    for (const sIdx of WEAPON_GEM_SOCKET_INDICES) {
      const id = gemIds[sIdx];
      if (id && getWeaponGemById(id)) {
        sockets[sIdx] = { gemId: id, instanceId: `drop-gem-${sIdx}` };
      }
    }
    const syntheticWeapon: WeaponInstance = {
      baseId: baseDef.id,
      color: baseDef.color,
      equippedSlot: null,
      family: baseDef.family,
      instanceId: "drop-preview",
      name: baseDef.name,
      sockets,
      weaponKey: baseDef.weaponKey,
    };
    const safety = checkGemUnslotSafety(
      syntheticWeapon,
      gemIndex as WeaponGemSocketIndex,
    );
    if (!safety.allowed) {
      unslotBlockedReason = safety.reason;
    }
  }

  const arsenal = getWeaponArsenal(game);
  const equippedWeapons = arsenal.weapons.filter(
    (w) => w.equippedSlot !== null,
  );
  const targets: Placement[] = [];
  for (const weapon of equippedWeapons) {
    for (const socket of WEAPON_GEM_SOCKET_INDICES) {
      const installed = weapon.sockets[socket];
      const occupant = installed && getWeaponGemById(installed.gemId)?.name;
      const compat = checkGemCompatibilityForWeapon(weapon, gemDef, socket);
      targets.push({
        action: { kind: "install", socket, weaponId: weapon.instanceId },
        blocked:
          unslotBlockedReason ?? (compat.allowed ? undefined : compat.reason),
        id: `${weapon.instanceId}-${socket}`,
        label: `${weapon.name} · Socket ${socket + 1}`,
        occupant: occupant || undefined,
        weapon,
      });
    }
  }

  if (game.equippedMovementAbility?.powerRecipe) {
    const moveSockets = getMovementGemSockets(game);
    const moveKeyLabel = getActionKeyLabelForContent(
      actionBindings.slotOrder,
      actionBindings.keybinds,
      "movement",
    );
    for (const socket of WEAPON_GEM_SOCKET_INDICES) {
      const sock = moveSockets[socket];
      const occupant = sock ? getWeaponGemById(sock.gemId)?.name : undefined;
      const compat = checkGemCompatibilityForMovement(game, gemDef, socket);
      targets.push({
        action: {
          kind: "install",
          socket,
          weaponId: MOVEMENT_WEAPON_TARGET_ID,
        },
        blocked:
          unslotBlockedReason ?? (compat.allowed ? undefined : compat.reason),
        id: `install:${MOVEMENT_WEAPON_TARGET_ID}:${socket}`,
        label: `${moveKeyLabel} · ${game.equippedMovementAbility.name} · Socket ${socket + 1}`,
        occupant,
      });
    }
  }

  return targets;
}

/**
 * Atomically extracts one pre-installed gem from a reachable ground weapon drop
 * and installs it directly into an equipped weapon socket (or Movement socket),
 * enforcing prerequisite safety on the drop and Power Lab compatibility on the target.
 * @param game - Current gameplay state
 * @param position - Current player world position
 * @param weaponPickupId - Ground weapon pickup ID holding the gem
 * @param gemIndex - Index inside `preInstalledGemIds` (`0..2`)
 * @param targetWeaponId - Equipped weapon instance ID or `MOVEMENT_WEAPON_TARGET_ID`
 * @param targetSocket - Destination socket index (`0..2`)
 * @returns Updated gameplay state, installed gem definition, and status message
 */
export function extractAndInstallGemFromWeaponDrop(
  game: GameplayState,
  position: GridPoint,
  weaponPickupId: string,
  gemIndex: number,
  targetWeaponId: string,
  targetSocket: WeaponGemSocketIndex,
):
  | { ok: false; gameplay: GameplayState; message: string }
  | {
      ok: true;
      gameplay: GameplayState;
      gemDef: WeaponGemDefinition;
      message: string;
      weapon?: WeaponInstance;
    } {
  const fail = (message: string) => ({
    gameplay: game,
    message,
    ok: false as const,
  });
  if (!isRunControllable(game.runStatus)) {
    return fail("Cannot extract gems right now.");
  }
  if (!WEAPON_GEM_SOCKET_INDICES.includes(targetSocket)) {
    return fail("Select a valid socket.");
  }
  const pickup = (game.weaponPickups ?? []).find(
    (w) => w.id === weaponPickupId,
  );
  if (!pickup) {
    return fail("That weapon drop is no longer on the ground.");
  }
  const distance = Math.hypot(
    pickup.point.x - position.x,
    pickup.point.y - position.y,
  );
  if (!(distance <= GEAR_INTERACT_RADIUS)) {
    return fail("Move closer to extract a gem from this drop.");
  }
  const gemIds = pickup.preInstalledGemIds ?? [];
  if (
    !Number.isInteger(gemIndex) ||
    gemIndex < 0 ||
    gemIndex >= gemIds.length
  ) {
    return fail("That gem is no longer on this drop.");
  }
  const gemId = gemIds[gemIndex];
  const gemDef = gemId ? getWeaponGemById(gemId) : undefined;
  const baseDef = getWeaponBaseById(pickup.baseId);
  if (!gemDef || !baseDef) {
    return fail("Unknown gem or weapon blueprint.");
  }

  if (gemIndex <= 2) {
    const sockets: WeaponGemSockets = [null, null, null];
    for (const sIdx of WEAPON_GEM_SOCKET_INDICES) {
      const id = gemIds[sIdx];
      if (id && getWeaponGemById(id)) {
        sockets[sIdx] = { gemId: id, instanceId: `drop-gem-${sIdx}` };
      }
    }
    const syntheticWeapon: WeaponInstance = {
      baseId: baseDef.id,
      color: baseDef.color,
      equippedSlot: null,
      family: baseDef.family,
      instanceId: "drop-preview",
      name: baseDef.name,
      sockets,
      weaponKey: baseDef.weaponKey,
    };
    const safety = checkGemUnslotSafety(
      syntheticWeapon,
      gemIndex as WeaponGemSocketIndex,
    );
    if (!safety.allowed) {
      return fail(safety.reason);
    }
  }

  let installedState: GameplayState;
  let updatedWeapon: WeaponInstance | undefined;
  let message: string;
  if (targetWeaponId === MOVEMENT_WEAPON_TARGET_ID) {
    const moveRes = installGemIntoMovement(game, gemDef.id, targetSocket);
    if (!moveRes.ok) return fail(moveRes.message);
    installedState = moveRes.gameplay;
    message = moveRes.message;
  } else {
    const grant = grantGemToPouch(game, gemDef.id);
    if (!grant.gem) return fail("Choose a weapon socket.");
    const installRes = installGemIntoWeapon(
      grant.gameplay,
      targetWeaponId,
      grant.gem.instanceId,
      targetSocket,
    );
    if (!installRes.ok) return fail(installRes.message);
    const updatedArsenal = getWeaponArsenal(installRes.gameplay);
    updatedWeapon = updatedArsenal.weapons.find(
      (w) => w.instanceId === targetWeaponId,
    );
    if (updatedWeapon) {
      const issue = validateEffectivePowerRecipe(
        compileWeaponToRecipe(updatedWeapon),
        game,
        { entryPath: "ui" },
      ).blockingDiagnostics[0];
      if (issue) return fail(issue.message);
    }
    installedState = {
      ...installRes.gameplay,
      weaponArsenal: {
        ...updatedArsenal,
        gemPouch: [],
      },
    };
    message = installRes.message;
  }

  const remainingGemIds = gemIds.filter((_, idx) => idx !== gemIndex);
  const nextWeaponPickups = (installedState.weaponPickups ?? []).map((w) =>
    w.id === weaponPickupId
      ? {
          ...w,
          preInstalledGemIds:
            remainingGemIds.length > 0 ? remainingGemIds : undefined,
        }
      : w,
  );

  return {
    gameplay: {
      ...installedState,
      toast: {
        accentColor: gemDef.color,
        body: `${message} (from ${baseDef.name})`,
        id: `extract-install:${weaponPickupId}:${gemDef.id}:${targetWeaponId}:${targetSocket}`,
        remainingSeconds: 3,
        target: {
          gemId: gemDef.id,
          page: "Weapons",
          socketIndex: targetSocket,
          weaponBaseId: updatedWeapon?.baseId,
          weaponInstanceId: updatedWeapon?.instanceId,
        },
        title: gemDef.name,
      },
      weaponPickups: nextWeaponPickups,
    },
    gemDef,
    message,
    ok: true,
    weapon: updatedWeapon,
  };
}

/** A stable destination shared by pointer, keyboard and tap previews. */
export interface Placement {
  id: string;
  action: Exclude<LootAction, { kind: "keep" }>;
  label: string;
  blocked?: string;
  occupant?: string;
  weapon?: WeaponInstance;
}

/** Resolve all visible targets through the real transaction, without changing ownership. */
export function gearPlacements(
  game: GameplayState,
  position: GridPoint,
  find: Find,
  actionBindings: ActionBindingsConfig = DEFAULT_ACTION_BINDINGS,
): Placement[] {
  const arsenal = getWeaponArsenal(game);
  const targets: Placement[] = [];
  if (find.kind === "weapon" || find.kind === "ability") {
    for (const slot of WEAPON_HOTBAR_SLOT_INDICES) {
      const weapon = arsenal.weapons.find((w) => w.equippedSlot === slot);
      const occupant =
        getEquippedAbilityInSlot(game, slot)?.name ?? weapon?.name;
      targets.push({
        action: { kind: "equip", slot },
        id: `slot-${slot}`,
        label: getActionKeyLabelForContent(
          actionBindings.slotOrder,
          actionBindings.keybinds,
          slot,
        ),
        occupant,
        weapon,
      });
    }
  } else {
    const equippedWeapons = arsenal.weapons.filter(
      (w) => w.equippedSlot !== null,
    );
    for (const weapon of equippedWeapons) {
      for (const socket of WEAPON_GEM_SOCKET_INDICES) {
        const installed = weapon.sockets[socket];
        const occupant = installed && getWeaponGemById(installed.gemId)?.name;
        targets.push({
          action: { kind: "install", socket, weaponId: weapon.instanceId },
          id: `${weapon.instanceId}-${socket}`,
          label: `${weapon.name} · Socket ${socket + 1}`,
          occupant: occupant || undefined,
          weapon,
        });
      }
    }
  }
  for (const target of targets) {
    const result = takeGear(
      game,
      position,
      find.id,
      target.action,
      actionBindings,
    );
    if (!result.ok) target.blocked = result.message;
  }
  // Also expose movement sockets when comparing a ground gem
  if (find.kind === "gem" && game.equippedMovementAbility?.powerRecipe) {
    const moveSockets = getMovementGemSockets(game);
    const moveKeyLabel = getActionKeyLabelForContent(
      actionBindings.slotOrder,
      actionBindings.keybinds,
      "movement",
    );
    for (const socket of WEAPON_GEM_SOCKET_INDICES) {
      const sock = moveSockets[socket];
      const occupant = sock ? getWeaponGemById(sock.gemId)?.name : undefined;
      const compat = checkGemCompatibilityForMovement(game, find.def, socket);
      const blocked = compat.allowed ? undefined : compat.reason;
      targets.push({
        action: {
          kind: "install",
          socket,
          weaponId: MOVEMENT_WEAPON_TARGET_ID,
        },
        blocked,
        id: `install:${MOVEMENT_WEAPON_TARGET_ID}:${socket}`,
        label: `${moveKeyLabel} · ${game.equippedMovementAbility.name} · Socket ${socket + 1}`,
        occupant,
      });
    }
  }
  return targets;
}
