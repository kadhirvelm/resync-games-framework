import {
  type CollectedItemDefinition,
  type GameplayEvent,
  type GameplayState,
  getUnlockedHotbarSlots,
  type HotbarSlotIndex,
  isHotbarSlotUnlocked,
} from "../gameplayTypes";
import {
  formatBackpackRequirement,
  getBackpackState,
  getItemSellPrice,
  giveBackpackItem,
  hasBackpackItems,
  isItemSellable,
  isItemTradable,
  matchesItemRequirement,
  removeFromBackpackSlot,
} from "../inventory/runtime";
import type { BackpackItemDefinition } from "../inventory/types";
import type { GridPoint } from "../wandererSimulation";
import {
  type ActiveNpcInteraction,
  DEFAULT_CURRENCY_ID,
  DEFAULT_NPC_COLLISION_RADIUS,
  DEFAULT_NPC_INTERACTION_RADIUS,
  type NpcDefinition,
  type NpcDialogueChoice,
  type NpcDialogueInteraction,
  type NpcDialogueNode,
  type NpcInstance,
  type NpcInteraction,
  type NpcPlayerContext,
  type NpcServiceAction,
  type NpcServiceInteraction,
  type NpcShopCost,
  type NpcShopInteraction,
  type NpcShopOffer,
  type NpcShopReward,
  type NpcShopSellPolicy,
  type NpcWorldFlags,
  type ServiceActionAvailability,
  type ShopOfferAvailability,
} from "./types";

const DEFAULT_SELL_VALUES: Record<CollectedItemDefinition["rarity"], number> = {
  rare: 35,
  relic: 90,
};

const HOTBAR_SLOTS: readonly HotbarSlotIndex[] = [0, 1, 2, 3];

/** Optional hooks allowing callers to integrate exact engine stat/XP formulas. */
export interface NpcExecutionHooks extends NpcPlayerContext {
  recomputeStats?: (gameplay: GameplayState) => GameplayState["stats"];
}

/** Options for overriding initial instance fields when spawning an NPC. */
export interface SpawnNpcOptions {
  disabled?: boolean;
  facing?: -1 | 1;
  id?: string;
}

/** Result returned when attempting to open an NPC interaction. */
export interface OpenNpcInteractionResult {
  events: GameplayEvent[];
  gameplay: GameplayState;
  interaction: NpcInteraction | null;
  npc: NpcInstance | null;
  opened: boolean;
}

/** Result returned when selecting a dialogue choice. */
export interface SelectDialogueChoiceResult {
  actionTag?: string;
  closed: boolean;
  events: GameplayEvent[];
  gameplay: GameplayState;
  nextNode: NpcDialogueNode | null;
  openedInteraction: NpcInteraction | null;
}

/** Result returned when purchasing an offer from a shop NPC. */
export interface PurchaseNpcOfferResult {
  customPayload?: {
    data?: Record<string, unknown>;
    label?: string;
    rewardTag: string;
  };
  events: GameplayEvent[];
  gameplay: GameplayState;
  healAmount: number;
  manaAmount: number;
  ok: boolean;
  reason?: string;
  reward?: NpcShopReward;
  spentHealth: number;
  spentMana: number;
}

/** Result returned when selling an item to a shop NPC. */
export interface SellItemToNpcResult {
  currencyId?: string;
  earned: number;
  events: GameplayEvent[];
  gameplay: GameplayState;
  ok: boolean;
  reason?: string;
  soldItem: CollectedItemDefinition | null;
}

/** Result returned when selling a backpack item stack to a shop NPC. */
export interface SellBackpackItemToNpcResult {
  currencyId?: string;
  earned: number;
  events: GameplayEvent[];
  gameplay: GameplayState;
  ok: boolean;
  quantitySold: number;
  reason?: string;
  soldItem: BackpackItemDefinition | null;
}

/** Result returned when activating a service action on an NPC or station. */
export interface ExecuteNpcServiceResult {
  action: NpcServiceAction | null;
  customPayload?: { actionTag: string; data?: Record<string, unknown> };
  events: GameplayEvent[];
  fullHeal: boolean;
  gameplay: GameplayState;
  healAmount: number;
  manaAmount: number;
  ok: boolean;
  reason?: string;
  spentHealth: number;
  spentMana: number;
}

/**
 * Checks whether all required flags are truthy in `worldFlags`.
 */
function hasAllFlags(
  flags: NpcWorldFlags | undefined,
  required: readonly string[] | undefined,
): boolean {
  if (!required || required.length === 0) return true;
  if (!flags) return false;
  return required.every((key) => Boolean(flags[key]));
}

/**
 * Checks whether any disqualifying flag is truthy in `worldFlags`.
 */
function hasAnyFlag(
  flags: NpcWorldFlags | undefined,
  blocked: readonly string[] | undefined,
): boolean {
  if (!blocked || blocked.length === 0 || !flags) return false;
  return blocked.some((key) => Boolean(flags[key]));
}

/**
 * Reads the player's current balance for `currencyId` (defaults to `"coins"`).
 * @param gameplay - Current gameplay state
 * @param currencyId - Optional currency key
 * @returns Non-negative integer balance
 */
export function getCurrencyBalance(
  gameplay: GameplayState,
  currencyId: string = DEFAULT_CURRENCY_ID,
): number {
  const raw = gameplay.wallet?.[currencyId] ?? 0;
  return Math.max(0, Math.floor(raw));
}

/**
 * Adds currency to the player's wallet immutably.
 * @param gameplay - Current gameplay state
 * @param amount - Amount to add (values `<= 0` are ignored)
 * @param currencyId - Optional currency key (defaults to `"coins"`)
 * @returns Updated gameplay state
 */
export function addCurrency(
  gameplay: GameplayState,
  amount: number,
  currencyId: string = DEFAULT_CURRENCY_ID,
): GameplayState {
  const delta = Math.floor(amount);
  if (delta <= 0) return gameplay;
  const current = getCurrencyBalance(gameplay, currencyId);
  return {
    ...gameplay,
    wallet: {
      ...gameplay.wallet,
      [currencyId]: current + delta,
    },
  };
}

/**
 * Attempts to deduct currency from the player's wallet immutably.
 * @param gameplay - Current gameplay state
 * @param amount - Amount to spend (`<= 0` succeeds as a no-op)
 * @param currencyId - Optional currency key (defaults to `"coins"`)
 * @returns Object containing updated state and success flag
 */
export function spendCurrency(
  gameplay: GameplayState,
  amount: number,
  currencyId: string = DEFAULT_CURRENCY_ID,
): { gameplay: GameplayState; ok: boolean } {
  const cost = Math.max(0, Math.floor(amount));
  if (cost === 0) return { gameplay, ok: true };
  const current = getCurrencyBalance(gameplay, currencyId);
  if (current < cost) {
    return { gameplay, ok: false };
  }
  return {
    gameplay: {
      ...gameplay,
      wallet: {
        ...gameplay.wallet,
        [currencyId]: current - cost,
      },
    },
    ok: true,
  };
}

/**
 * Sets a single per-run world flag used for NPC availability, shops, or dialogue.
 * @param gameplay - Current gameplay state
 * @param key - Flag identifier
 * @param value - Flag value
 * @returns Updated gameplay state
 */
export function setWorldFlag(
  gameplay: GameplayState,
  key: string,
  value: boolean | number | string,
): GameplayState {
  return {
    ...gameplay,
    worldFlags: {
      ...gameplay.worldFlags,
      [key]: value,
    },
  };
}

