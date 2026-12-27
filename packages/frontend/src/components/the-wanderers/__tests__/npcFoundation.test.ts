import { describe, expect, it } from "bun:test";
import { createInitialGameplayState } from "../logic/gameplayLoop";
import type { CollectedItemDefinition } from "../logic/gameplayTypes";
import {
  addCurrency,
  buildBlacksmithDialogueNodes,
  buildGemologistDialogueNodes,
  buildMerchantDialogueNodes,
  closeNpcInteraction,
  computeItemSellValue,
  createNpcInstance,
  DEFAULT_CURRENCY_ID,
  DIALOGUE_ACTION_OPEN_STATION,
  evaluateShopOfferAvailability,
  executeNpcService,
  findNearestInteractableNpc,
  getCurrencyBalance,
  getDialogueTypewriterConfig,
  getTypewriterStepDelayMs,
  interactWithNearestNpc,
  isNpcAvailable,
  isSafePortraitUrl,
  type NpcDefinition,
  openNpcInteraction,
  purchaseNpcShopOffer,
  removeNpc,
  resolveInteractionSectionTitle,
  resolveNpcCollision,
  resolveNpcPortraitShape,
  resolveNpcRoleBadge,
  resolveNpcStageTheme,
  SIGNPOST_TYPEWRITER_CHARS_PER_STEP,
  SIGNPOST_TYPEWRITER_DELAY_MS,
  selectNpcDialogueChoice,
  sellItemToNpc,
  setNpcEnabled,
  setWorldFlag,
  spawnNpc,
  spendCurrency,
  stepNpcs,
  TYPEWRITER_BASE_DELAY_MS,
  TYPEWRITER_CHARS_PER_STEP,
  TYPEWRITER_CLAUSE_PAUSE_MS,
  TYPEWRITER_SENTENCE_PAUSE_MS,
} from "../logic/npc";
import { DEFAULT_WANDERER_CONFIG } from "../logic/wandererSimulation";

const SAMPLE_RELIC: CollectedItemDefinition = {
  attackBonus: 6,
  color: "#f59e0b",
  description: "Test relic item",
  flavor: "Forged in a unit test.",
  id: "test-relic",
  maxHealthBonus: 15,
  moveSpeedBonus: 0.2,
  name: "Test Relic",
  rarity: "relic",
  shortTag: "+6 ATK · +15 HP",
};

const SAMPLE_RARE: CollectedItemDefinition = {
  attackBonus: 2,
  color: "#38bdf8",
  description: "Test rare trade good",
  flavor: "Shiny.",
  id: "test-gem",
  maxHealthBonus: 0,
  moveSpeedBonus: 0,
  name: "Test Gem",
  rarity: "rare",
  shortTag: "+2 ATK",
};

function createBaseState() {
  return createInitialGameplayState(DEFAULT_WANDERER_CONFIG);
}

describe("NPC Foundation — baseline state & wallet", () => {
  it("starts with empty npcs, wallet, worldFlags, and no active interaction", () => {
    const state = createBaseState();
    expect(state.npcs).toEqual([]);
    expect(state.activeNpcInteraction).toBeNull();
    expect(state.wallet).toEqual({});
    expect(state.worldFlags).toEqual({});
    expect(getCurrencyBalance(state)).toBe(0);
  });

  it("supports multi-currency wallet add/spend immutably", () => {
    const initial = createBaseState();
    const withCoins = addCurrency(initial, 50);
    const withShards = addCurrency(withCoins, 12, "shards");

    expect(getCurrencyBalance(initial)).toBe(0);
    expect(getCurrencyBalance(withShards, DEFAULT_CURRENCY_ID)).toBe(50);
    expect(getCurrencyBalance(withShards, "shards")).toBe(12);

    const failed = spendCurrency(withShards, 999);
    expect(failed.ok).toBe(false);
    expect(getCurrencyBalance(failed.gameplay)).toBe(50);

    const spent = spendCurrency(withShards, 20);
    expect(spent.ok).toBe(true);
    expect(getCurrencyBalance(spent.gameplay)).toBe(30);
    expect(getCurrencyBalance(withShards)).toBe(50);
  });
});

