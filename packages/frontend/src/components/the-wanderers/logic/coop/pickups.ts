/** @file Shared pickups: collecting, removing and dropping them for the party. */

import {
  type WanderersCoopDroppedPickup,
  type WanderersCoopEvent,
} from "@resync-game-framework/api";
import {
  applyItemPickupEffects,
  computeDerivedStats,
  type GameplayState,
  grantSharedKillXp,
} from "../gameplayLoop";
import { addItemToBackpack, getBackpackState } from "../inventory";
import { PASSIVE_CATALOG } from "../passives";
import {
  DEFAULT_WANDERER_CONFIG,
  type WandererState,
} from "../wandererSimulation";
import { WILDS_LOOT_CATALOG } from "../wildsLoot";
import { type CoopWildsSession } from "./session";

/**
 * Grants a copy of a teammate-collected treasure, relic, boost shrine, or
 * forage/fountain spot to the local player so all party members share rewards.
 */
export function applySharedRemotePickup(
  session: CoopWildsSession,
  game: GameplayState,
  actor: WandererState,
  ev: Extract<WanderersCoopEvent, { kind: "pickup-collected" }>,
): { gameplay: GameplayState; wanderer: WandererState } {
  if (ev.pickupKind === "loot") {
    const existingLoot = (game.lootPickups ?? []).find(
      (p) => p.id === ev.pickupId,
    );
    const def =
      existingLoot?.definition ??
      (ev.itemId
        ? WILDS_LOOT_CATALOG.find((item) => item.id === ev.itemId)
        : undefined);
    const qty = Math.max(1, existingLoot?.quantity ?? ev.quantity ?? 1);
    if (def) {
      const added = addItemToBackpack(
        getBackpackState(game),
        def,
        qty,
        existingLoot?.instanceData,
      );
      if (added.added > 0) {
        const qtySuffix = added.added > 1 ? ` ×${added.added}` : "";
        let nextGame: GameplayState = {
          ...game,
          backpack: added.backpack,
          floatingTexts: [
            ...game.floatingTexts,
            {
              color: def.color ?? "#f59e0b",
              durationSeconds: 1.0,
              emphasis: "normal",
              id: `coop-loot-${ev.eventId}`,
              point: { x: actor.position.x, y: actor.position.y + 0.5 },
              remainingSeconds: 1.0,
              text: `+${def.name}${qtySuffix} · Shared!`,
            },
          ],
        };
        if (added.remaining > 0 && existingLoot) {
          nextGame = {
            ...nextGame,
            lootPickups: (nextGame.lootPickups ?? []).map((p) =>
              p.id === ev.pickupId ? { ...p, quantity: added.remaining } : p,
            ),
          };
          return { gameplay: nextGame, wanderer: actor };
        }
        session.collectedPickupIds.add(ev.pickupId);
        return {
          gameplay: removePickupById(nextGame, ev.pickupId),
          wanderer: actor,
        };
      }
      // Local Pack is full — leave the pickup on our ground so we can grab it after clearing space
      return { gameplay: game, wanderer: actor };
    }
  }

  if (ev.pickupKind === "item") {
    const pickup = game.itemPickups.find((p) => p.id === ev.pickupId);
    const hasUnlockAbility = Boolean(
      pickup &&
        "unlockAbility" in pickup &&
        (pickup as { unlockAbility?: unknown }).unlockAbility,
    );
    if (pickup && !hasUnlockAbility) {
      session.collectedPickupIds.add(ev.pickupId);
      // Dropped/gifted relics and passives transfer ownership cleanly instead of duplicating back to everyone
      const isPlayerTransfer =
        ev.pickupId.startsWith("dropped-item-") ||
        ev.pickupId.startsWith("dropped-passive-");
      if (isPlayerTransfer) {
        return {
          gameplay: removePickupById(game, ev.pickupId),
          wanderer: actor,
        };
      }
      const collectedItems = [...game.collectedItems, pickup.item];
      const nextStats = computeDerivedStats(
        game.level,
        collectedItems,
        game.affinityPath,
        DEFAULT_WANDERER_CONFIG,
        game.allocatedStats,
        game.activeCustomPassives ?? [],
        null,
        game.evolutionTier,
        game.evolutionFormId,
        game.evolutionTier2FormId,
        game.evolutionTier3FormId,
      );
      const healAmt = Math.max(0, pickup.item.maxHealthBonus);
      let nextGame = removePickupById(
        {
          ...game,
          collectedItems,
          floatingTexts: [
            ...game.floatingTexts,
            {
              color: pickup.item.color,
              durationSeconds: 1.1,
              emphasis: "heavy",
              id: `coop-item-${ev.eventId}`,
              point: { x: actor.position.x, y: actor.position.y + 0.55 },
              remainingSeconds: 1.1,
              text: `+${pickup.item.name} · Shared!`,
            },
          ],
          runStats: {
            ...game.runStats,
            itemsFound: game.runStats.itemsFound + 1,
          },
          stats: nextStats,
        },
        ev.pickupId,
      );
      if (pickup.onPickup) {
        nextGame = applyItemPickupEffects(nextGame, pickup.onPickup);
      }
      const nextHealth =
        game.runStatus === "playing"
          ? Math.min(nextStats.maxHealth, actor.health + healAmt)
          : actor.health;
      return {
        gameplay: nextGame,
        wanderer: {
          ...actor,
          health: nextHealth,
          maxHealth: nextStats.maxHealth,
          maxMana: nextStats.maxMana,
        },
      };
    }
  }

  if (ev.pickupKind === "boost") {
    // Ability shrines (e.g. Ink Nova) are single-copy world pickups: only the
    // player who grabs it equips it, and the shrine disappears for teammates.
    session.collectedPickupIds.add(ev.pickupId);
    return {
      gameplay: removePickupById(game, ev.pickupId),
      wanderer: actor,
    };
  }

  if (ev.pickupKind === "forage") {
    const spot = game.foragePickups.find((p) => p.id === ev.pickupId);
    session.collectedPickupIds.add(ev.pickupId);
    let nextGame = removePickupById(game, ev.pickupId);
    let nextActor = actor;
    if (spot) {
      let bonusHeal = spot.healAmount;
      if (spot.xpAmount > 0) {
        const xpRes = grantSharedKillXp(
          nextGame,
          actor.position,
          spot.xpAmount,
          false,
          { countKill: false },
        );
        nextGame = xpRes.gameplay;
        bonusHeal += xpRes.healAmount;
      }
      if (game.runStatus === "playing") {
        nextActor = {
          ...actor,
          health: Math.min(nextGame.stats.maxHealth, actor.health + bonusHeal),
          mana: Math.min(
            nextGame.stats.maxMana,
            actor.mana + (spot.manaAmount ?? 0),
          ),
          maxHealth: nextGame.stats.maxHealth,
          maxMana: nextGame.stats.maxMana,
        };
      }
    }
    return { gameplay: nextGame, wanderer: nextActor };
  }

  session.collectedPickupIds.add(ev.pickupId);
  return {
    gameplay: removePickupById(game, ev.pickupId),
    wanderer: actor,
  };
}