/**
 * Builds initial finite stock counters from all shop interactions on an NPC definition.
 */
function buildInitialStockMap(
  definition: NpcDefinition,
): Record<string, number> {
  const stockRemaining: Record<string, number> = {};
  for (const interaction of definition.interactions) {
    if (interaction.kind !== "shop") continue;
    for (const offer of interaction.offers) {
      if (offer.stock !== undefined && Number.isFinite(offer.stock)) {
        stockRemaining[offer.id] = Math.max(0, Math.floor(offer.stock));
      }
    }
  }
  return stockRemaining;
}

/**
 * Instantiates a live `NpcInstance` from an immutable `NpcDefinition`.
 * @param definition - Reusable NPC or interactable blueprint
 * @param position - Initial world-space placement
 * @param options - Optional runtime overrides (`id`, `facing`, `disabled`)
 * @returns Fresh runtime instance with initialized shop stock counters
 */
export function createNpcInstance(
  definition: NpcDefinition,
  position: GridPoint,
  options: SpawnNpcOptions = {},
): NpcInstance {
  return {
    definition,
    disabled: options.disabled ?? false,
    facing: options.facing ?? definition.facing ?? 1,
    homePoint: { x: position.x, y: position.y },
    id: options.id ?? definition.id,
    interactionCount: 0,
    patrolIndex: 0,
    patrolPauseSeconds: 0,
    position: { x: position.x, y: position.y },
    purchasesByOfferId: {},
    stockRemaining: buildInitialStockMap(definition),
    usedServiceIds: [],
  };
}

/**
 * Spawns or replaces an NPC instance in `GameplayState.npcs`.
 * @param gameplay - Current gameplay state
 * @param definition - Reusable NPC or interactable blueprint
 * @param position - World-space placement
 * @param options - Optional runtime overrides
 * @returns Updated gameplay state with the spawned NPC
 */
export function spawnNpc(
  gameplay: GameplayState,
  definition: NpcDefinition,
  position: GridPoint,
  options: SpawnNpcOptions = {},
): GameplayState {
  const instance = createNpcInstance(definition, position, options);
  const existing = gameplay.npcs ?? [];
  const nextNpcs = [
    ...existing.filter((entry) => entry.id !== instance.id),
    instance,
  ];
  return {
    ...gameplay,
    npcs: nextNpcs,
  };
}

/**
 * Removes an NPC instance by id (and closes its interaction overlay if open).
 * @param gameplay - Current gameplay state
 * @param npcId - Runtime NPC identifier
 * @returns Updated gameplay state
 */
export function removeNpc(
  gameplay: GameplayState,
  npcId: string,
): GameplayState {
  const existing = gameplay.npcs ?? [];
  const nextNpcs = existing.filter((entry) => entry.id !== npcId);
  if (nextNpcs.length === existing.length) return gameplay;
  const shouldClose = gameplay.activeNpcInteraction?.npcId === npcId;
  return {
    ...gameplay,
    activeNpcInteraction: shouldClose ? null : gameplay.activeNpcInteraction,
    npcs: nextNpcs,
  };
}

/**
 * Enables or disables a runtime NPC instance without removing it from state.
 * @param gameplay - Current gameplay state
 * @param npcId - Runtime NPC identifier
 * @param enabled - Whether the NPC should be active and interactable
 * @returns Updated gameplay state
 */
export function setNpcEnabled(
  gameplay: GameplayState,
  npcId: string,
  enabled: boolean,
): GameplayState {
  const existing = gameplay.npcs ?? [];
  let changed = false;
  const nextNpcs = existing.map((entry) => {
    if (entry.id !== npcId || entry.disabled === !enabled) return entry;
    changed = true;
    return { ...entry, disabled: !enabled };
  });
  if (!changed) return gameplay;
  const shouldClose =
    !enabled && gameplay.activeNpcInteraction?.npcId === npcId;
  return {
    ...gameplay,
    activeNpcInteraction: shouldClose ? null : gameplay.activeNpcInteraction,
    npcs: nextNpcs,
  };
}

/**
 * Evaluates whether an NPC is currently visible and available for interaction.
 * @param npc - Runtime NPC instance
 * @param gameplay - Current gameplay state
 * @returns `true` if enabled and satisfies all availability rules
 */
export function isNpcAvailable(
  npc: NpcInstance,
  gameplay: GameplayState,
): boolean {
  if (npc.disabled) return false;
  const rules = npc.definition.availability;
  if (!rules) return true;
  if (rules.enabled === false) return false;
  if (rules.minLevel !== undefined && gameplay.level < rules.minLevel) {
    return false;
  }
  if (hasAnyFlag(gameplay.worldFlags, rules.hiddenByFlags)) return false;
  if (!hasAllFlags(gameplay.worldFlags, rules.requiresFlags)) return false;
  if (
    rules.requiresDefeatedEncounters &&
    rules.requiresDefeatedEncounters.length > 0
  ) {
    const defeated = gameplay.defeatedEncounterIds ?? [];
    if (
      !rules.requiresDefeatedEncounters.every((encId) =>
        defeated.includes(encId),
      )
    ) {
      return false;
    }
  }
  if (
    rules.requiresItems &&
    !hasBackpackItems(gameplay.backpack, rules.requiresItems)
  ) {
    return false;
  }
  return true;
}

/**
 * Returns the interaction radius for an NPC definition.
 * @param npc - Runtime NPC instance
 * @returns Positive interaction radius in world tiles
 */
export function getNpcInteractionRadius(npc: NpcInstance): number {
  const raw = npc.definition.interactionRadius;
  if (raw === undefined || !Number.isFinite(raw)) {
    return DEFAULT_NPC_INTERACTION_RADIUS;
  }
  return Math.max(0.25, raw);
}

/**
 * Returns the display prompt text for interacting with an NPC.
 * @param npc - Runtime NPC instance
 * @returns Concise interaction prompt string
 */
export function getNpcPromptLabel(npc: NpcInstance): string {
  if (npc.definition.promptLabel) return npc.definition.promptLabel;
  const primary = npc.definition.interactions[0];
  if (primary?.label) return primary.label;
  if (primary?.kind === "shop") return `Shop · ${npc.definition.name}`;
  if (primary?.kind === "dialogue") return `Talk · ${npc.definition.name}`;
  if (primary?.kind === "service") return `Use · ${npc.definition.name}`;
  return `Interact · ${npc.definition.name}`;
}

/**
 * Finds the closest available NPC within its interaction radius of `playerPos`.
 * @param gameplay - Current gameplay state
 * @param playerPos - Current player world coordinate
 * @param maxDistanceOverride - Optional global distance cap
 * @returns Closest matching NPC and distance, or `null`
 */
export function findNearestInteractableNpc(
  gameplay: GameplayState,
  playerPos: GridPoint,
  maxDistanceOverride?: number,
): { distance: number; npc: NpcInstance } | null {
  const npcs = gameplay.npcs;
  if (!npcs || npcs.length === 0) return null;

  let bestNpc: NpcInstance | null = null;
  let bestDist = Number.POSITIVE_INFINITY;

  for (const npc of npcs) {
    if (!isNpcAvailable(npc, gameplay)) continue;
    if (npc.definition.interactions.length === 0) continue;
    const dist = Math.hypot(
      playerPos.x - npc.position.x,
      playerPos.y - npc.position.y,
    );
    const radius =
      maxDistanceOverride !== undefined
        ? Math.min(getNpcInteractionRadius(npc), maxDistanceOverride)
        : getNpcInteractionRadius(npc);
    if (dist <= radius && dist < bestDist) {
      bestDist = dist;
      bestNpc = npc;
    }
  }

  if (!bestNpc) return null;
  return { distance: bestDist, npc: bestNpc };
}