describe("NPC Foundation — spawning, availability, collision & movement", () => {
  const gatedNpc: NpcDefinition = {
    availability: {
      hiddenByFlags: ["npc_departed"],
      minLevel: 2,
      requiresFlags: ["met_guide"],
    },
    category: "character",
    collisionRadius: 0.6,
    hasCollision: true,
    id: "npc-gated",
    interactionRadius: 2.5,
    interactions: [
      {
        actionTag: "greet",
        id: "interact-greet",
        kind: "custom",
      },
    ],
    name: "Gated Guide",
  };

  it("gates availability on enabled, level, requiredFlags, and hiddenByFlags", () => {
    let state = spawnNpc(createBaseState(), gatedNpc, { x: 4, y: 0 });
    let npc = state.npcs?.[0];
    expect(npc).toBeDefined();
    if (!npc) return;

    expect(isNpcAvailable(npc, state)).toBe(false);

    state = { ...state, level: 2 };
    expect(isNpcAvailable(npc, state)).toBe(false);

    state = setWorldFlag(state, "met_guide", true);
    expect(isNpcAvailable(npc, state)).toBe(true);

    state = setWorldFlag(state, "npc_departed", true);
    expect(isNpcAvailable(npc, state)).toBe(false);

    state = setWorldFlag(state, "npc_departed", false);
    state = setNpcEnabled(state, "npc-gated", false);
    npc = state.npcs?.[0];
    expect(npc ? isNpcAvailable(npc, state) : true).toBe(false);
  });

  it("finds nearest interactable NPC inside interactionRadius and removes cleanly", () => {
    const def: NpcDefinition = {
      category: "station",
      id: "stall-a",
      interactionRadius: 2.2,
      interactions: [{ actionTag: "open", id: "open", kind: "custom" }],
      name: "Stall A",
    };
    let state = spawnNpc(createBaseState(), def, { x: 2, y: 0 });
    state = spawnNpc(state, def, { x: 1.5, y: 0 }, { id: "stall-b" });

    expect(findNearestInteractableNpc(state, { x: 10, y: 10 })).toBeNull();
    const nearest = findNearestInteractableNpc(state, { x: 1, y: 0 });
    expect(nearest?.npc.id).toBe("stall-b");

    state = openNpcInteraction(state, "stall-b").gameplay;
    expect(state.activeNpcInteraction?.npcId).toBe("stall-b");

    state = removeNpc(state, "stall-b");
    expect(state.npcs).toHaveLength(1);
    expect(state.activeNpcInteraction).toBeNull();
  });

  it("resolves solid NPC collision and advances idle-turn & patrol behaviors", () => {
    const patrolDef: NpcDefinition = {
      category: "character",
      collisionRadius: 0.6,
      hasCollision: true,
      id: "guard",
      interactions: [],
      movement: {
        behavior: "patrol",
        moveSpeed: 2,
        patrolPoints: [
          { x: 0, y: 0 },
          { x: 4, y: 0 },
        ],
        pauseSeconds: 0.5,
      },
      name: "Patrol Guard",
    };
    const turnDef: NpcDefinition = {
      category: "character",
      facing: 1,
      id: "lookout",
      interactions: [],
      movement: { behavior: "idle-turn" },
      name: "Lookout",
    };

    let state = spawnNpc(createBaseState(), patrolDef, { x: 0, y: 0 });
    state = spawnNpc(state, turnDef, { x: 10, y: 0 });

    const pushed = resolveNpcCollision({ x: 0.2, y: 0 }, state.npcs, 0.36);
    expect(pushed.x).toBeGreaterThanOrEqual(0.95);

    const moved = stepNpcs(state.npcs, 1, { x: 5, y: 0 });
    const guardAfter = moved.find((n) => n.id === "guard");
    const lookoutAfter = moved.find((n) => n.id === "lookout");
    expect(guardAfter?.position.x).toBeCloseTo(0, 5);
    expect(guardAfter?.patrolIndex).toBe(1);
    expect(lookoutAfter?.facing).toBe(-1);

    const afterPause = stepNpcs(moved, 1, { x: 5, y: 0 });
    const guardWalking = afterPause.find((n) => n.id === "guard");
    expect(guardWalking?.patrolPauseSeconds).toBe(0);

    const guardStepped = stepNpcs(afterPause, 1, { x: 5, y: 0 }).find(
      (n) => n.id === "guard",
    );
    expect(guardStepped?.position.x).toBeCloseTo(2, 5);
  });
});

