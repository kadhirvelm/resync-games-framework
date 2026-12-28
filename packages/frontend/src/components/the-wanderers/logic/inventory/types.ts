import type { VisualSetDefinition } from "@resync-game-framework/api";
import type { NpcWorldFlags } from "../npc/types";

/** Default starting number of slots in the Wanderer's backpack (Stardew-style 12-slot starter). */
export const DEFAULT_BACKPACK_CAPACITY = 12;

/** Default maximum stack size for stackable backpack items when omitted on the definition. */
export const DEFAULT_ITEM_MAX_STACK = 99;

/** Broad semantic item classification driving UI filters, selling defaults, and recipes/quests. */
export type BackpackItemCategory =
  "consumable" | "gem" | "ingredient" | "key" | "misc" | "quest" | "valuable";

/** Rarity tier for visual badges and filtering. */
export type BackpackItemRarity =
  "common" | "epic" | "rare" | "relic" | "uncommon";

/** Optional quality tier applied to valuables or ingredients (scales sell value). */
export type BackpackItemQuality = "gold" | "pristine" | "silver" | "standard";

/** Sell-price multiplier for each item quality tier. */
export const ITEM_QUALITY_MULTIPLIERS: Record<BackpackItemQuality, number> = {
  gold: 1.5,
  pristine: 2,
  silver: 1.25,
  standard: 1,
};

/** Display labels for item categories. */
export const ITEM_CATEGORY_LABELS: Record<BackpackItemCategory, string> = {
  consumable: "Consumable",
  gem: "Gem",
  ingredient: "Material",
  key: "Key",
  misc: "Misc",
  quest: "Quest",
  valuable: "Treasure",
};

/** Accent colors for item rarity badges. */
export const ITEM_RARITY_COLORS: Record<BackpackItemRarity, string> = {
  common: "#64748b",
  epic: "#9333ea",
  rare: "#2563eb",
  relic: "#d97706",
  uncommon: "#16a34a",
};

/** Structured effect executed when a consumable backpack item is used. */
export type BackpackItemEffect =
  | {
      fullHeal?: boolean;
      healthAmount?: number;
      kind: "restore";
      manaAmount?: number;
    }
  | {
      amount: number;
      currencyId?: string;
      kind: "currency";
    }
  | {
      amount: number;
      kind: "stat-points";
    }
  | {
      amount: number;
      kind: "xp";
    }
  | {
      key: string;
      kind: "set-flag";
      value: NpcWorldFlags[string];
    }
  | {
      actionTag: string;
      data?: Record<string, unknown>;
      kind: "custom";
    };

/**
 * Immutable item blueprint (template) shared by every stack of the same item.
 * Keeps static item facts separate from mutable per-stack runtime data.
 */
export interface BackpackItemDefinition {
  /** Base sell price in `currencyId` units (`null` or `0` = not sellable for money). */
  baseValue?: number | null;
  category: BackpackItemCategory;
  color?: string;
  /** Whether using this item removes 1 from the stack (defaults to `true` for consumables). */
  consumeOnUse?: boolean;
  /** Preferred currency id when sold (defaults to `"coins"` or merchant currency). */
  currencyId?: string;
  description: string;
  /** Whether the player may discard this item (`false` by default for `quest`/`key`). */
  droppable?: boolean;
  /** Optional structured effects triggered when used from the backpack. */
  effects?: readonly BackpackItemEffect[];
  iconUrl?: string;
  /** Stable unique identifier used in stacks, recipes, shops, and quests. */
  id: string;
  /** Optional flavor/lore sentence displayed in the backpack inspector. */
  loreNote?: string;
  /** Maximum quantity per slot (`1` by default for `quest`/`key`, `99` otherwise). */
  maxStack?: number;
  metadata?: Readonly<Record<string, unknown>>;
  name: string;
  /** Whether the item survives death/reset hooks when supported by the caller. */
  persistOnDeath?: boolean;
  /** Default quality tier applied when spawned without explicit instance data. */
  quality?: BackpackItemQuality;
  /** Prevents selling/dropping/trading by default when tied to a quest line. */
  questBound?: boolean;
  /** Optional quest identifier associating this item with a specific quest. */
  questId?: string;
  rarity?: BackpackItemRarity;
  /** Whether merchants may buy this item (`false` by default for `quest`/`key`/`questBound`). */
  sellable?: boolean;
  /** Free-form semantic tags (e.g. `["herb", "alchemy"]`, `["gem", "shiny"]`). */
  tags?: readonly string[];
  /** Whether NPC barter offers may trade this item (`false` by default for `questBound` unless set). */
  tradable?: boolean;
  visualSet?: VisualSetDefinition;
  /** Optional weight per unit when a backpack enforces `maxWeight`. */
  weight?: number;
}

/**
 * Optional per-stack runtime metadata.
 * Two stacks only merge when both `itemId` and normalized `instanceData` match.
 */
export interface BackpackInstanceData {
  charges?: number;
  custom?: Readonly<Record<string, number | string | boolean>>;
  durability?: number;
  label?: string;
  maxDurability?: number;
  note?: string;
  quality?: BackpackItemQuality;
}

/** Single occupied slot inside the Wanderer's backpack. */
export interface BackpackStack {
  definition: BackpackItemDefinition;
  instanceData?: BackpackInstanceData;
  itemId: string;
  quantity: number;
  slotIndex: number;
}

/** Slot-based backpack container state stored on `GameplayState.backpack`. */
export interface BackpackState {
  capacity: number;
  /** Optional total carry-weight limit (`undefined` = unlimited weight). */
  maxWeight?: number;
  slots: Array<BackpackStack | null>;
}

/**
 * Flexible matcher used by quests, crafting recipes, NPC dialogue, and shops.
 * Matches an exact `itemId`, any item carrying `tag`, and/or any item in `category`.
 */
export interface BackpackItemRequirement {
  category?: BackpackItemCategory;
  itemId?: string;
  quantity?: number;
  tag?: string;
}

/** One item grant entry used in atomic exchanges or rewards. */
export interface BackpackItemGrant {
  definition: BackpackItemDefinition;
  instanceData?: BackpackInstanceData;
  quantity: number;
}

/** All-or-nothing multi-item exchange (quest turn-in, crafting, alchemy, barter). */
export interface BackpackExchangeSpec {
  give: readonly BackpackItemGrant[];
  take: readonly BackpackItemRequirement[];
}