/**
 * Pushes a moving actor coordinate outside any solid NPC or station collision circle.
 * @param position - Candidate actor world position
 * @param npcs - Active runtime NPC instances
 * @param actorRadius - Actor collision radius in world tiles
 * @returns Resolved non-overlapping position
 */
export function resolveNpcCollision(
  position: GridPoint,
  npcs: readonly NpcInstance[] | undefined,
  actorRadius = 0.36,
): GridPoint {
  if (!npcs || npcs.length === 0) return position;
  let x = position.x;
  let y = position.y;
  let adjusted = false;

  for (const npc of npcs) {
    if (npc.disabled || !npc.definition.hasCollision) continue;
    const box = npc.definition.collisionBox;
    if (box) {
      const minX = npc.position.x - box.halfWidth - actorRadius;
      const maxX = npc.position.x + box.halfWidth + actorRadius;
      const minY = npc.position.y + box.minYOffset - actorRadius;
      const maxY = npc.position.y + box.maxYOffset + actorRadius;
      if (x > minX && x < maxX && y > minY && y < maxY) {
        const pushLeft = x - minX;
        const pushRight = maxX - x;
        const pushBottom = y - minY;
        const pushTop = maxY - y;
        const smallest = Math.min(pushLeft, pushRight, pushBottom, pushTop);
        if (smallest === pushBottom) {
          y = minY;
        } else if (smallest === pushTop) {
          y = maxY;
        } else if (smallest === pushLeft) {
          x = minX;
        } else {
          x = maxX;
        }
        adjusted = true;
      }
      continue;
    }
    const colRadius =
      npc.definition.collisionRadius ?? DEFAULT_NPC_COLLISION_RADIUS;
    if (colRadius <= 0) continue;
    const minDist = colRadius + actorRadius;
    const dx = x - npc.position.x;
    const dy = y - npc.position.y;
    const dist = Math.hypot(dx, dy);
    if (dist >= minDist) continue;
    adjusted = true;
    if (dist < 1e-5) {
      x = npc.position.x + minDist;
    } else {
      const push = (minDist - dist) / dist;
      x += dx * push;
      y += dy * push;
    }
  }

  return adjusted ? { x, y } : position;
}

/**
 * Advances optional NPC movement behaviors (`stationary`, `idle-turn`, `patrol`).
 * @param npcs - Current NPC list
 * @param dtSeconds - Frame delta in seconds
 * @param playerPos - Optional player position for `idle-turn` facing
 * @returns Updated NPC list (or the same array reference if nothing moved)
 */
export function stepNpcs(
  npcs: readonly NpcInstance[] | undefined,
  dtSeconds: number,
  playerPos?: GridPoint,
): NpcInstance[] {
  if (!npcs || npcs.length === 0) return [];
  const dt = Math.max(0, dtSeconds);
  let anyChanged = false;

  const next = npcs.map((npc) => {
    if (npc.disabled) return npc;
    const movement = npc.definition.movement;
    if (!movement || movement.behavior === "stationary") return npc;

    if (movement.behavior === "idle-turn") {
      if (!playerPos) return npc;
      const dx = playerPos.x - npc.position.x;
      if (Math.abs(dx) < 0.08) return npc;
      const nextFacing: -1 | 1 = dx > 0 ? 1 : -1;
      if (nextFacing === npc.facing) return npc;
      anyChanged = true;
      return { ...npc, facing: nextFacing };
    }

    const waypoints = movement.patrolPoints;
    if (!waypoints || waypoints.length < 2) return npc;
    if (npc.patrolPauseSeconds > 0) {
      anyChanged = true;
      return {
        ...npc,
        patrolPauseSeconds: Math.max(0, npc.patrolPauseSeconds - dt),
      };
    }

    const targetIdx = npc.patrolIndex % waypoints.length;
    const target = waypoints[targetIdx];
    if (!target) return npc;
    const dx = target.x - npc.position.x;
    const dy = target.y - npc.position.y;
    const dist = Math.hypot(dx, dy);
    const speed = Math.max(0.1, movement.moveSpeed ?? 1.4);
    const maxStep = speed * dt;
    anyChanged = true;

    if (dist <= maxStep || dist < 1e-4) {
      return {
        ...npc,
        facing: Math.abs(dx) > 0.05 ? (dx > 0 ? 1 : -1) : npc.facing,
        patrolIndex: (targetIdx + 1) % waypoints.length,
        patrolPauseSeconds: Math.max(0, movement.pauseSeconds ?? 1.2),
        position: { x: target.x, y: target.y },
      };
    }

    const ratio = maxStep / dist;
    return {
      ...npc,
      facing: Math.abs(dx) > 0.02 ? (dx > 0 ? 1 : -1) : npc.facing,
      position: {
        x: npc.position.x + dx * ratio,
        y: npc.position.y + dy * ratio,
      },
    };
  });

  return anyChanged ? next : (npcs as NpcInstance[]);
}

/**
 * Helper to look up a live NPC by id.
 */
export function getNpcById(
  gameplay: GameplayState,
  npcId: string,
): NpcInstance | null {
  return gameplay.npcs?.find((entry) => entry.id === npcId) ?? null;
}

/**
 * Helper to replace one NPC inside `gameplay.npcs` immutably.
 */
function updateNpcInState(
  gameplay: GameplayState,
  updated: NpcInstance,
): GameplayState {
  const npcs = gameplay.npcs ?? [];
  return {
    ...gameplay,
    npcs: npcs.map((entry) => (entry.id === updated.id ? updated : entry)),
  };
}

/**
 * Opens an interaction session for a specific NPC and interaction id.
 * @param gameplay - Current gameplay state
 * @param npcId - Runtime NPC identifier
 * @param interactionId - Optional specific interaction id (defaults to first interaction)
 * @returns Updated gameplay state and opened interaction metadata
 */
export function openNpcInteraction(
  gameplay: GameplayState,
  npcId: string,
  interactionId?: string,
): OpenNpcInteractionResult {
  const npc = getNpcById(gameplay, npcId);
  if (!npc || !isNpcAvailable(npc, gameplay)) {
    return {
      events: [],
      gameplay,
      interaction: null,
      npc: null,
      opened: false,
    };
  }
  const interaction = interactionId
    ? npc.definition.interactions.find((entry) => entry.id === interactionId)
    : npc.definition.interactions[0];
  if (!interaction) {
    return {
      events: [],
      gameplay,
      interaction: null,
      npc,
      opened: false,
    };
  }

  const activeNpcInteraction: ActiveNpcInteraction = {
    dialogueNodeId:
      interaction.kind === "dialogue" ? interaction.startNodeId : undefined,
    interactionId: interaction.id,
    kind: interaction.kind,
    npcId: npc.id,
  };
  const updatedNpc: NpcInstance = {
    ...npc,
    interactionCount: npc.interactionCount + 1,
  };

  return {
    events: ["npc-interacted"],
    gameplay: {
      ...updateNpcInState(gameplay, updatedNpc),
      activeNpcInteraction,
    },
    interaction,
    npc: updatedNpc,
    opened: true,
  };
}

/**
 * Finds the nearest available NPC within interaction range and opens its default interaction.
 * @param gameplay - Current gameplay state
 * @param playerPos - Current player world coordinate
 * @returns Updated gameplay state and opened interaction metadata
 */