describe("NPC Foundation — shop-like constructs (buy, barter, stock, sell)", () => {
  const merchantDef: NpcDefinition = {
    category: "station",
    id: "merchant-stall",
    interactionRadius: 3,
    interactions: [
      {
        currencyId: "coins",
        greeting: "Trades of all kinds.",
        id: "main-shop",
        kind: "shop",
        offers: [
          {
            costs: [{ amount: 40, kind: "currency" }],
            id: "offer-relic",
            name: "Relic Blade",
            reward: { item: SAMPLE_RELIC, kind: "item" },
            stock: 1,
          },
          {
            costs: [
              { amount: 10, kind: "currency" },
              { itemId: "test-gem", kind: "item", quantity: 1 },
            ],
            id: "offer-barter",
            name: "Stat Scroll",
            reward: { amount: 2, kind: "stat-points" },
          },
          {
            costs: [{ amount: 25, kind: "health" }],
            id: "offer-blood-pact",
            name: "Blood Coin Exchange",
            reward: { amount: 15, currencyId: "shards", kind: "currency" },
          },
          {
            costs: [{ kind: "free" }],
            id: "offer-sample",
            maxPurchasesPerRun: 1,
            name: "Free Tonic",
            reward: { amount: 30, kind: "heal", restoreMana: 20 },
            setsFlag: { key: "claimed_tonic", value: true },
          },
        ],
        sellPolicy: {
          currencyId: "coins",
          enabled: true,
          priceOverrides: { "test-gem": 22 },
          sellValueRatio: 0.5,
        },
        title: "Field Stall",
      },
    ],
    name: "Field Stall",
  };

  it("handles currency purchase, finite stock exhaustion, and stat updates", () => {
    let state = spawnNpc(createBaseState(), merchantDef, { x: 0, y: 0 });
    const baseAtk = state.stats.attackDamage;

    const tooPoor = purchaseNpcShopOffer(
      state,
      "merchant-stall",
      "offer-relic",
    );
    expect(tooPoor.ok).toBe(false);
    expect(tooPoor.reason).toContain("Need 40 coins");

    state = addCurrency(state, 100);
    const bought = purchaseNpcShopOffer(state, "merchant-stall", "offer-relic");
    expect(bought.ok).toBe(true);
    expect(bought.events).toContain("npc-purchase");
    expect(getCurrencyBalance(bought.gameplay)).toBe(60);
    expect(bought.gameplay.collectedItems).toHaveLength(1);
    expect(bought.gameplay.stats.attackDamage).toBe(baseAtk + 6);

    const outOfStock = purchaseNpcShopOffer(
      bought.gameplay,
      "merchant-stall",
      "offer-relic",
    );
    expect(outOfStock.ok).toBe(false);
    expect(outOfStock.reason).toBe("Out of stock");
  });

  it("handles composite barter costs, health cost safety, and purchase caps", () => {
    let state = spawnNpc(createBaseState(), merchantDef, { x: 0, y: 0 });
    state = addCurrency(state, 10);
    state = { ...state, collectedItems: [SAMPLE_RARE] };

    const bartered = purchaseNpcShopOffer(
      state,
      "merchant-stall",
      "offer-barter",
    );
    expect(bartered.ok).toBe(true);
    expect(bartered.gameplay.collectedItems).toHaveLength(0);
    expect(bartered.gameplay.unspentStatPoints).toBe(2);
    expect(getCurrencyBalance(bartered.gameplay)).toBe(0);

    const unsafeHp = purchaseNpcShopOffer(
      bartered.gameplay,
      "merchant-stall",
      "offer-blood-pact",
      { health: 20 },
    );
    expect(unsafeHp.ok).toBe(false);

    const safeHp = purchaseNpcShopOffer(
      bartered.gameplay,
      "merchant-stall",
      "offer-blood-pact",
      { health: 60 },
    );
    expect(safeHp.ok).toBe(true);
    expect(safeHp.spentHealth).toBe(25);
    expect(getCurrencyBalance(safeHp.gameplay, "shards")).toBe(15);

    const sample = purchaseNpcShopOffer(
      safeHp.gameplay,
      "merchant-stall",
      "offer-sample",
    );
    expect(sample.ok).toBe(true);
    expect(sample.healAmount).toBe(30);
    expect(sample.manaAmount).toBe(20);
    expect(sample.gameplay.worldFlags?.claimed_tonic).toBe(true);

    const shopInteraction = merchantDef.interactions[0];
    const npcInstance = sample.gameplay.npcs?.[0];
    expect(shopInteraction?.kind).toBe("shop");
    expect(npcInstance).toBeDefined();
    if (shopInteraction?.kind !== "shop" || !npcInstance) {
      return;
    }
    const sampleOffer = shopInteraction.offers[3];
    expect(sampleOffer).toBeDefined();
    if (!sampleOffer) return;

    const secondSample = evaluateShopOfferAvailability(
      sample.gameplay,
      npcInstance,
      sampleOffer,
    );
    expect(secondSample.available).toBe(false);
    expect(secondSample.reason).toBe("Purchase limit reached");
  });

  it("supports selling collected items with explicit overrides and ratio fallback", () => {
    let state = spawnNpc(createBaseState(), merchantDef, { x: 0, y: 0 });
    state = { ...state, collectedItems: [SAMPLE_RARE, SAMPLE_RELIC] };

    const shopInteraction = merchantDef.interactions[0];
    expect(shopInteraction?.kind).toBe("shop");
    if (shopInteraction?.kind !== "shop") return;
    const sellPolicy = shopInteraction.sellPolicy;
    expect(sellPolicy).toBeDefined();
    if (!sellPolicy) return;
    expect(computeItemSellValue(SAMPLE_RARE, sellPolicy)).toBe(22);
    expect(computeItemSellValue(SAMPLE_RELIC, sellPolicy)).toBe(45);

    const sold = sellItemToNpc(state, "merchant-stall", "test-gem");
    expect(sold.ok).toBe(true);
    expect(sold.earned).toBe(22);
    expect(sold.events).toContain("npc-sell");
    expect(getCurrencyBalance(sold.gameplay)).toBe(22);
    expect(sold.gameplay.collectedItems).toHaveLength(1);
  });
});

