"use client";

import { Coins, X } from "lucide-react";
import { useState } from "react";
import type { GameplayState } from "../logic/gameplayTypes";
import {
  getBackpackState,
  getItemSellPrice,
  ITEM_CATEGORY_LABELS,
  isItemSellable,
} from "../logic/inventory";
import {
  computeItemSellValue,
  DEFAULT_CURRENCY_ID,
  evaluateServiceActionAvailability,
  evaluateShopOfferAvailability,
  formatNpcCost,
  getAvailableDialogueChoices,
  getCurrencyBalance,
  type NpcDialogueInteraction,
  type NpcDialogueNode,
  type NpcInstance,
  type NpcInteraction,
  type NpcPlayerContext,
  type NpcServiceInteraction,
  type NpcShopInteraction,
  resolveActiveNpcSession,
} from "../logic/npc";
import styles from "./NpcInteractionModal.module.scss";

interface NpcInteractionModalProps {
  gameplay: GameplayState;
  playerContext?: NpcPlayerContext;
  statusMessage?: string | null;
  onBuyOffer: (npcId: string, offerId: string, interactionId: string) => void;
  onClose: () => void;
  onCustomAction?: (actionTag: string, data?: Record<string, unknown>) => void;
  onExecuteService: (
    npcId: string,
    serviceId: string,
    interactionId: string,
  ) => void;
  onSelectDialogueChoice: (choiceId?: string) => void;
  onSellBackpackItem?: (
    npcId: string,
    slotIndex: number,
    quantity: number,
    interactionId: string,
  ) => void;
  onSellItem: (npcId: string, itemIndex: number, interactionId: string) => void;
}

/**
 * Collects unique currency ids shown in the shop wallet strip.
 */
function collectShopCurrencyIds(shop: NpcShopInteraction): string[] {
  const ids = new Set<string>([shop.currencyId ?? DEFAULT_CURRENCY_ID]);
  if (shop.sellPolicy?.currencyId) ids.add(shop.sellPolicy.currencyId);
  for (const offer of shop.offers) {
    for (const cost of offer.costs) {
      if (cost.kind === "currency") {
        ids.add(cost.currencyId ?? shop.currencyId ?? DEFAULT_CURRENCY_ID);
      }
    }
    if (offer.reward.kind === "currency") {
      ids.add(
        offer.reward.currencyId ?? shop.currencyId ?? DEFAULT_CURRENCY_ID,
      );
    }
  }
  return Array.from(ids);
}

/**
 * Resolves the optional subtitle shown beneath the modal heading.
 */
function resolveSubtitle(
  npc: NpcInstance,
  interaction: NpcInteraction,
): string | undefined {
  if (interaction.kind === "shop") {
    return interaction.greeting ?? npc.definition.title;
  }
  if (interaction.kind === "service") {
    return interaction.description ?? npc.definition.title;
  }
  return npc.definition.title;
}

/**
 * Renders the buy/sell panel for a shop-like NPC interaction.
 */
