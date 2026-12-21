"use client";

import {
  ArrowRight,
  ChevronDown,
  Coins,
  Flame,
  Gem,
  Heart,
  Package,
  Sparkles,
  Store,
  Tag,
  WandSparkles,
  X,
} from "lucide-react";
import {
  type CSSProperties,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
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
  getTypewriterStepDelayMs,
  type NpcDialogueInteraction,
  type NpcDialogueNode,
  type NpcInstance,
  type NpcPlayerContext,
  type NpcServiceEffect,
  type NpcServiceInteraction,
  type NpcShopInteraction,
  type NpcShopReward,
  resolveActiveNpcSession,
  resolveInteractionSectionTitle,
  resolveNpcRoleBadge,
  resolveNpcStageTheme,
} from "../logic/npc";
import styles from "./NpcInteractionModal.module.scss";
import { NpcVisualStage } from "./NpcVisualStage";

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
 * Resolves the organic badge color and icon for a shop offer reward.
 */
function resolveRewardVisual(reward: NpcShopReward): {
  color: string;
  icon: React.ReactNode;
} {
  switch (reward.kind) {
    case "heal":
      return { color: "#f67778", icon: <Heart aria-hidden="true" size={18} /> };
    case "ability":
      return { color: "#ffae51", icon: <Flame aria-hidden="true" size={18} /> };
    case "item":
      return { color: "#b1a2ee", icon: <Gem aria-hidden="true" size={18} /> };
    case "backpack-item":
      return {
        color: "#6ad5aa",
        icon: <Package aria-hidden="true" size={18} />,
      };
    case "currency":
      return { color: "#ffdb57", icon: <Coins aria-hidden="true" size={18} /> };
    default:
      return {
        color: "#65bafa",
        icon: <Sparkles aria-hidden="true" size={18} />,
      };
  }
}

/**
 * Resolves the organic badge color and icon for a service action effect.
 */
function resolveServiceVisual(effect: NpcServiceEffect): {
  color: string;
  icon: React.ReactNode;
} {
  switch (effect.kind) {
    case "restore":
      return { color: "#f67778", icon: <Heart aria-hidden="true" size={18} /> };
    case "stat-points":
    case "xp":
      return {
        color: "#ffdb57",
        icon: <Sparkles aria-hidden="true" size={18} />,
      };
    default:
      return {
        color: "#b1a2ee",
        icon: <WandSparkles aria-hidden="true" size={18} />,
      };
  }
}

/**
 * Typewriter reveal hook for NPC dialogue text with punctuation pacing,
 * click/key instant-finish, and reduced-motion support.
 */
function useDialogueTypewriter(text: string | null) {
  const [revealedCount, setRevealedCount] = useState(0);

  useEffect(() => {
    if (!text) {
      setRevealedCount(0);
      return;
    }
    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) {
      setRevealedCount(text.length);
      return;
    }
    setRevealedCount(0);
  }, [text]);

  useEffect(() => {
    if (!text || revealedCount >= text.length) return;
    const prevChar = revealedCount > 0 ? (text[revealedCount - 1] ?? "") : "";
    const delay = revealedCount === 0 ? 30 : getTypewriterStepDelayMs(prevChar);
    const timer = window.setTimeout(() => {
      setRevealedCount((count) => Math.min(text.length, count + 1));
    }, delay);
    return () => window.clearTimeout(timer);
  }, [revealedCount, text]);

  const finishNow = useCallback(() => {
    if (text) setRevealedCount(text.length);
  }, [text]);

  const isTyping = Boolean(text && revealedCount < text.length);
  return { finishNow, isTyping, revealedCount };
}

/**
 * Renders the buy/sell sketchbook row list for a shop-like NPC interaction.
 */