export function interactWithNearestNpc(
  gameplay: GameplayState,
  playerPos: GridPoint,
): OpenNpcInteractionResult {
  if (gameplay.runStatus === "dead") {
    return {
      events: [],
      gameplay,
      interaction: null,
      npc: null,
      opened: false,
    };
  }
  const nearest = findNearestInteractableNpc(gameplay, playerPos);
  if (!nearest) {
    return {
      events: [],
      gameplay,
      interaction: null,
      npc: null,
      opened: false,
    };
  }
  return openNpcInteraction(gameplay, nearest.npc.id);
}

/**
 * Closes any currently active NPC interaction overlay.
 * @param gameplay - Current gameplay state
 * @returns Updated gameplay state with `activeNpcInteraction: null`
 */
export function closeNpcInteraction(gameplay: GameplayState): GameplayState {
  if (!gameplay.activeNpcInteraction) return gameplay;
  return {
    ...gameplay,
    activeNpcInteraction: null,
  };
}

/**
 * Resolves the currently active NPC, interaction definition, and dialogue node (if applicable).
 */
export function resolveActiveNpcSession(gameplay: GameplayState): {
  dialogueNode: NpcDialogueNode | null;
  interaction: NpcInteraction | null;
  npc: NpcInstance | null;
} {
  const session = gameplay.activeNpcInteraction;
  if (!session) {
    return { dialogueNode: null, interaction: null, npc: null };
  }
  const npc = getNpcById(gameplay, session.npcId);
  if (!npc) {
    return { dialogueNode: null, interaction: null, npc: null };
  }
  const interaction =
    npc.definition.interactions.find(
      (entry) => entry.id === session.interactionId,
    ) ?? null;
  if (interaction?.kind !== "dialogue") {
    return { dialogueNode: null, interaction, npc };
  }
  const nodeId = session.dialogueNodeId ?? interaction.startNodeId;
  const dialogueNode =
    interaction.nodes.find((entry) => entry.id === nodeId) ?? null;
  return { dialogueNode, interaction, npc };
}

/**
 * Filters dialogue choices to those whose `requiresFlags` are satisfied.
 */
export function getAvailableDialogueChoices(
  node: NpcDialogueNode,
  worldFlags: NpcWorldFlags | undefined,
  backpack?: GameplayState["backpack"],
): NpcDialogueChoice[] {
  if (!node.choices) return [];
  return node.choices.filter(
    (choice) =>
      hasAllFlags(worldFlags, choice.requiresFlags) &&
      (!choice.requiresItems ||
        hasBackpackItems(backpack, choice.requiresItems)),
  );
}

/**
 * Advances or closes an active dialogue interaction via choice id (or `nextNodeId` when omitted).
 * @param gameplay - Current gameplay state
 * @param choiceId - Optional choice id selected by the player
 * @returns Updated state, optional actionTag, next dialogue node, or transitioned interaction
 */
export function selectNpcDialogueChoice(
  gameplay: GameplayState,
  choiceId?: string,
): SelectDialogueChoiceResult {
  const { dialogueNode, interaction, npc } = resolveActiveNpcSession(gameplay);
  if (
    !npc ||
    !interaction ||
    interaction.kind !== "dialogue" ||
    !dialogueNode
  ) {
    return {
      closed: false,
      events: [],
      gameplay,
      nextNode: null,
      openedInteraction: null,
    };
  }

  let nextGameplay = gameplay;
  if (!choiceId) {
    if (!dialogueNode.nextNodeId) {
      return {
        closed: true,
        events: [],
        gameplay: closeNpcInteraction(nextGameplay),
        nextNode: null,
        openedInteraction: null,
      };
    }
    const nextNode =
      interaction.nodes.find((entry) => entry.id === dialogueNode.nextNodeId) ??
      null;
    if (!nextNode) {
      return {
        closed: true,
        events: [],
        gameplay: closeNpcInteraction(nextGameplay),
        nextNode: null,
        openedInteraction: null,
      };
    }
    return {
      closed: false,
      events: [],
      gameplay: {
        ...nextGameplay,
        activeNpcInteraction: {
          dialogueNodeId: nextNode.id,
          interactionId: interaction.id,
          kind: "dialogue",
          npcId: npc.id,
        },
      },
      nextNode,
      openedInteraction: null,
    };
  }

  const choice = dialogueNode.choices?.find((entry) => entry.id === choiceId);
  if (
    !choice ||
    !hasAllFlags(nextGameplay.worldFlags, choice.requiresFlags) ||
    (choice.requiresItems &&
      !hasBackpackItems(nextGameplay.backpack, choice.requiresItems))
  ) {
    return {
      closed: false,
      events: [],
      gameplay,
      nextNode: dialogueNode,
      openedInteraction: null,
    };
  }

  if (choice.setsFlag) {
    nextGameplay = setWorldFlag(
      nextGameplay,
      choice.setsFlag.key,
      choice.setsFlag.value,
    );
  }

  if (choice.openInteractionId) {
    const opened = openNpcInteraction(
      nextGameplay,
      npc.id,
      choice.openInteractionId,
    );
    return {
      actionTag: choice.actionTag,
      closed: false,
      events: opened.events,
      gameplay: opened.gameplay,
      nextNode: null,
      openedInteraction: opened.interaction,
    };
  }

  if (choice.close || !choice.nextNodeId) {
    return {
      actionTag: choice.actionTag,
      closed: true,
      events: [],
      gameplay: closeNpcInteraction(nextGameplay),
      nextNode: null,
      openedInteraction: null,
    };
  }

  const nextNode =
    interaction.nodes.find((entry) => entry.id === choice.nextNodeId) ?? null;
  if (!nextNode) {
    return {
      actionTag: choice.actionTag,
      closed: true,
      events: [],
      gameplay: closeNpcInteraction(nextGameplay),
      nextNode: null,
      openedInteraction: null,
    };
  }

  return {
    actionTag: choice.actionTag,
    closed: false,
    events: [],
    gameplay: {
      ...nextGameplay,
      activeNpcInteraction: {
        dialogueNodeId: nextNode.id,
        interactionId: interaction.id,
        kind: "dialogue",
        npcId: npc.id,
      },
    },
    nextNode,
    openedInteraction: null,
  };
}

/**
 * Counts how many copies of `itemId` exist in `gameplay.collectedItems`.
 */
function countCollectedItem(
  items: readonly CollectedItemDefinition[],
  itemId: string,
): number {
  let count = 0;
  for (const item of items) {
    if (item.id === itemId) count += 1;
  }
  return count;
}

/**
 * Evaluates which costs in `costs` the player cannot currently satisfy.
 */
function findMissingCosts(
  gameplay: GameplayState,
  costs: readonly NpcShopCost[],
  defaultCurrencyId: string,
  context?: NpcPlayerContext,
): NpcShopCost[] {
  const missing: NpcShopCost[] = [];
  for (const cost of costs) {
    if (cost.kind === "free") continue;
    if (cost.kind === "currency") {
      const currencyId = cost.currencyId ?? defaultCurrencyId;
      if (
        getCurrencyBalance(gameplay, currencyId) <
        Math.max(0, Math.floor(cost.amount))
      ) {
        missing.push(cost);
      }
      continue;
    }
    if (cost.kind === "item") {
      const qty = Math.max(1, Math.floor(cost.quantity ?? 1));
      if (countCollectedItem(gameplay.collectedItems, cost.itemId) < qty) {
        missing.push(cost);
      }
      continue;
    }
    if (cost.kind === "backpack-item") {
      const qty = Math.max(1, Math.floor(cost.quantity ?? 1));
      const tradableCount = getBackpackState(gameplay).slots.reduce(
        (sum, slot) => {
          if (!slot || !isItemTradable(slot.definition)) return sum;
          return matchesItemRequirement(slot, cost) ? sum + slot.quantity : sum;
        },
        0,
      );
      if (tradableCount < qty) {
        missing.push(cost);
      }
      continue;
    }
    if (cost.kind === "health") {
      const hp = context?.health ?? gameplay.stats.maxHealth;
      if (hp - cost.amount < 1) {
        missing.push(cost);
      }
      continue;
    }
    if (cost.kind === "mana") {
      const mp = context?.mana ?? gameplay.stats.maxMana;
      if (mp < cost.amount) {
        missing.push(cost);
      }
    }
  }
  return missing;
}