function ShopPanel({
  gameplay,
  interaction,
  npc,
  onBuyOffer,
  onSellBackpackItem,
  onSellItem,
  playerContext,
  shopTab,
  setShopTab,
  statusMessage,
}: {
  gameplay: GameplayState;
  interaction: NpcShopInteraction;
  npc: NpcInstance;
  onBuyOffer: (npcId: string, offerId: string, interactionId: string) => void;
  onSellBackpackItem?: (
    npcId: string,
    slotIndex: number,
    quantity: number,
    interactionId: string,
  ) => void;
  onSellItem: (npcId: string, itemIndex: number, interactionId: string) => void;
  playerContext?: NpcPlayerContext;
  setShopTab: (tab: "buy" | "sell") => void;
  shopTab: "buy" | "sell";
  statusMessage?: string | null;
}) {
  const defaultCurrencyId = interaction.currencyId ?? DEFAULT_CURRENCY_ID;
  const currencyIds = collectShopCurrencyIds(interaction);
  const sellPolicy = interaction.sellPolicy;
  const canSell = Boolean(sellPolicy?.enabled);
  const activeTab = canSell ? shopTab : "buy";

  const renderBuyList = () => {
    if (interaction.offers.length === 0) {
      return <p className={styles.emptyText}>No offers available.</p>;
    }
    return interaction.offers.map((offer) => {
      const check = evaluateShopOfferAvailability(
        gameplay,
        npc,
        offer,
        defaultCurrencyId,
        playerContext,
      );
      const costSummary = offer.costs
        .map((cost) => formatNpcCost(cost, defaultCurrencyId))
        .join(" + ");
      return (
        <div
          className={`${styles.card} ${check.available ? "" : styles.cardDisabled}`}
          key={offer.id}
        >
          <div className={styles.cardInfo}>
            <span className={styles.cardTitle}>{offer.name}</span>
            {offer.description ? (
              <span className={styles.cardDesc}>{offer.description}</span>
            ) : null}
            <div className={styles.metaRow}>
              <span className={styles.metaTag}>{costSummary || "Free"}</span>
              {check.stockRemaining !== undefined ? (
                <span className={styles.metaTag}>
                  Stock: {check.stockRemaining}
                </span>
              ) : null}
              {!check.available && check.reason ? (
                <span className={styles.metaTag}>{check.reason}</span>
              ) : null}
            </div>
          </div>
          <button
            className={styles.actionBtn}
            disabled={!check.available}
            onClick={() => onBuyOffer(npc.id, offer.id, interaction.id)}
            type="button"
          >
            Buy
          </button>
        </div>
      );
    });
  };

  const renderSellList = () => {
    const sellCurrency = sellPolicy?.currencyId ?? defaultCurrencyId;
    const allowBackpack = sellPolicy?.allowBackpackItems !== false;
    const ratio = sellPolicy?.sellValueRatio ?? 1;
    const sellableBackpackStacks = allowBackpack
      ? getBackpackState(gameplay).slots.filter(
          (slot): slot is NonNullable<typeof slot> =>
            slot !== null && isItemSellable(slot.definition),
        )
      : [];
    const hasRelics = gameplay.collectedItems.length > 0;
    const hasBackpack = sellableBackpackStacks.length > 0;
    if (!hasRelics && !hasBackpack) {
      return <p className={styles.emptyText}>No sellable items.</p>;
    }
    const seenCounts = new Map<string, number>();
    return (
      <>
        {sellableBackpackStacks.map((stack) => {
          const override = sellPolicy?.priceOverrides?.[stack.itemId];
          const unitValue =
            override !== undefined && Number.isFinite(override)
              ? Math.max(0, Math.floor(override))
              : getItemSellPrice(stack.definition, stack.instanceData, ratio);
          const itemCurrency = stack.definition.currencyId ?? sellCurrency;
          return (
            <div
              className={styles.card}
              key={`bag-${stack.slotIndex}-${stack.itemId}`}
            >
              <div className={styles.cardInfo}>
                <span className={styles.cardTitle}>
                  {stack.definition.name}{" "}
                  {stack.quantity > 1 ? `×${stack.quantity}` : ""}
                </span>
                <span className={styles.cardDesc}>
                  {ITEM_CATEGORY_LABELS[stack.definition.category]} ·{" "}
                  {stack.definition.description}
                </span>
                <div className={styles.metaRow}>
                  <span className={styles.metaTag}>
                    +{unitValue} {itemCurrency} each
                  </span>
                </div>
              </div>
              {onSellBackpackItem ? (
                <button
                  className={styles.actionBtn}
                  onClick={() =>
                    onSellBackpackItem(
                      npc.id,
                      stack.slotIndex,
                      1,
                      interaction.id,
                    )
                  }
                  type="button"
                >
                  Sell 1
                </button>
              ) : null}
            </div>
          );
        })}
        {gameplay.collectedItems.map((item, idx) => {
          const seen = (seenCounts.get(item.id) ?? 0) + 1;
          seenCounts.set(item.id, seen);
          const value = sellPolicy ? computeItemSellValue(item, sellPolicy) : 0;
          return (
            <div className={styles.card} key={`${item.id}#${seen}`}>
              <div className={styles.cardInfo}>
                <span className={styles.cardTitle}>{item.name}</span>
                <span className={styles.cardDesc}>{item.shortTag}</span>
                <div className={styles.metaRow}>
                  <span className={styles.metaTag}>
                    +{value} {sellCurrency}
                  </span>
                </div>
              </div>
              <button
                className={styles.actionBtn}
                onClick={() => onSellItem(npc.id, idx, interaction.id)}
                type="button"
              >
                Sell
              </button>
            </div>
          );
        })}
      </>
    );
  };

  return (
    <>
      <div className={styles.walletBar}>
        <div className={styles.walletList}>
          {currencyIds.map((currencyId) => {
            const meta = interaction.currencyMeta?.find(
              (entry) => entry.id === currencyId,
            );
            const label = meta?.label ?? currencyId;
            return (
              <span className={styles.currencyPill} key={currencyId}>
                <Coins aria-hidden="true" size={13} />
                {getCurrencyBalance(gameplay, currencyId)} {label}
              </span>
            );
          })}
        </div>
        {canSell ? (
          <div className={styles.tabRow}>
            <button
              className={`${styles.tabBtn} ${activeTab === "buy" ? styles.tabBtnActive : ""}`}
              onClick={() => setShopTab("buy")}
              type="button"
            >
              Buy
            </button>
            <button
              className={`${styles.tabBtn} ${activeTab === "sell" ? styles.tabBtnActive : ""}`}
              onClick={() => setShopTab("sell")}
              type="button"
            >
              Sell
            </button>
          </div>
        ) : null}
      </div>

      <div className={styles.body}>
        {statusMessage ? (
          <p className={styles.statusNote}>{statusMessage}</p>
        ) : null}
        {activeTab === "buy" ? renderBuyList() : renderSellList()}
      </div>
    </>
  );
}

