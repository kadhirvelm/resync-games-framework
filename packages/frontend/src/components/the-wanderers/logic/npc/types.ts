import type { VisualSetDefinition } from "@resync-game-framework/api";
import type { ActiveAbilityDefinition } from "../abilities";
import type {
  CollectedItemDefinition,
  CustomPassiveGrant,
  HotbarSlotIndex,
  ItemPickupEffects,
} from "../gameplayTypes";
import type {
  BackpackInstanceData,
  BackpackItemCategory,
  BackpackItemDefinition,
  BackpackItemRequirement,
} from "../inventory/types";
import type { GridPoint } from "../wandererSimulation";

/** Default primary currency identifier used when an offer or wallet omits `currencyId`. */
export const DEFAULT_CURRENCY_ID = "coins";

/** Default world-space radius (tiles) inside which the player can interact with an NPC. */
export const DEFAULT_NPC_INTERACTION_RADIUS = 2.4;

/** Default solid collision radius (tiles) when an NPC/prop has `hasCollision: true`. */
export const DEFAULT_NPC_COLLISION_RADIUS = 0.5;

/** Default keyboard code used to interact with the nearest NPC or interactable prop. */
export const DEFAULT_NPC_INTERACT_KEY_CODE = "KeyG";

/** Short display label for the default interact key. */
export const DEFAULT_NPC_INTERACT_KEY_LABEL = "G";

/** Multi-currency player wallet keyed by arbitrary currency id (e.g. `"coins"`, `"shards"`). */
export type PlayerWallet = Record<string, number>;

/** Optional display metadata for a currency shown inside shop/service UIs. */
export interface NpcCurrencyMeta {
  color?: string;
  id: string;
  label: string;
  symbol?: string;
}

/** Persistent per-run key-value flags for dialogue, unlocks, quests, and gating. */
export type NpcWorldFlags = Record<string, boolean | number | string>;

/** Broad classification covering NPCs and non-player interactable objects. */
export type NpcCategory =
  "character" | "container" | "custom" | "shrine" | "signpost" | "station";

/** Fallback procedural canvas silhouette when no `visualSet` sprite is provided. */
export type NpcFallbackShape =
  | "armory-rack"
  | "chest"
  | "custom"
  | "figure"
  | "forge-tent"
  | "gem-pedestal"
  | "gem-tent"
  | "merchant-tent"
  | "portal-arch"
  | "relic-pedestal"
  | "road-exit"
  | "sealed-tower-gate"
  | "shrine"
  | "sign"
  | "stall"
  | "tower-room-door"
  | "tower-stairs-portal";

/** Renderer-neutral visual configuration for an NPC or interactable world object. */
export interface NpcVisualConfig {
  accentColor?: string;
  bobbing?: boolean;
  iconUrl?: string;
  labelColor?: string;
  /** Optional frame durations (ms) for `portraitIdleStripUrl`. */
  portraitIdleDurationsMs?: readonly number[];
  /** Optional frame count for `portraitIdleStripUrl` (defaults to `4`). */
  portraitIdleFrameCount?: number;
  /** Optional horizontal sprite strip animating the dialog portrait while idle (blink/breathing). */
  portraitIdleStripUrl?: string;
  /** Optional frame durations (ms) for `portraitTalkStripUrl`. */
  portraitTalkDurationsMs?: readonly number[];
  /** Optional frame count for `portraitTalkStripUrl` (defaults to `4`). */
  portraitTalkFrameCount?: number;
  /** Optional horizontal sprite strip animating the dialog portrait while speaking. */
  portraitTalkStripUrl?: string;
  scale?: number;
  shape?: NpcFallbackShape;
  slotName?: string;
  visualSet?: VisualSetDefinition;
}

/** Simple movement behavior executed by `stepNpcs`. */
export type NpcMovementBehavior = "idle-turn" | "patrol" | "stationary";

/** Optional movement configuration for stationary, turning, or patrolling NPCs. */
export interface NpcMovementConfig {
  behavior: NpcMovementBehavior;
  /** World-space patrol waypoints visited in order when `behavior === "patrol"`. */
  patrolPoints?: readonly GridPoint[];
  /** Movement speed in world tiles per second when patrolling. */
  moveSpeed?: number;
  /** Pause duration at each patrol waypoint before advancing. */
  pauseSeconds?: number;
}

