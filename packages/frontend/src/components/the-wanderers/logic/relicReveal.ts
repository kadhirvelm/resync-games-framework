import type { ItemDefinition } from "../data/regionContent";
import type {
  CollectedItemDefinition,
  GameplayState,
  WorldItemPickup,
} from "./gameplayTypes";
import { type BackpackItemCategory, ITEM_CATEGORY_LABELS } from "./inventory";
import type { PassiveDefinition } from "./passives";

/** Duration of the dramatic pause/burst beat before the relic reward breakdown card settles. */
export const RELIC_REVEAL_PAUSE_MS = 520;

/** Default hand-drawn artwork used when a relic pickup does not define a custom `iconUrl`. */
export const DEFAULT_RELIC_ICON_URL = "/the-wanderers/pickups/relic-emblem.png";

/** Structured reward line displayed inside the relic reveal breakdown card. */
export interface RelicRewardEntry {
  color: string;
  detail: string;
  id: string;
  kind: "heal" | "passive" | "stat" | "trait";
  label: string;
}

/** Complete payload rendered by `RelicRevealModal` when a player grabs a relic. */
export interface RelicRevealPayload {
  accentColor: string;
  flavor?: string;
  iconUrl: string;
  id: string;
  item: CollectedItemDefinition;
  rarityLabel: string;
  rewards: RelicRewardEntry[];
  sourceLabel: string;
}

/** Plain-English title & effect breakdown for each Wilds guardian relic trait. */
export const WILDS_TRAIT_DETAILS: Record<
  NonNullable<ItemDefinition["wildsTrait"]>,
  { detail: string; label: string }
> = {
  ambush: {
    detail: "Your first hit against a full-HP enemy deals +50% bonus damage.",
    label: "Ambush · +50% Opening Hit",
  },
  breaker: {
    detail: "Deal +35% bonus damage while a boss is stunned or exposed.",
    label: "Breaker · +35% vs Exposed Bosses",
  },
  giant: {
    detail: "Deal +15% bonus damage to Alpha elites and bosses.",
    label: "Giant Slayer · +15% vs Elites & Bosses",
  },
  hunt: {
    detail: "Deal +30% bonus damage to enemies below one-third HP.",
    label: "Hunt · +30% Execute Damage",
  },
  tempo: {
    detail: "Deal +25% bonus damage while an enemy is winding up an attack.",
    label: "Tempo · +25% Counter Hit",
  },
};

/**
 * Returns the concise category-prefixed destination label for a Pack loot item
 * (for example, `"Treasure"`, `"Material"`, or `"Consumable"`).
 * @param category - Backpack item taxonomy category
 * @returns Human-readable category label
 */
export function getPackLootCategoryLabel(
  category: BackpackItemCategory,
): string {
  return ITEM_CATEGORY_LABELS[category];
}

/**
 * Returns a short, player-friendly explanation of how a Pack loot category
 * behaves when returning to Haven Town.
 * @param category - Backpack item taxonomy category
 * @returns Concise toast destination note
 */
export function getPackLootDestinationNote(
  category: BackpackItemCategory,
): string {
  if (category === "consumable") {
    return "Use in the field or keep for later runs.";
  }
  return "Kept when returning to Haven Town.";
}

/**
 * Builds the structured reward breakdown shown when a player grabs a relic.
 * Lists every stat gain, instant HP heal, Wilds trait perk, and attached passive
 * so the player sees exactly what the relic gave them.
 * @param pickupId - Unique pickup identifier (used for modal keys)
 * @param item - Collected relic definition
 * @param passives - Active run passives to match against `item.attachedPassiveIds`
 * @param options - Optional guardian metadata and icon override
 * @returns Structured reveal payload for `RelicRevealModal`
 */