/**
 * Renders a linear or branching dialogue node.
 */
function DialoguePanel({
  dialogueNode,
  gameplay,
  onSelectDialogueChoice,
}: {
  dialogueNode: NpcDialogueNode;
  gameplay: GameplayState;
  interaction: NpcDialogueInteraction;
  onSelectDialogueChoice: (choiceId?: string) => void;
}) {
  const choices = getAvailableDialogueChoices(
    dialogueNode,
    gameplay.worldFlags,
  );
  return (
    <div className={styles.body}>
      {dialogueNode.speaker ? (
        <span className={styles.kicker}>{dialogueNode.speaker}</span>
      ) : null}
      <p className={styles.dialogueText}>{dialogueNode.text}</p>
      <div className={styles.choiceList}>
        {choices.length > 0 ? (
          choices.map((choice) => (
            <button
              className={styles.choiceBtn}
              key={choice.id}
              onClick={() => onSelectDialogueChoice(choice.id)}
              type="button"
            >
              {choice.label}
            </button>
          ))
        ) : (
          <button
            className={styles.choiceBtn}
            onClick={() => onSelectDialogueChoice()}
            type="button"
          >
            {dialogueNode.nextNodeId ? "Continue" : "Close"}
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Renders a service interaction panel (healing, upgrades, blessings, custom actions).
 */
function ServicePanel({
  gameplay,
  interaction,
  npc,
  onExecuteService,
  playerContext,
  statusMessage,
}: {
  gameplay: GameplayState;
  interaction: NpcServiceInteraction;
  npc: NpcInstance;
  onExecuteService: (
    npcId: string,
    serviceId: string,
    interactionId: string,
  ) => void;
  playerContext?: NpcPlayerContext;
  statusMessage?: string | null;
}) {
  return (
    <div className={styles.body}>
      {statusMessage ? (
        <p className={styles.statusNote}>{statusMessage}</p>
      ) : null}
      {interaction.actions.length === 0 ? (
        <p className={styles.emptyText}>No services available.</p>
      ) : (
        interaction.actions.map((action) => {
          const check = evaluateServiceActionAvailability(
            gameplay,
            npc,
            action,
            DEFAULT_CURRENCY_ID,
            playerContext,
          );
          const costs = action.costs ?? [];
          const costSummary =
            costs.length > 0
              ? costs.map((cost) => formatNpcCost(cost)).join(" + ")
              : "Free";
          return (
            <div
              className={`${styles.card} ${check.available ? "" : styles.cardDisabled}`}
              key={action.id}
            >
              <div className={styles.cardInfo}>
                <span className={styles.cardTitle}>{action.label}</span>
                {action.description ? (
                  <span className={styles.cardDesc}>{action.description}</span>
                ) : null}
                <div className={styles.metaRow}>
                  <span className={styles.metaTag}>{costSummary}</span>
                  {!check.available && check.reason ? (
                    <span className={styles.metaTag}>{check.reason}</span>
                  ) : null}
                </div>
              </div>
              <button
                className={styles.actionBtn}
                disabled={!check.available}
                onClick={() =>
                  onExecuteService(npc.id, action.id, interaction.id)
                }
                type="button"
              >
                Use
              </button>
            </div>
          );
        })
      )}
    </div>
  );
}

/**
 * Minimal generic sketchbook dialog rendering the active NPC interaction
 * (`shop`, `dialogue`, `service`, or `custom`).
 * @param props - Live gameplay state, player context, and action callbacks
 * @returns Accessible NPC interaction dialog, or `null` when no interaction is active
 */
export function NpcInteractionModal({
  gameplay,
  onBuyOffer,
  onClose,
  onCustomAction,
  onExecuteService,
  onSelectDialogueChoice,
  onSellBackpackItem,
  onSellItem,
  playerContext,
  statusMessage,
}: NpcInteractionModalProps) {
  const [shopTab, setShopTab] = useState<"buy" | "sell">("buy");
  const { dialogueNode, interaction, npc } = resolveActiveNpcSession(gameplay);

  if (!npc || !interaction) return null;

  const heading = interaction.title ?? npc.definition.name;
  const subheading = resolveSubtitle(npc, interaction);

  return (
    <div className={styles.backdrop}>
      <div
        aria-labelledby="wanderers-npc-title"
        aria-modal="true"
        className={styles.modal}
        role="dialog"
      >
        <div className={styles.header}>
          <div>
            <span className={styles.kicker}>
              {npc.definition.category} · {interaction.kind}
            </span>
            <h2 className={styles.title} id="wanderers-npc-title">
              {heading}
            </h2>
            {subheading ? (
              <p className={styles.subtitle}>{subheading}</p>
            ) : null}
          </div>
          <button
            aria-label="Close interaction"
            className={styles.closeBtn}
            onClick={onClose}
            type="button"
          >
            <X aria-hidden="true" size={16} />
          </button>
        </div>

        {interaction.kind === "shop" ? (
          <ShopPanel
            gameplay={gameplay}
            interaction={interaction}
            npc={npc}
            onBuyOffer={onBuyOffer}
            onSellBackpackItem={onSellBackpackItem}
            onSellItem={onSellItem}
            playerContext={playerContext}
            setShopTab={setShopTab}
            shopTab={shopTab}
            statusMessage={statusMessage}
          />
        ) : null}

        {interaction.kind === "dialogue" && dialogueNode ? (
          <DialoguePanel
            dialogueNode={dialogueNode}
            gameplay={gameplay}
            interaction={interaction}
            onSelectDialogueChoice={onSelectDialogueChoice}
          />
        ) : null}

        {interaction.kind === "service" ? (
          <ServicePanel
            gameplay={gameplay}
            interaction={interaction}
            npc={npc}
            onExecuteService={onExecuteService}
            playerContext={playerContext}
            statusMessage={statusMessage}
          />
        ) : null}

        {interaction.kind === "custom" ? (
          <div className={styles.body}>
            {interaction.description ? (
              <p className={styles.dialogueText}>{interaction.description}</p>
            ) : null}
            <div className={styles.choiceList}>
              {onCustomAction ? (
                <button
                  className={styles.choiceBtn}
                  onClick={() =>
                    onCustomAction(interaction.actionTag, interaction.data)
                  }
                  type="button"
                >
                  {interaction.label ?? "Continue"}
                </button>
              ) : null}
              <button
                className={styles.choiceBtn}
                onClick={onClose}
                type="button"
              >
                Close
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