/** Optional gating rules determining whether an NPC or interaction is active. */
export interface NpcAvailabilityRules {
  enabled?: boolean;
  hiddenByFlags?: readonly string[];
  minLevel?: number;
  /** Optional boss `encounterId`s that must be defeated before this NPC/portal becomes active. */
  requiresDefeatedEncounters?: readonly string[];
  requiresFlags?: readonly string[];
  /** Optional backpack items required for this NPC to appear/interact. */
  requiresItems?: readonly BackpackItemRequirement[];
}

/** Cost entry required to purchase a shop offer or activate a service. */
export type NpcShopCost =
  | {
      amount: number;
      currencyId?: string;
      kind: "currency";
    }
  | {
      itemId: string;
      kind: "item";
      quantity?: number;
    }
  | {
      category?: BackpackItemCategory;
      itemId?: string;
      kind: "backpack-item";
      quantity?: number;
      tag?: string;
    }
  | {
      amount: number;
      kind: "health";
    }
  | {
      amount: number;
      kind: "mana";
    }
  | {
      kind: "free";
    };

/** Reward payload granted upon purchasing a shop offer. */
export type NpcShopReward =
  | {
      item: CollectedItemDefinition;
      kind: "item";
      onPickup?: ItemPickupEffects;
      customPassive?: CustomPassiveGrant;
    }
  | {
      definition: BackpackItemDefinition;
      instanceData?: BackpackInstanceData;
      kind: "backpack-item";
      quantity?: number;
    }
  | {
      ability: ActiveAbilityDefinition;
      kind: "ability";
      preferredSlot?: HotbarSlotIndex;
    }
  | {
      amount: number;
      kind: "heal";
      restoreMana?: number;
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
      amount: number;
      currencyId?: string;
      kind: "currency";
    }
  | {
      data?: Record<string, unknown>;
      kind: "custom";
      label?: string;
      rewardTag: string;
    };

/** Single purchasable or tradable offer inside a shop-like construct. */
export interface NpcShopOffer {
  /** Composite costs; every cost must be satisfied atomically before purchase. */
  costs: readonly NpcShopCost[];
  description?: string;
  id: string;
  /** Maximum times this offer can be bought during a run (`undefined` = unlimited). */
  maxPurchasesPerRun?: number;
  name: string;
  /** Optional flags required before this offer becomes available. */
  requiresFlags?: readonly string[];
  /** Optional backpack items required to unlock this offer (not consumed unless listed in `costs`). */
  requiresItems?: readonly BackpackItemRequirement[];
  /** Optional minimum player level required to buy this offer. */
  requiresMinLevel?: number;
  reward: NpcShopReward;
  /** Optional flag written to `worldFlags` when purchased. */
  setsFlag?: { key: string; value: boolean | number | string };
  /** Finite per-NPC stock counter (`undefined` = infinite stock). */
  stock?: number;
  /** Optional free-form tag for grouping or filtering offers (e.g. `"relics"`, `"trade"`). */
  tag?: string;
}

/** Optional policy governing whether players can sell collected items to a shop NPC. */
export interface NpcShopSellPolicy {
  /** Whether sellable backpack items (valuables/ingredients) can be sold here (defaults to `true`). */
  allowBackpackItems?: boolean;
  /** Currency credited when an item is sold (defaults to `shop.currencyId` or `"coins"`). */
  currencyId?: string;
  enabled: boolean;
  /** Per-item explicit sell price overrides keyed by `item.id`. */
  priceOverrides?: Readonly<Record<string, number>>;
  /** Multiplier applied to fallback rarity sell prices (default `1`). */
  sellValueRatio?: number;
}

/** Shop-like interaction configuration supporting buying, bartering, and optional selling. */
export interface NpcShopInteraction {
  currencyId?: string;
  currencyMeta?: readonly NpcCurrencyMeta[];
  greeting?: string;
  id: string;
  kind: "shop";
  label?: string;
  offers: readonly NpcShopOffer[];
  sellPolicy?: NpcShopSellPolicy;
  title?: string;
}

/** Selectable choice inside a dialogue node. */
export interface NpcDialogueChoice {
  /** Optional action tag emitted to callers when selected. */
  actionTag?: string;
  /** Closes the active interaction overlay when selected. */
  close?: boolean;
  id: string;
  label: string;
  /** Optional next dialogue node id inside the same dialogue interaction. */
  nextNodeId?: string;
  /** Optional interaction id on the same NPC to transition into (e.g. open a shop). */
  openInteractionId?: string;
  /** Optional flags required to display/enable this choice. */
  requiresFlags?: readonly string[];
  /** Optional backpack items required to display/enable this choice. */
  requiresItems?: readonly BackpackItemRequirement[];
  /** Optional flag mutated on selection. */
  setsFlag?: { key: string; value: boolean | number | string };
}