describe("NPC Foundation — dialogue & services", () => {
  it("transitions from dialogue choice to shop interaction and sets flags", () => {
    const def: NpcDefinition = {
      category: "character",
      id: "keeper",
      interactions: [
        {
          id: "talk",
          kind: "dialogue",
          nodes: [
            {
              choices: [
                {
                  id: "open-shop",
                  label: "Show wares",
                  openInteractionId: "shop",
                  setsFlag: { key: "opened_keeper_shop", value: true },
                },
                {
                  close: true,
                  id: "leave",
                  label: "Leave",
                },
              ],
              id: "start",
              text: "Hello traveler.",
            },
          ],
          startNodeId: "start",
        },
        {
          id: "shop",
          kind: "shop",
          offers: [],
        },
      ],
      name: "Keeper",
    };

    const state = spawnNpc(createBaseState(), def, { x: 0, y: 0 });
    const opened = interactWithNearestNpc(state, { x: 0.5, y: 0 });
    expect(opened.opened).toBe(true);
    expect(opened.gameplay.activeNpcInteraction?.kind).toBe("dialogue");

    const transitioned = selectNpcDialogueChoice(opened.gameplay, "open-shop");
    expect(transitioned.closed).toBe(false);
    expect(transitioned.openedInteraction?.kind).toBe("shop");
    expect(transitioned.gameplay.activeNpcInteraction?.interactionId).toBe(
      "shop",
    );
    expect(transitioned.gameplay.worldFlags?.opened_keeper_shop).toBe(true);

    const closed = closeNpcInteraction(transitioned.gameplay);
    expect(closed.activeNpcInteraction).toBeNull();
  });

  it("executes service actions with cost deduction and once-per-run gating", () => {
    const shrineDef: NpcDefinition = {
      category: "shrine",
      id: "heal-shrine",
      interactions: [
        {
          actions: [
            {
              costs: [{ amount: 15, kind: "currency" }],
              effect: { fullHeal: true, kind: "restore" },
              id: "restore",
              label: "Full Restore",
              once: true,
            },
            {
              effect: { actionTag: "custom-blessing", kind: "custom" },
              id: "bless",
              label: "Bless",
            },
          ],
          id: "service",
          kind: "service",
        },
      ],
      name: "Healing Shrine",
    };

    let state = spawnNpc(createBaseState(), shrineDef, { x: 0, y: 0 });
    state = addCurrency(state, 20);

    const used = executeNpcService(state, "heal-shrine", "restore");
    expect(used.ok).toBe(true);
    expect(used.fullHeal).toBe(true);
    expect(used.events).toContain("npc-service");
    expect(getCurrencyBalance(used.gameplay)).toBe(5);

    const usedAgain = executeNpcService(
      used.gameplay,
      "heal-shrine",
      "restore",
    );
    expect(usedAgain.ok).toBe(false);
    expect(usedAgain.reason).toBe("Already used");

    const custom = executeNpcService(used.gameplay, "heal-shrine", "bless");
    expect(custom.ok).toBe(true);
    expect(custom.customPayload?.actionTag).toBe("custom-blessing");
  });
});