/**
 * Removes matching tradable stacks from `gameplay.backpack` without ever
 * consuming quest-bound or non-tradable items (matching `findMissingCosts`).
 */
function takeTradableBackpackCost(
  gameplay: GameplayState,
  cost: Extract<NpcShopCost, { kind: "backpack-item" }>,
): GameplayState {
  let remaining = Math.max(1, Math.floor(cost.quantity ?? 1));
  const bag = getBackpackState(gameplay);
  const nextSlots = [...bag.slots];
  for (let i = nextSlots.length - 1; i >= 0 && remaining > 0; i -= 1) {
    const slot = nextSlots[i];
    if (
      !slot ||
      !isItemTradable(slot.definition) ||
      !matchesItemRequirement(slot, cost)
    ) {
      continue;
    }
    if (slot.quantity <= remaining) {
      remaining -= slot.quantity;
      nextSlots[i] = null;
    } else {
      nextSlots[i] = { ...slot, quantity: slot.quantity - remaining };
      remaining = 0;
    }
  }
  return {
    ...gameplay,
    backpack: { ...bag, slots: nextSlots },
  };
}

/**
 * Atomically deducts a verified list of costs from `gameplay`.
 */
function deductCosts(
  gameplay: GameplayState,
  costs: readonly NpcShopCost[],
  defaultCurrencyId: string,
): { gameplay: GameplayState; spentHealth: number; spentMana: number } {
  let next = gameplay;
  let spentHealth = 0;
  let spentMana = 0;

  for (const cost of costs) {
    if (cost.kind === "free") continue;
    if (cost.kind === "currency") {
      const currencyId = cost.currencyId ?? defaultCurrencyId;
      next = spendCurrency(next, cost.amount, currencyId).gameplay;
      continue;
    }
    if (cost.kind === "item") {
      let remaining = Math.max(1, Math.floor(cost.quantity ?? 1));
      const kept: CollectedItemDefinition[] = [];
      for (const item of next.collectedItems) {
        if (remaining > 0 && item.id === cost.itemId) {
          remaining -= 1;
          continue;
        }
        kept.push(item);
      }
      next = { ...next, collectedItems: kept };
      continue;
    }
    if (cost.kind === "backpack-item") {
      next = takeTradableBackpackCost(next, cost);
      continue;
    }
    if (cost.kind === "health") {
      spentHealth += Math.max(0, cost.amount);
      continue;
    }
    if (cost.kind === "mana") {
      spentMana += Math.max(0, cost.amount);
    }
  }

  return { gameplay: next, spentHealth, spentMana };
}

/**
 * Formats a concise human-readable label for a single cost entry.
 * @param cost - Shop or service cost entry
 * @param defaultCurrencyId - Fallback currency id when omitted
 * @returns Short formatted cost string
 */
export function formatNpcCost(
  cost: NpcShopCost,
  defaultCurrencyId: string = DEFAULT_CURRENCY_ID,
): string {
  if (cost.kind === "free") return "Free";
  if (cost.kind === "currency") {
    return `${Math.max(0, Math.floor(cost.amount))} ${cost.currencyId ?? defaultCurrencyId}`;
  }
  if (cost.kind === "item") {
    const qty = Math.max(1, Math.floor(cost.quantity ?? 1));
    return qty > 1 ? `${qty}× ${cost.itemId}` : cost.itemId;
  }
  if (cost.kind === "backpack-item") {
    return formatBackpackRequirement(cost);
  }
  if (cost.kind === "health") return `${cost.amount} HP`;
  return `${cost.amount} MP`;
}

/**
 * Evaluates whether a shop offer can currently be purchased by the player.
 * @param gameplay - Current gameplay state
 * @param npc - Shop NPC instance
 * @param offer - Offer to evaluate
 * @param defaultCurrencyId - Shop currency fallback
 * @param context - Optional live player HP/MP vitals
 * @returns Availability flag, missing costs, stock remaining, and failure reason
 */
export function evaluateShopOfferAvailability(
  gameplay: GameplayState,
  npc: NpcInstance,
  offer: NpcShopOffer,
  defaultCurrencyId: string = DEFAULT_CURRENCY_ID,
  context?: NpcPlayerContext,
): ShopOfferAvailability {
  const purchaseCount = npc.purchasesByOfferId[offer.id] ?? 0;
  const stockRemaining =
    offer.stock !== undefined
      ? (npc.stockRemaining[offer.id] ?? Math.max(0, offer.stock))
      : undefined;

  if (stockRemaining !== undefined && stockRemaining <= 0) {
    return {
      available: false,
      missingCosts: [],
      purchaseCount,
      reason: "Out of stock",
      stockRemaining: 0,
    };
  }
  if (
    offer.maxPurchasesPerRun !== undefined &&
    purchaseCount >= offer.maxPurchasesPerRun
  ) {
    return {
      available: false,
      missingCosts: [],
      purchaseCount,
      reason: "Purchase limit reached",
      stockRemaining,
    };
  }
  if (
    offer.requiresMinLevel !== undefined &&
    gameplay.level < offer.requiresMinLevel
  ) {
    return {
      available: false,
      missingCosts: [],
      purchaseCount,
      reason: `Requires level ${offer.requiresMinLevel}`,
      stockRemaining,
    };
  }
  if (!hasAllFlags(gameplay.worldFlags, offer.requiresFlags)) {
    return {
      available: false,
      missingCosts: [],
      purchaseCount,
      reason: "Locked",
      stockRemaining,
    };
  }
  if (
    offer.requiresItems &&
    !hasBackpackItems(gameplay.backpack, offer.requiresItems)
  ) {
    return {
      available: false,
      missingCosts: [],
      purchaseCount,
      reason: "Missing required item",
      stockRemaining,
    };
  }
  const missingCosts = findMissingCosts(
    gameplay,
    offer.costs,
    defaultCurrencyId,
    context,
  );
  if (missingCosts.length > 0) {
    const first = missingCosts[0];
    return {
      available: false,
      missingCosts,
      purchaseCount,
      reason: first
        ? `Need ${formatNpcCost(first, defaultCurrencyId)}`
        : "Cannot afford",
      stockRemaining,
    };
  }

  if (offer.reward.kind === "backpack-item") {
    const qty = Math.max(1, Math.floor(offer.reward.quantity ?? 1));
    let dryRunState = gameplay;
    for (const cost of offer.costs) {
      if (cost.kind === "backpack-item") {
        dryRunState = takeTradableBackpackCost(dryRunState, cost);
      }
    }
    const dryRun = giveBackpackItem(
      dryRunState,
      offer.reward.definition,
      qty,
      offer.reward.instanceData,
    );
    if (!dryRun.ok) {
      return {
        available: false,
        missingCosts: [],
        purchaseCount,
        reason: "Backpack full",
        stockRemaining,
      };
    }
  }

  return {
    available: true,
    missingCosts: [],
    purchaseCount,
    stockRemaining,
  };
}