/** Single node inside a linear or branching NPC dialogue interaction. */
export interface NpcDialogueNode {
  choices?: readonly NpcDialogueChoice[];
  id: string;
  nextNodeId?: string;
  speaker?: string;
  text: string;
}

/** Dialogue interaction configuration. */
export interface NpcDialogueInteraction {
  id: string;
  kind: "dialogue";
  label?: string;
  nodes: readonly NpcDialogueNode[];
  startNodeId: string;
  title?: string;
}

/** Action payload performed by a service NPC/station (healer, altar, anvil, etc.). */
export type NpcServiceEffect =
  | {
      fullHeal?: boolean;
      healthAmount?: number;
      kind: "restore";
      manaAmount?: number;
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
      value: boolean | number | string;
    }
  | {
      actionTag: string;
      data?: Record<string, unknown>;
      kind: "custom";
    };

/** Single action exposed inside a service interaction. */
export interface NpcServiceAction {
  costs?: readonly NpcShopCost[];
  description?: string;
  effect: NpcServiceEffect;
  id: string;
  label: string;
  once?: boolean;
  requiresFlags?: readonly string[];
  /** Optional backpack items required to unlock this service action. */
  requiresItems?: readonly BackpackItemRequirement[];
  requiresMinLevel?: number;
}

/** Service interaction configuration (e.g., resting, healing, blessings, upgrades). */
export interface NpcServiceInteraction {
  actions: readonly NpcServiceAction[];
  description?: string;
  id: string;
  kind: "service";
  label?: string;
  title?: string;
}

/** Extensible custom interaction hook for future game-specific constructs. */
export interface NpcCustomInteraction {
  actionTag: string;
  data?: Record<string, unknown>;
  description?: string;
  id: string;
  kind: "custom";
  label?: string;
  title?: string;
}

/** Discriminated union of every interaction construct an NPC or object can expose. */
export type NpcInteraction =
  | NpcCustomInteraction
  | NpcDialogueInteraction
  | NpcServiceInteraction
  | NpcShopInteraction;

/** Discriminant key for `NpcInteraction`. */
export type NpcInteractionKind = NpcInteraction["kind"];

/** Reusable immutable blueprint describing an NPC or non-player interactable thing. */
export interface NpcDefinition {
  availability?: NpcAvailabilityRules;
  category: NpcCategory;
  /** Optional axis-aligned rectangular solid footprint (relative to `npc.position`) overriding `collisionRadius`. */
  collisionBox?: {
    halfWidth: number;
    maxYOffset: number;
    minYOffset: number;
  };
  collisionRadius?: number;
  facing?: -1 | 1;
  hasCollision?: boolean;
  id: string;
  interactionRadius?: number;
  interactions: readonly NpcInteraction[];
  metadata?: Readonly<Record<string, unknown>>;
  movement?: NpcMovementConfig;
  name: string;
  promptLabel?: string;
  tags?: readonly string[];
  title?: string;
  visual?: NpcVisualConfig;
}

/** Live runtime NPC instance stored in `GameplayState.npcs`. */
export interface NpcInstance {
  definition: NpcDefinition;
  disabled: boolean;
  facing: -1 | 1;
  homePoint: GridPoint;
  id: string;
  interactionCount: number;
  patrolIndex: number;
  patrolPauseSeconds: number;
  position: GridPoint;
  purchasesByOfferId: Record<string, number>;
  stockRemaining: Record<string, number>;
  usedServiceIds: string[];
}

/** Currently open NPC interaction session tracked on `GameplayState`. */
export interface ActiveNpcInteraction {
  dialogueNodeId?: string;
  interactionId: string;
  kind: NpcInteractionKind;
  npcId: string;
}

/** Compact HUD snapshot of the closest in-range interactable NPC. */
export interface NearbyNpcHudSnapshot {
  category: NpcCategory;
  distance: number;
  id: string;
  name: string;
  promptLabel: string;
}

/** Optional live player vitals passed into cost/reward evaluation functions. */
export interface NpcPlayerContext {
  health?: number;
  mana?: number;
  maxHealth?: number;
  maxMana?: number;
}

/** Availability diagnostic returned by `evaluateShopOfferAvailability`. */
export interface ShopOfferAvailability {
  available: boolean;
  missingCosts: NpcShopCost[];
  purchaseCount: number;
  reason?: string;
  stockRemaining?: number;
}

/** Availability diagnostic returned by `evaluateServiceActionAvailability`. */
export interface ServiceActionAvailability {
  available: boolean;
  missingCosts: NpcShopCost[];
  reason?: string;
}