function ShopPanel({
  activeTab,
  gameplay,
  interaction,
  npc,
  onBuyOffer,
  onSellBackpackItem,
  onSellItem,
  playerContext,
  statusMessage,
}: {
  activeTab: "buy" | "sell";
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
  statusMessage?: string | null;
}) {
  const defaultCurrencyId = interaction.currencyId ?? DEFAULT_CURRENCY_ID;
  const sellPolicy = interaction.sellPolicy;

  const renderBuyList = () => {
    if (interaction.offers.length === 0) {
      return <p className={styles.emptyText}>No wares on the shelf yet.</p>;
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
      const visual = resolveRewardVisual(offer.reward);

      return (
        <div
          className={`${styles.itemRow} ${check.available ? "" : styles.itemRowDisabled}`}
          key={offer.id}
          style={{ "--row-accent": visual.color } as CSSProperties}
        >
          <span className={styles.rowIcon}>{visual.icon}</span>
          <div className={styles.rowBody}>
            <strong>{offer.name}</strong>
            {offer.description ? <small>{offer.description}</small> : null}
            <div className={styles.metaRow}>
              <span className={styles.costTag}>{costSummary || "Free"}</span>
              {check.stockRemaining !== undefined ? (
                <span className={styles.metaTag}>
                  {check.stockRemaining} left
                </span>
              ) : null}
              {!check.available && check.reason ? (
                <span className={styles.reasonTag}>{check.reason}</span>
              ) : null}
            </div>
          </div>
          <button
            className={styles.chunkyActionBtn}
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
      return (
        <p className={styles.emptyText}>
          Your pack has no sellable loot right now.
        </p>
      );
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
              className={styles.itemRow}
              key={`bag-${stack.slotIndex}-${stack.itemId}`}
              style={{ "--row-accent": "#6ad5aa" } as CSSProperties}
            >
              <span className={styles.rowIcon}>
                <Package aria-hidden="true" size={18} />
              </span>
              <div className={styles.rowBody}>
                <strong>
                  {stack.definition.name}
                  {stack.quantity > 1 ? ` ×${stack.quantity}` : ""}
                </strong>
                <small>
                  {ITEM_CATEGORY_LABELS[stack.definition.category]} ·{" "}
                  {stack.definition.description}
                </small>
                <div className={styles.metaRow}>
                  <span className={styles.costTag}>
                    +{unitValue} {itemCurrency} each
                  </span>
                </div>
              </div>
              {onSellBackpackItem ? (
                <button
                  className={styles.chunkyActionBtn}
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
            <div
              className={styles.itemRow}
              key={`${item.id}#${seen}`}
              style={{ "--row-accent": "#b1a2ee" } as CSSProperties}
            >
              <span className={styles.rowIcon}>
                <Tag aria-hidden="true" size={18} />
              </span>
              <div className={styles.rowBody}>
                <strong>{item.name}</strong>
                <small>{item.shortTag}</small>
                <div className={styles.metaRow}>
                  <span className={styles.costTag}>
                    +{value} {sellCurrency}
                  </span>
                </div>
              </div>
              <button
                className={styles.chunkyActionBtn}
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
    <div className={styles.scrollBody}>
      {interaction.greeting ? (
        <div className={styles.speechBubbleCompact}>
          <p>{interaction.greeting}</p>
        </div>
      ) : null}
      {statusMessage ? (
        <p className={styles.statusNote} role="status">
          <Sparkles aria-hidden="true" size={14} />
          {statusMessage}
        </p>
      ) : null}
      <div className={styles.rowList}>
        {activeTab === "buy" ? renderBuyList() : renderSellList()}
      </div>
    </div>
  );
}

/**
 * Renders a linear or branching dialogue node with typewriter pacing,
 * comic speech bubble pointer, and numbered choice buttons.
 */
function DialoguePanel({
  dialogueNode,
  finishNow,
  gameplay,
  isTyping,
  onSelectDialogueChoice,
  revealedCount,
}: {
  dialogueNode: NpcDialogueNode;
  finishNow: () => void;
  gameplay: GameplayState;
  interaction: NpcDialogueInteraction;
  isTyping: boolean;
  onSelectDialogueChoice: (choiceId?: string) => void;
  revealedCount: number;
}) {
  const choices = getAvailableDialogueChoices(
    dialogueNode,
    gameplay.worldFlags,
  );
  const visibleText = dialogueNode.text.slice(0, revealedCount);
  const hiddenText = dialogueNode.text.slice(revealedCount);

  return (
    <div className={styles.dialogueLayout}>
      <button
        aria-label={isTyping ? "Finish reading line" : "Dialogue line"}
        className={styles.speechBubble}
        data-typing={isTyping}
        onClick={isTyping ? finishNow : undefined}
        type="button"
      >
        {dialogueNode.speaker ? (
          <span className={styles.speakerTag}>{dialogueNode.speaker}</span>
        ) : null}
        <p className={styles.dialogueText}>
          <span>{visibleText}</span>
          {hiddenText ? (
            <span aria-hidden="true" className={styles.ghostText}>
              {hiddenText}
            </span>
          ) : null}
        </p>
        <span aria-hidden="true" className={styles.bubbleCue}>
          {isTyping ? (
            "Click or Space to skip"
          ) : (
            <ChevronDown className={styles.continueChevron} size={16} />
          )}
        </span>
      </button>

      <div className={styles.choiceList}>
        {choices.length > 0 ? (
          choices.map((choice, idx) => (
            <button
              className={styles.choiceBtn}
              key={choice.id}
              onClick={() => onSelectDialogueChoice(choice.id)}
              type="button"
            >
              <span className={styles.choiceKeycap}>{idx + 1}</span>
              <span className={styles.choiceLabel}>{choice.label}</span>
              <ArrowRight
                aria-hidden="true"
                className={styles.choiceArrow}
                size={16}
                strokeWidth={2.75}
              />
            </button>
          ))
        ) : (
          <button
            className={`${styles.choiceBtn} ${styles.choiceBtnPrimary}`}
            onClick={() => onSelectDialogueChoice()}
            type="button"
          >
            <span className={styles.choiceKeycap}>Space</span>
            <span className={styles.choiceLabel}>
              {dialogueNode.nextNodeId ? "Continue" : "Farewell"}
            </span>
            <ArrowRight
              aria-hidden="true"
              className={styles.choiceArrow}
              size={16}
              strokeWidth={2.75}
            />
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
    <div className={styles.scrollBody}>
      {interaction.description ? (
        <div className={styles.speechBubbleCompact}>
          <p>{interaction.description}</p>
        </div>
      ) : null}
      {statusMessage ? (
        <p className={styles.statusNote} role="status">
          <Sparkles aria-hidden="true" size={14} />
          {statusMessage}
        </p>
      ) : null}
      {interaction.actions.length === 0 ? (
        <p className={styles.emptyText}>No services available right now.</p>
      ) : (
        <div className={styles.rowList}>
          {interaction.actions.map((action) => {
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
            const visual = resolveServiceVisual(action.effect);

            return (
              <div
                className={`${styles.itemRow} ${check.available ? "" : styles.itemRowDisabled}`}
                key={action.id}
                style={{ "--row-accent": visual.color } as CSSProperties}
              >
                <span className={styles.rowIcon}>{visual.icon}</span>
                <div className={styles.rowBody}>
                  <strong>{action.label}</strong>
                  {action.description ? (
                    <small>{action.description}</small>
                  ) : null}
                  <div className={styles.metaRow}>
                    <span className={styles.costTag}>{costSummary}</span>
                    {!check.available && check.reason ? (
                      <span className={styles.reasonTag}>{check.reason}</span>
                    ) : null}
                  </div>
                </div>
                <button
                  className={styles.chunkyActionBtn}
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
          })}
        </div>
      )}
    </div>
  );
}

/**
 * Storybook two-column NPC Interaction Dialog matching `CharacterSheetModal`:
 * - Left pane: illustrated scenic NPC portrait stage, tilted role ribbon, name,
 *   and dark ink footer strip (wallet balances or keyboard hints).
 * - Right pane: typewriter speech bubble with numbered choices, tactile shop/service
 *   rows, or portal/custom action cards.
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

  const activeDialogueText =
    interaction?.kind === "dialogue" && dialogueNode ? dialogueNode.text : null;
  const { finishNow, isTyping, revealedCount } =
    useDialogueTypewriter(activeDialogueText);

  const availableChoices = useMemo(() => {
    if (interaction?.kind !== "dialogue" || !dialogueNode) return [];
    return getAvailableDialogueChoices(dialogueNode, gameplay.worldFlags);
  }, [dialogueNode, gameplay.worldFlags, interaction?.kind]);

  useEffect(() => {
    if (!npc || !interaction) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isTextField =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      if (isTextField) return;

      if (interaction.kind === "dialogue" && dialogueNode) {
        if (event.code === "Space" || event.code === "Enter") {
          event.preventDefault();
          if (isTyping) {
            finishNow();
            return;
          }
          if (availableChoices.length === 0) {
            onSelectDialogueChoice();
            return;
          }
          const soleChoice =
            availableChoices.length === 1 ? availableChoices[0] : undefined;
          if (soleChoice) {
            onSelectDialogueChoice(soleChoice.id);
          }
          return;
        }

        if (event.code.startsWith("Digit")) {
          const index = Number(event.code.slice(5)) - 1;
          const picked = index >= 0 ? availableChoices[index] : undefined;
          if (picked) {
            event.preventDefault();
            onSelectDialogueChoice(picked.id);
          }
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    availableChoices,
    dialogueNode,
    finishNow,
    interaction,
    isTyping,
    npc,
    onSelectDialogueChoice,
  ]);

  if (!npc || !interaction) return null;

  const roleBadge = resolveNpcRoleBadge(npc, interaction);
  const stageTheme = resolveNpcStageTheme(npc);
  const sectionTitle = resolveInteractionSectionTitle(interaction);
  const canSell =
    interaction.kind === "shop" && Boolean(interaction.sellPolicy?.enabled);
  const activeShopTab = canSell ? shopTab : "buy";
  const shopCurrencyIds =
    interaction.kind === "shop" ? collectShopCurrencyIds(interaction) : [];

  return (
    <div className={styles.backdrop}>
      <button
        aria-label="Close interaction"
        className={styles.dismissLayer}
        onClick={onClose}
        tabIndex={-1}
        type="button"
      />
      <div
        aria-labelledby="wanderers-npc-title"
        aria-modal="true"
        className={styles.modal}
        role="dialog"
      >
        {/* LEFT PANE — Illustrated NPC stage matching CharacterSheetModal */}
        <aside className={styles.npcLeft} data-theme={stageTheme}>
          <div className={styles.npcIdentity}>
            <span className={styles.rolePill}>{roleBadge}</span>
            <h2 className={styles.npcName} id="wanderers-npc-title">
              {npc.definition.name}
            </h2>
            {npc.definition.title ? (
              <span className={styles.npcTitle}>{npc.definition.title}</span>
            ) : null}
          </div>

          <NpcVisualStage
            interactionKind={interaction.kind}
            isSpeaking={isTyping}
            npc={npc}
          />

          <div className={styles.npcFooterBar}>
            {interaction.kind === "shop" ? (
              <div className={styles.footerWallet}>
                {shopCurrencyIds.map((currencyId) => {
                  const meta = interaction.currencyMeta?.find(
                    (entry) => entry.id === currencyId,
                  );
                  const label = meta?.label ?? currencyId;
                  return (
                    <div className={styles.footerWalletRow} key={currencyId}>
                      <Coins aria-hidden="true" color="#ffdb57" size={16} />
                      <b>{label}</b>
                      <span>{getCurrencyBalance(gameplay, currencyId)}</span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className={styles.footerHints}>
                {interaction.kind === "dialogue" ? (
                  <>
                    <div className={styles.hintRow}>
                      <kbd>Space</kbd>
                      <span>{isTyping ? "Skip text" : "Continue"}</span>
                    </div>
                    {availableChoices.length > 0 ? (
                      <div className={styles.hintRow}>
                        <kbd>1–{availableChoices.length}</kbd>
                        <span>Pick reply</span>
                      </div>
                    ) : null}
                  </>
                ) : null}
                <div className={styles.hintRow}>
                  <kbd>Esc</kbd>
                  <span>Close</span>
                </div>
              </div>
            )}
          </div>
        </aside>

        {/* RIGHT PANE — Speech bubble, choices, shop wares, services, or portal CTA */}
        <div className={styles.npcRight}>
          <div className={styles.npcTopBar}>
            <h3>{sectionTitle}</h3>

            {interaction.kind === "shop" && canSell ? (
              <div className={styles.tabGroup} role="tablist">
                <button
                  aria-selected={activeShopTab === "buy"}
                  className={styles.tabPill}
                  data-active={activeShopTab === "buy"}
                  onClick={() => setShopTab("buy")}
                  role="tab"
                  type="button"
                >
                  <Store aria-hidden="true" size={14} />
                  Buy
                </button>
                <button
                  aria-selected={activeShopTab === "sell"}
                  className={styles.tabPill}
                  data-active={activeShopTab === "sell"}
                  onClick={() => setShopTab("sell")}
                  role="tab"
                  type="button"
                >
                  <Coins aria-hidden="true" size={14} />
                  Sell
                </button>
              </div>
            ) : null}

            {interaction.kind === "dialogue" && npc.interactionCount > 1 ? (
              <span className={styles.statusChip}>
                <Sparkles aria-hidden="true" size={14} />
                Visit #{npc.interactionCount}
              </span>
            ) : null}

            <button
              aria-label="Close interaction"
              className={styles.closeBtn}
              onClick={onClose}
              type="button"
            >
              <X aria-hidden="true" size={18} />
            </button>
          </div>

          {interaction.kind === "shop" ? (
            <ShopPanel
              activeTab={activeShopTab}
              gameplay={gameplay}
              interaction={interaction}
              npc={npc}
              onBuyOffer={onBuyOffer}
              onSellBackpackItem={onSellBackpackItem}
              onSellItem={onSellItem}
              playerContext={playerContext}
              statusMessage={statusMessage}
            />
          ) : null}

          {interaction.kind === "dialogue" && dialogueNode ? (
            <DialoguePanel
              dialogueNode={dialogueNode}
              finishNow={finishNow}
              gameplay={gameplay}
              interaction={interaction}
              isTyping={isTyping}
              onSelectDialogueChoice={onSelectDialogueChoice}
              revealedCount={revealedCount}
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
            <div className={styles.dialogueLayout}>
              {interaction.description ? (
                <div className={styles.speechBubble}>
                  <p className={styles.dialogueText}>
                    {interaction.description}
                  </p>
                </div>
              ) : null}
              <div className={styles.choiceList}>
                {onCustomAction ? (
                  <button
                    className={`${styles.choiceBtn} ${styles.choiceBtnPrimary}`}
                    onClick={() =>
                      onCustomAction(interaction.actionTag, interaction.data)
                    }
                    type="button"
                  >
                    <span className={styles.choiceKeycap}>
                      <Sparkles aria-hidden="true" size={13} />
                    </span>
                    <span className={styles.choiceLabel}>
                      {interaction.label ?? "Continue"}
                    </span>
                    <ArrowRight
                      aria-hidden="true"
                      className={styles.choiceArrow}
                      size={16}
                      strokeWidth={2.75}
                    />
                  </button>
                ) : null}
                <button
                  className={styles.choiceBtn}
                  onClick={onClose}
                  type="button"
                >
                  <span className={styles.choiceKeycap}>Esc</span>
                  <span className={styles.choiceLabel}>Stay here</span>
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