/**
 * Finds the shop interaction on an NPC by optional interaction id.
 */
function findShopInteraction(
  npc: NpcInstance,
  interactionId?: string,
): NpcShopInteraction | null {
  if (interactionId) {
    const match = npc.definition.interactions.find(
      (entry) => entry.id === interactionId && entry.kind === "shop",
    );
    return match && match.kind === "shop" ? match : null;
  }
  const first = npc.definition.interactions.find(
    (entry) => entry.kind === "shop",
  );
  return first && first.kind === "shop" ? first : null;
}

/**
 * Equips an ability into `preferredSlot` (if unlocked) or the first empty
 * unlocked hotbar slot, clearing any displaced weapon's `equippedSlot`
 * reference + stale Power Lab recipe.
 */
function grantAbilityToState(
  gameplay: GameplayState,
  ability: Extract<NpcShopReward, { kind: "ability" }>["ability"],
  preferredSlot?: HotbarSlotIndex,
): GameplayState {
  const slotMap = { ...gameplay.equippedAbilitySlotMap };
  const unlockedSlots = getUnlockedHotbarSlots(gameplay);
  const candidateSlot =
    preferredSlot !== undefined && isHotbarSlotUnlocked(gameplay, preferredSlot)
      ? preferredSlot
      : (unlockedSlots.find((idx) => !slotMap[idx]) ?? unlockedSlots[0]);
  if (candidateSlot === undefined) {
    return gameplay;
  }
  slotMap[candidateSlot] = ability;
  const equippedAbilities = HOTBAR_SLOTS.map((idx) => slotMap[idx]).filter(
    (entry): entry is NonNullable<typeof entry> => Boolean(entry),
  );
  const nextArsenal = gameplay.weaponArsenal
    ? {
        ...gameplay.weaponArsenal,
        weapons: gameplay.weaponArsenal.weapons.map((w) =>
          w.equippedSlot === candidateSlot ? { ...w, equippedSlot: null } : w,
        ),
      }
    : gameplay.weaponArsenal;
  const nextPowerLab = gameplay.powerLab
    ? (() => {
        const nextRecipes = { ...gameplay.powerLab.equippedRecipes };
        if (ability.powerRecipe) {
          nextRecipes[candidateSlot] = ability.powerRecipe;
        } else {
          delete nextRecipes[candidateSlot];
        }
        return { ...gameplay.powerLab, equippedRecipes: nextRecipes };
      })()
    : gameplay.powerLab;
  return {
    ...gameplay,
    equippedAbilities,
    equippedAbilitySlotMap: slotMap,
    powerLab: nextPowerLab,
    weaponArsenal: nextArsenal,
  };
}

/**
 * Applies a purchased shop reward payload to `gameplay`.
 */
function applyShopReward(
  gameplay: GameplayState,
  reward: NpcShopReward,
  defaultCurrencyId: string,
  hooks?: NpcExecutionHooks,
): {
  customPayload?: PurchaseNpcOfferResult["customPayload"];
  gameplay: GameplayState;
  healAmount: number;
  manaAmount: number;
} {
  if (reward.kind === "item") {
    const nextItems = [...gameplay.collectedItems, reward.item];
    let next: GameplayState = {
      ...gameplay,
      collectedItems: nextItems,
      runStats: {
        ...gameplay.runStats,
        itemsFound: gameplay.runStats.itemsFound + 1,
      },
    };
    if (hooks?.recomputeStats) {
      next = { ...next, stats: hooks.recomputeStats(next) };
    } else {
      next = {
        ...next,
        stats: {
          ...next.stats,
          attackDamage: next.stats.attackDamage + reward.item.attackBonus,
          maxHealth: next.stats.maxHealth + reward.item.maxHealthBonus,
          moveSpeed: next.stats.moveSpeed + reward.item.moveSpeedBonus,
        },
      };
    }
    return { gameplay: next, healAmount: 0, manaAmount: 0 };
  }

  if (reward.kind === "backpack-item") {
    const qty = Math.max(1, Math.floor(reward.quantity ?? 1));
    const granted = giveBackpackItem(
      gameplay,
      reward.definition,
      qty,
      reward.instanceData,
    );
    return {
      gameplay: granted.gameplay,
      healAmount: 0,
      manaAmount: 0,
    };
  }

  if (reward.kind === "ability") {
    return {
      gameplay: grantAbilityToState(
        gameplay,
        reward.ability,
        reward.preferredSlot,
      ),
      healAmount: 0,
      manaAmount: 0,
    };
  }

  if (reward.kind === "heal") {
    return {
      gameplay,
      healAmount: Math.max(0, reward.amount),
      manaAmount: Math.max(0, reward.restoreMana ?? 0),
    };
  }

  if (reward.kind === "stat-points") {
    return {
      gameplay: {
        ...gameplay,
        unspentStatPoints:
          gameplay.unspentStatPoints + Math.max(0, Math.floor(reward.amount)),
      },
      healAmount: 0,
      manaAmount: 0,
    };
  }

  if (reward.kind === "xp") {
    return {
      gameplay: {
        ...gameplay,
        xp: gameplay.xp + Math.max(0, Math.floor(reward.amount)),
      },
      healAmount: 0,
      manaAmount: 0,
    };
  }

  if (reward.kind === "currency") {
    return {
      gameplay: addCurrency(
        gameplay,
        reward.amount,
        reward.currencyId ?? defaultCurrencyId,
      ),
      healAmount: 0,
      manaAmount: 0,
    };
  }

  return {
    customPayload: {
      data: reward.data,
      label: reward.label,
      rewardTag: reward.rewardTag,
    },
    gameplay,
    healAmount: 0,
    manaAmount: 0,
  };
}

/**
 * Purchases an offer from a shop NPC atomically.
 * Validates availability/stock/costs, deducts resources, applies the reward,
 * decrements finite stock, and increments run purchase counters.
 *
 * @param gameplay - Current gameplay state
 * @param npcId - Shop NPC identifier
 * @param offerId - Offer identifier inside the shop
 * @param hooks - Optional live HP/MP context and exact stat recomputer
 * @param interactionId - Optional explicit shop interaction id when an NPC has multiple shops
 * @returns Purchase outcome with updated state and vitals deltas
 */