/**
 * Removes every collected pickup in one pass over the ground lists.
 * @param game - Current gameplay state
 * @param collectedIds - Pickups already taken by any party member
 * @returns Gameplay without collected pickups, or the same reference
 */
export function removePickupsByIds(
  game: GameplayState,
  collectedIds: ReadonlySet<string>,
): GameplayState {
  if (collectedIds.size === 0) return game;
  const lists = [
    game.itemPickups,
    game.boostPickups,
    game.foragePickups,
    game.lootPickups ?? [],
    game.weaponPickups ?? [],
    game.gemPickups ?? [],
  ];
  const isStale = lists.some((list) =>
    list.some((pickup) => collectedIds.has(pickup.id)),
  );
  if (!isStale) return game;
  const isAvailable = (pickup: { id: string }): boolean =>
    !collectedIds.has(pickup.id);
  return {
    ...game,
    boostPickups: game.boostPickups.filter(isAvailable),
    foragePickups: game.foragePickups.filter(isAvailable),
    gemPickups: game.gemPickups?.filter(isAvailable),
    itemPickups: game.itemPickups.filter(isAvailable),
    lootPickups: game.lootPickups?.filter(isAvailable),
    weaponPickups: game.weaponPickups?.filter(isAvailable),
  };
}

export function removePickupById(
  game: GameplayState,
  pickupId: string,
): GameplayState {
  const itemPickups = game.itemPickups.some((p) => p.id === pickupId)
    ? game.itemPickups.filter((p) => p.id !== pickupId)
    : game.itemPickups;
  const boostPickups = game.boostPickups.some((p) => p.id === pickupId)
    ? game.boostPickups.filter((p) => p.id !== pickupId)
    : game.boostPickups;
  const foragePickups = game.foragePickups.some((p) => p.id === pickupId)
    ? game.foragePickups.filter((p) => p.id !== pickupId)
    : game.foragePickups;
  const lootPickups = (game.lootPickups ?? []).some((p) => p.id === pickupId)
    ? (game.lootPickups ?? []).filter((p) => p.id !== pickupId)
    : game.lootPickups;
  const weaponPickups = (game.weaponPickups ?? []).some(
    (p) => p.id === pickupId,
  )
    ? (game.weaponPickups ?? []).filter((p) => p.id !== pickupId)
    : game.weaponPickups;
  const gemPickups = (game.gemPickups ?? []).some((p) => p.id === pickupId)
    ? (game.gemPickups ?? []).filter((p) => p.id !== pickupId)
    : game.gemPickups;

  if (
    itemPickups === game.itemPickups &&
    boostPickups === game.boostPickups &&
    foragePickups === game.foragePickups &&
    lootPickups === game.lootPickups &&
    weaponPickups === game.weaponPickups &&
    gemPickups === game.gemPickups
  ) {
    return game;
  }
  return {
    ...game,
    boostPickups,
    foragePickups,
    gemPickups,
    itemPickups,
    lootPickups,
    weaponPickups,
  };
}