describe("NPC Foundation — dialogue & modal presentation helpers", () => {
  it("resolves friendly role badges, portrait shapes, and scenic themes", () => {
    const talkInteraction: NpcDefinition["interactions"][number] = {
      id: "talk",
      kind: "dialogue",
      nodes: [{ id: "n1", text: "Hello!" }],
      startNodeId: "n1",
    };
    const waresInteraction: NpcDefinition["interactions"][number] = {
      id: "wares",
      kind: "shop",
      offers: [],
    };
    const mayor = createNpcInstance(
      {
        category: "character",
        id: "mayor",
        interactions: [talkInteraction, waresInteraction],
        name: "Mayor Rowan",
      },
      { x: 0, y: 0 },
    );
    expect(resolveNpcRoleBadge(mayor, talkInteraction)).toBe("Townsfolk");
    expect(resolveNpcRoleBadge(mayor, waresInteraction)).toBe("Merchant");
    expect(resolveNpcPortraitShape(mayor)).toBe("figure");
    expect(resolveNpcStageTheme(mayor)).toBe("meadow");
    expect(resolveInteractionSectionTitle(talkInteraction)).toBe(
      "Conversation",
    );
    expect(resolveInteractionSectionTitle(waresInteraction)).toBe("Shop Wares");

    const portalInteraction: NpcDefinition["interactions"][number] = {
      actionTag: "enter-wilds",
      id: "portal",
      kind: "custom",
      title: "Wilds Gate",
    };
    const gate = createNpcInstance(
      {
        category: "shrine",
        id: "gate",
        interactions: [portalInteraction],
        name: "Wilds Gate",
      },
      { x: 0, y: 5 },
    );
    expect(resolveNpcRoleBadge(gate, portalInteraction)).toBe("Shrine");
    expect(resolveNpcPortraitShape(gate)).toBe("shrine");
    expect(resolveNpcStageTheme(gate)).toBe("twilight");
    expect(resolveInteractionSectionTitle(portalInteraction)).toBe(
      "Wilds Gate",
    );
  });

  it("paces typewriter reveals around punctuation and validates portrait URLs", () => {
    expect(getTypewriterStepDelayMs("a")).toBe(TYPEWRITER_BASE_DELAY_MS);
    expect(getTypewriterStepDelayMs(",")).toBe(TYPEWRITER_CLAUSE_PAUSE_MS);
    expect(getTypewriterStepDelayMs("—")).toBe(TYPEWRITER_CLAUSE_PAUSE_MS);
    expect(getTypewriterStepDelayMs("!")).toBe(TYPEWRITER_SENTENCE_PAUSE_MS);
    expect(getTypewriterStepDelayMs(".")).toBe(TYPEWRITER_SENTENCE_PAUSE_MS);

    const signConfig = getDialogueTypewriterConfig("signpost");
    expect(signConfig.charsPerStep).toBe(SIGNPOST_TYPEWRITER_CHARS_PER_STEP);
    expect(signConfig.charsPerStep).toBeGreaterThan(1);
    expect(signConfig.initialDelayMs).toBe(0);
    expect(signConfig.stepDelayMs(".")).toBe(SIGNPOST_TYPEWRITER_DELAY_MS);
    expect(signConfig.stepDelayMs(".")).toBeLessThan(TYPEWRITER_BASE_DELAY_MS);

    const npcConfig = getDialogueTypewriterConfig("character");
    expect(npcConfig.charsPerStep).toBe(TYPEWRITER_CHARS_PER_STEP);
    expect(npcConfig.initialDelayMs).toBe(0);
    expect(npcConfig.stepDelayMs(".")).toBe(TYPEWRITER_SENTENCE_PAUSE_MS);

    expect(isSafePortraitUrl("https://example.com/npc.png")).toBe(true);
    expect(isSafePortraitUrl("/the-wanderers/mayor.svg")).toBe(true);
    expect(isSafePortraitUrl("data:image/svg+xml;base64,abc")).toBe(false);
    expect(isSafePortraitUrl("   ")).toBe(false);
    expect(isSafePortraitUrl(undefined)).toBe(false);
  });

  it("builds valid branching town NPC dialogues with primary station shortcuts", () => {
    const trees = [
      buildBlacksmithDialogueNodes(0, 12),
      buildBlacksmithDialogueNodes(4, 12),
      buildGemologistDialogueNodes(0, 18),
      buildGemologistDialogueNodes(5, 18),
      buildMerchantDialogueNodes(0),
      buildMerchantDialogueNodes(240),
    ];

    for (const nodes of trees) {
      const nodeIds = new Set(nodes.map((node) => node.id));
      expect(nodeIds.has("greeting")).toBe(true);
      const greeting = nodes.find((node) => node.id === "greeting");
      expect(
        greeting?.choices?.some(
          (choice) => choice.actionTag === DIALOGUE_ACTION_OPEN_STATION,
        ),
      ).toBe(true);
      for (const node of nodes) {
        for (const choice of node.choices ?? []) {
          if (choice.nextNodeId) {
            expect(nodeIds.has(choice.nextNodeId)).toBe(true);
          }
        }
      }
    }

    expect(buildBlacksmithDialogueNodes(3, 12)[0]?.text).toContain("3 of 12");
    expect(buildGemologistDialogueNodes(2, 18)[0]?.text).toContain("2 of 18");
    expect(buildMerchantDialogueNodes(175)[0]?.text).toContain("175g");
  });
});