export function purchaseNpcShopOffer(
  gameplay: GameplayState,
  npcId: string,
  offerId: string,
  hooks?: NpcExecutionHooks,
  interactionId?: string,
): PurchaseNpcOfferResult {
  const npc = getNpcById(gameplay, npcId);
  if (!npc || !isNpcAvailable(npc, gameplay)) {
    return {
      events: [],
      gameplay,
      healAmount: 0,
      manaAmount: 0,
      ok: false,
      reason: "NPC unavailable",
      spentHealth: 0,
      spentMana: 0,
    };
  }
  const shop = findShopInteraction(npc, interactionId);
  if (!shop) {
    return {
      events: [],
      gameplay,
      healAmount: 0,
      manaAmount: 0,
      ok: false,
      reason: "Not a shop",
      spentHealth: 0,
      spentMana: 0,
    };
  }
  const offer = shop.offers.find((entry) => entry.id === offerId);
  if (!offer) {
    return {
      events: [],
      gameplay,
      healAmount: 0,
      manaAmount: 0,
      ok: false,
      reason: "Offer not found",
      spentHealth: 0,
      spentMana: 0,
    };
  }

  const defaultCurrencyId = shop.currencyId ?? DEFAULT_CURRENCY_ID;
  const check = evaluateShopOfferAvailability(
    gameplay,
    npc,
    offer,
    defaultCurrencyId,
    hooks,
  );
  if (!check.available) {
    return {
      events: [],
      gameplay,
      healAmount: 0,
      manaAmount: 0,
      ok: false,
      reason: check.reason,
      spentHealth: 0,
      spentMana: 0,
    };
  }

  const deducted = deductCosts(gameplay, offer.costs, defaultCurrencyId);
  const applied = applyShopReward(
    deducted.gameplay,
    offer.reward,
    defaultCurrencyId,
    hooks,
  );
  let nextGameplay = applied.gameplay;
  if (offer.setsFlag) {
    nextGameplay = setWorldFlag(
      nextGameplay,
      offer.setsFlag.key,
      offer.setsFlag.value,
    );
  }

  const nextStock = { ...npc.stockRemaining };
  if (offer.stock !== undefined) {
    const prevStock = nextStock[offer.id] ?? offer.stock;
    nextStock[offer.id] = Math.max(0, prevStock - 1);
  }
  const nextPurchases = {
    ...npc.purchasesByOfferId,
    [offer.id]: (npc.purchasesByOfferId[offer.id] ?? 0) + 1,
  };
  const updatedNpc: NpcInstance = {
    ...npc,
    purchasesByOfferId: nextPurchases,
    stockRemaining: nextStock,
  };

  return {
    customPayload: applied.customPayload,
    events: ["npc-purchase"],
    gameplay: updateNpcInState(nextGameplay, updatedNpc),
    healAmount: applied.healAmount,
    manaAmount: applied.manaAmount,
    ok: true,
    reward: offer.reward,
    spentHealth: deducted.spentHealth,
    spentMana: deducted.spentMana,
  };
}

/**
 * Computes the sell value of a collected item under a shop's `sellPolicy`.
 * @param item - Collected item to appraise
 * @param sellPolicy - Shop selling policy
 * @returns Non-negative integer currency value
 */
export function computeItemSellValue(
  item: CollectedItemDefinition,
  sellPolicy: NpcShopSellPolicy,
): number {
  const override = sellPolicy.priceOverrides?.[item.id];
  if (override !== undefined && Number.isFinite(override)) {
    return Math.max(0, Math.floor(override));
  }
  const base = DEFAULT_SELL_VALUES[item.rarity] ?? 20;
  const ratio = sellPolicy.sellValueRatio ?? 1;
  return Math.max(0, Math.floor(base * ratio));
}

/**
 * Sells one collected item from `gameplay.collectedItems` to a shop NPC that enables selling.
 * @param gameplay - Current gameplay state
 * @param npcId - Shop NPC identifier
 * @param itemIndexOrId - Array index or item id inside `collectedItems`
 * @param hooks - Optional stat recomputation hook
 * @param interactionId - Optional explicit shop interaction id
 * @returns Outcome with updated state, earned amount, and sold item
 */
export function sellItemToNpc(
  gameplay: GameplayState,
  npcId: string,
  itemIndexOrId: number | string,
  hooks?: NpcExecutionHooks,
  interactionId?: string,
): SellItemToNpcResult {
  const npc = getNpcById(gameplay, npcId);
  if (!npc || !isNpcAvailable(npc, gameplay)) {
    return {
      earned: 0,
      events: [],
      gameplay,
      ok: false,
      reason: "NPC unavailable",
      soldItem: null,
    };
  }
  const shop = findShopInteraction(npc, interactionId);
  if (!shop?.sellPolicy?.enabled) {
    return {
      earned: 0,
      events: [],
      gameplay,
      ok: false,
      reason: "Merchant does not buy items",
      soldItem: null,
    };
  }

  const index =
    typeof itemIndexOrId === "number"
      ? itemIndexOrId
      : gameplay.collectedItems.findIndex((item) => item.id === itemIndexOrId);
  const targetItem = gameplay.collectedItems[index];
  if (!targetItem) {
    return {
      earned: 0,
      events: [],
      gameplay,
      ok: false,
      reason: "Item not found",
      soldItem: null,
    };
  }

  const earned = computeItemSellValue(targetItem, shop.sellPolicy);
  const currencyId =
    shop.sellPolicy.currencyId ?? shop.currencyId ?? DEFAULT_CURRENCY_ID;
  const nextItems = gameplay.collectedItems.filter((_, idx) => idx !== index);
  let nextGameplay: GameplayState = {
    ...gameplay,
    collectedItems: nextItems,
  };
  if (hooks?.recomputeStats) {
    nextGameplay = {
      ...nextGameplay,
      stats: hooks.recomputeStats(nextGameplay),
    };
  } else {
    nextGameplay = {
      ...nextGameplay,
      stats: {
        ...nextGameplay.stats,
        attackDamage: Math.max(
          1,
          nextGameplay.stats.attackDamage - targetItem.attackBonus,
        ),
        maxHealth: Math.max(
          1,
          nextGameplay.stats.maxHealth - targetItem.maxHealthBonus,
        ),
        moveSpeed: Math.max(
          0.5,
          nextGameplay.stats.moveSpeed - targetItem.moveSpeedBonus,
        ),
      },
    };
  }
  nextGameplay = addCurrency(nextGameplay, earned, currencyId);

  return {
    currencyId,
    earned,
    events: ["npc-sell"],
    gameplay: nextGameplay,
    ok: true,
    soldItem: targetItem,
  };
}

/**
 * Sells `quantity` items from a backpack slot to a shop NPC that accepts backpack items.
 * @param gameplay - Current gameplay state
 * @param npcId - Shop NPC identifier
 * @param slotIndex - Backpack slot index to sell from
 * @param quantity - Number of units to sell (defaults to `1`)
 * @param interactionId - Optional explicit shop interaction id
 * @returns Sale outcome with updated backpack, wallet credit, and sold item definition
 */
export function sellBackpackItemToNpc(
  gameplay: GameplayState,
  npcId: string,
  slotIndex: number,
  quantity = 1,
  interactionId?: string,
): SellBackpackItemToNpcResult {
  const npc = getNpcById(gameplay, npcId);
  if (!npc || !isNpcAvailable(npc, gameplay)) {
    return {
      earned: 0,
      events: [],
      gameplay,
      ok: false,
      quantitySold: 0,
      reason: "NPC unavailable",
      soldItem: null,
    };
  }
  const shop = findShopInteraction(npc, interactionId);
  const sellPolicy = shop?.sellPolicy;
  if (!sellPolicy?.enabled || sellPolicy.allowBackpackItems === false) {
    return {
      earned: 0,
      events: [],
      gameplay,
      ok: false,
      quantitySold: 0,
      reason: "Merchant does not buy backpack items",
      soldItem: null,
    };
  }
  const bag = getBackpackState(gameplay);
  const slot = bag.slots[slotIndex];
  if (!slot) {
    return {
      earned: 0,
      events: [],
      gameplay,
      ok: false,
      quantitySold: 0,
      reason: "Item not found",
      soldItem: null,
    };
  }
  if (!isItemSellable(slot.definition)) {
    return {
      earned: 0,
      events: [],
      gameplay,
      ok: false,
      quantitySold: 0,
      reason: "Item cannot be sold",
      soldItem: null,
    };
  }

  const ratio = sellPolicy.sellValueRatio ?? 1;
  const override = sellPolicy.priceOverrides?.[slot.itemId];
  const unitValue =
    override !== undefined && Number.isFinite(override)
      ? Math.max(0, Math.floor(override))
      : getItemSellPrice(slot.definition, slot.instanceData, ratio);
  const removed = removeFromBackpackSlot(bag, slotIndex, quantity);
  if (!removed.ok || !removed.removedItem) {
    return {
      earned: 0,
      events: [],
      gameplay,
      ok: false,
      quantitySold: 0,
      reason: "Nothing to sell",
      soldItem: null,
    };
  }

  const currencyId =
    sellPolicy.currencyId ??
    slot.definition.currencyId ??
    shop?.currencyId ??
    DEFAULT_CURRENCY_ID;
  const earned = unitValue * removed.removedQuantity;
  const nextGameplay = addCurrency(
    { ...gameplay, backpack: removed.backpack },
    earned,
    currencyId,
  );

  return {
    currencyId,
    earned,
    events: ["npc-sell"],
    gameplay: nextGameplay,
    ok: true,
    quantitySold: removed.removedQuantity,
    soldItem: removed.removedItem,
  };
}