export function insertDroppedPickup(
  game: GameplayState,
  drop: WanderersCoopDroppedPickup,
): GameplayState {
  if (drop.pickupKind === "weapon" && drop.baseId) {
    const existing = game.weaponPickups ?? [];
    if (existing.some((p) => p.id === drop.pickupId)) return game;
    return {
      ...game,
      weaponPickups: [
        ...existing,
        {
          baseId: drop.baseId,
          id: drop.pickupId,
          point: { ...drop.point },
          preInstalledGemIds: drop.preInstalledGemIds,
        },
      ],
    };
  }
  if (drop.pickupKind === "gem" && drop.gemId) {
    const existing = game.gemPickups ?? [];
    if (existing.some((p) => p.id === drop.pickupId)) return game;
    return {
      ...game,
      gemPickups: [
        ...existing,
        {
          gemId: drop.gemId,
          id: drop.pickupId,
          point: { ...drop.point },
        },
      ],
    };
  }
  if (drop.pickupKind === "loot" && drop.itemId) {
    const existing = game.lootPickups ?? [];
    if (existing.some((p) => p.id === drop.pickupId)) return game;
    const def = WILDS_LOOT_CATALOG.find((item) => item.id === drop.itemId);
    if (!def) return game;
    return {
      ...game,
      lootPickups: [
        ...existing,
        {
          definition: def,
          id: drop.pickupId,
          point: { ...drop.point },
          quantity: drop.quantity ?? 1,
        },
      ],
    };
  }
  if (drop.pickupKind === "item" && drop.itemPayload) {
    if (game.itemPickups.some((p) => p.id === drop.pickupId)) return game;
    const payload = drop.itemPayload;
    const passives = (payload.passiveIds ?? [])
      .map((pid) => PASSIVE_CATALOG[pid as keyof typeof PASSIVE_CATALOG])
      .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));
    return {
      ...game,
      itemPickups: [
        ...game.itemPickups,
        {
          hidden: false,
          id: drop.pickupId,
          item: {
            attackBonus: payload.attackBonus,
            ...(payload.passiveIds?.length
              ? { attachedPassiveIds: payload.passiveIds }
              : {}),
            color: payload.color,
            description: payload.description,
            flavor: payload.flavor,
            id: payload.id,
            maxHealthBonus: payload.maxHealthBonus,
            moveSpeedBonus: payload.moveSpeedBonus,
            name: payload.name,
            rarity: payload.rarity === "relic" ? "relic" : "rare",
            shortTag: payload.shortTag,
            ...(payload.wildsTrait
              ? {
                  wildsTrait: payload.wildsTrait as
                    | "ambush"
                    | "hunt"
                    | "tempo"
                    | "breaker"
                    | "giant",
                }
              : {}),
          },
          ...(passives.length > 0 ? { onPickup: { passives } } : {}),
          point: { ...drop.point },
        },
      ],
    };
  }
  return game;
}