export function buildRelicRevealPayload(
  pickupId: string,
  item: CollectedItemDefinition,
  passives: readonly PassiveDefinition[],
  options?: {
    fromGuardian?: boolean;
    iconUrl?: string;
  },
): RelicRevealPayload {
  const rewards: RelicRewardEntry[] = [];

  if (item.attackBonus > 0) {
    rewards.push({
      color: "#ea580c",
      detail: "Added directly to all weapon and ability damage this run.",
      id: "stat-atk",
      kind: "stat",
      label: `+${item.attackBonus} Attack`,
    });
  }

  if (item.maxHealthBonus > 0) {
    rewards.push({
      color: "#16a34a",
      detail: `Raises your maximum HP and restores +${item.maxHealthBonus} HP right away.`,
      id: "stat-hp",
      kind: "stat",
      label: `+${item.maxHealthBonus} Max HP`,
    });
  }

  if (item.moveSpeedBonus > 0) {
    const formatted = Number(item.moveSpeedBonus.toFixed(2));
    rewards.push({
      color: "#0284c7",
      detail: "Makes your movement faster across every Tower floor this run.",
      id: "stat-spd",
      kind: "stat",
      label: `+${formatted} Speed`,
    });
  }

  if (item.wildsTrait) {
    const traitInfo = WILDS_TRAIT_DETAILS[item.wildsTrait];
    rewards.push({
      color: "#9333ea",
      detail: traitInfo.detail,
      id: `trait-${item.wildsTrait}`,
      kind: "trait",
      label: traitInfo.label,
    });
  }

  const attachedIds = item.attachedPassiveIds ?? [];
  for (const passiveId of attachedIds) {
    const passive = passives.find((entry) => entry.id === passiveId);
    if (!passive) continue;
    rewards.push({
      color: passive.color,
      detail: passive.description,
      id: `passive-${passive.id}`,
      kind: "passive",
      label: `Passive · ${passive.name}`,
    });
  }

  if (rewards.length === 0 && item.description) {
    rewards.push({
      color: item.color,
      detail: item.description,
      id: "fallback-effect",
      kind: "stat",
      label: item.shortTag || "Run Bonus",
    });
  }

  return {
    accentColor: item.color,
    flavor: item.flavor,
    iconUrl: options?.iconUrl ?? item.iconUrl ?? DEFAULT_RELIC_ICON_URL,
    id: `${pickupId}:${item.id}`,
    item,
    rarityLabel: item.rarity === "relic" ? "Relic" : "Rare Relic",
    rewards,
    sourceLabel: options?.fromGuardian ? "Guardian Relic" : "Relic Found",
  };
}

/**
 * Checks whether a removed `WorldItemPickup` is a real relic that should
 * trigger the celebratory pause & reveal overlay (ignoring player-dropped
 * relics being picked back up, passive tokens, and ability-unlock pickups).
 */
function isRevealableRelicPickup(pickup: WorldItemPickup): boolean {
  if (pickup.id.startsWith("dropped-item-")) return false;
  if (pickup.id.startsWith("dropped-passive-")) return false;
  if (pickup.item.id.startsWith("passive-token-")) return false;
  if ("unlockAbility" in pickup && pickup.unlockAbility) return false;
  return true;
}

/**
 * Detects fresh relics collected during a `stepGameplayLoop` tick by comparing
 * `before` and `after` states. Returns an empty array when no new relic was
 * collected (or when the player merely picked up a dropped relic or passive token).
 * @param before - Gameplay state immediately before `stepGameplayLoop`
 * @param after - Gameplay state returned by `stepGameplayLoop`
 * @returns Ordered list of reveal payloads for newly collected relics
 */
export function detectCollectedRelicReveals(
  before: Pick<GameplayState, "collectedItems" | "itemPickups">,
  after: Pick<GameplayState, "collectedItems" | "itemPickups" | "passives">,
): RelicRevealPayload[] {
  const addedCount = after.collectedItems.length - before.collectedItems.length;
  if (addedCount <= 0) return [];

  const remainingIds = new Set(after.itemPickups.map((pickup) => pickup.id));
  const removedPickups = before.itemPickups.filter(
    (pickup) => !remainingIds.has(pickup.id) && isRevealableRelicPickup(pickup),
  );
  if (removedPickups.length === 0) return [];

  const newlyCollected = after.collectedItems.slice(
    before.collectedItems.length,
  );
  const reveals: RelicRevealPayload[] = [];
  const usedPickupIds = new Set<string>();

  for (const collected of newlyCollected) {
    const matchingPickup = removedPickups.find(
      (pickup) =>
        !usedPickupIds.has(pickup.id) && pickup.item.id === collected.id,
    );
    if (!matchingPickup) continue;
    usedPickupIds.add(matchingPickup.id);
    reveals.push(
      buildRelicRevealPayload(matchingPickup.id, collected, after.passives, {
        fromGuardian: Boolean(matchingPickup.guardianId),
        iconUrl: matchingPickup.iconUrl,
      }),
    );
  }

  return reveals;
}