/**
 * Evaluates whether a service action is currently usable by the player.
 */
export function evaluateServiceActionAvailability(
  gameplay: GameplayState,
  npc: NpcInstance,
  action: NpcServiceAction,
  defaultCurrencyId: string = DEFAULT_CURRENCY_ID,
  context?: NpcPlayerContext,
): ServiceActionAvailability {
  if (action.once && npc.usedServiceIds.includes(action.id)) {
    return {
      available: false,
      missingCosts: [],
      reason: "Already used",
    };
  }
  if (
    action.requiresMinLevel !== undefined &&
    gameplay.level < action.requiresMinLevel
  ) {
    return {
      available: false,
      missingCosts: [],
      reason: `Requires level ${action.requiresMinLevel}`,
    };
  }
  if (!hasAllFlags(gameplay.worldFlags, action.requiresFlags)) {
    return {
      available: false,
      missingCosts: [],
      reason: "Locked",
    };
  }
  if (
    action.requiresItems &&
    !hasBackpackItems(gameplay.backpack, action.requiresItems)
  ) {
    return {
      available: false,
      missingCosts: [],
      reason: "Missing required item",
    };
  }
  const missingCosts = findMissingCosts(
    gameplay,
    action.costs ?? [],
    defaultCurrencyId,
    context,
  );
  if (missingCosts.length > 0) {
    const first = missingCosts[0];
    return {
      available: false,
      missingCosts,
      reason: first
        ? `Need ${formatNpcCost(first, defaultCurrencyId)}`
        : "Cannot afford",
    };
  }
  return { available: true, missingCosts: [] };
}

/**
 * Executes a service action on an NPC or station (heal, grant flag, stat points, XP, or custom).
 * @param gameplay - Current gameplay state
 * @param npcId - Service NPC identifier
 * @param serviceId - Action identifier inside the service interaction
 * @param context - Optional live HP/MP context for cost checks
 * @param interactionId - Optional explicit service interaction id
 * @returns Execution outcome with updated state and vitals deltas
 */
export function executeNpcService(
  gameplay: GameplayState,
  npcId: string,
  serviceId: string,
  context?: NpcPlayerContext,
  interactionId?: string,
): ExecuteNpcServiceResult {
  const npc = getNpcById(gameplay, npcId);
  if (!npc || !isNpcAvailable(npc, gameplay)) {
    return {
      action: null,
      events: [],
      fullHeal: false,
      gameplay,
      healAmount: 0,
      manaAmount: 0,
      ok: false,
      reason: "NPC unavailable",
      spentHealth: 0,
      spentMana: 0,
    };
  }

  const serviceInteraction: NpcServiceInteraction | null =
    (interactionId
      ? (npc.definition.interactions.find(
          (entry) => entry.id === interactionId && entry.kind === "service",
        ) as NpcServiceInteraction | undefined)
      : (npc.definition.interactions.find(
          (entry) => entry.kind === "service",
        ) as NpcServiceInteraction | undefined)) ?? null;
  if (!serviceInteraction) {
    return {
      action: null,
      events: [],
      fullHeal: false,
      gameplay,
      healAmount: 0,
      manaAmount: 0,
      ok: false,
      reason: "Not a service",
      spentHealth: 0,
      spentMana: 0,
    };
  }

  const action = serviceInteraction.actions.find(
    (entry) => entry.id === serviceId,
  );
  if (!action) {
    return {
      action: null,
      events: [],
      fullHeal: false,
      gameplay,
      healAmount: 0,
      manaAmount: 0,
      ok: false,
      reason: "Service action not found",
      spentHealth: 0,
      spentMana: 0,
    };
  }

  const check = evaluateServiceActionAvailability(
    gameplay,
    npc,
    action,
    DEFAULT_CURRENCY_ID,
    context,
  );
  if (!check.available) {
    return {
      action,
      events: [],
      fullHeal: false,
      gameplay,
      healAmount: 0,
      manaAmount: 0,
      ok: false,
      reason: check.reason,
      spentHealth: 0,
      spentMana: 0,
    };
  }

  const deducted = deductCosts(
    gameplay,
    action.costs ?? [],
    DEFAULT_CURRENCY_ID,
  );
  let nextGameplay = deducted.gameplay;
  let fullHeal = false;
  let healAmount = 0;
  let manaAmount = 0;
  let customPayload: ExecuteNpcServiceResult["customPayload"];

  if (action.effect.kind === "restore") {
    fullHeal = Boolean(action.effect.fullHeal);
    healAmount = Math.max(0, action.effect.healthAmount ?? 0);
    manaAmount = Math.max(0, action.effect.manaAmount ?? 0);
  } else if (action.effect.kind === "stat-points") {
    nextGameplay = {
      ...nextGameplay,
      unspentStatPoints:
        nextGameplay.unspentStatPoints +
        Math.max(0, Math.floor(action.effect.amount)),
    };
  } else if (action.effect.kind === "xp") {
    nextGameplay = {
      ...nextGameplay,
      xp: nextGameplay.xp + Math.max(0, Math.floor(action.effect.amount)),
    };
  } else if (action.effect.kind === "set-flag") {
    nextGameplay = setWorldFlag(
      nextGameplay,
      action.effect.key,
      action.effect.value,
    );
  } else {
    customPayload = {
      actionTag: action.effect.actionTag,
      data: action.effect.data,
    };
  }

  const updatedNpc: NpcInstance = action.once
    ? { ...npc, usedServiceIds: [...npc.usedServiceIds, action.id] }
    : npc;

  return {
    action,
    customPayload,
    events: ["npc-service"],
    fullHeal,
    gameplay: updateNpcInState(nextGameplay, updatedNpc),
    healAmount,
    manaAmount,
    ok: true,
    spentHealth: deducted.spentHealth,
    spentMana: deducted.spentMana,
  };
}

/**
 * Helper to look up a dialogue interaction on an NPC by optional interaction id.
 */
export function findDialogueInteraction(
  npc: NpcInstance,
  interactionId?: string,
): NpcDialogueInteraction | null {
  if (interactionId) {
    const match = npc.definition.interactions.find(
      (entry) => entry.id === interactionId && entry.kind === "dialogue",
    );
    return match && match.kind === "dialogue" ? match : null;
  }
  const first = npc.definition.interactions.find(
    (entry) => entry.kind === "dialogue",
  );
  return first && first.kind === "dialogue" ? first : null;
}
