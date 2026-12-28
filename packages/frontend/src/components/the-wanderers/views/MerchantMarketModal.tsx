"use client";

import {
  Archive,
  Backpack,
  Coins,
  Crown,
  MessageCircle,
  ShoppingBag,
  Store,
  X,
} from "lucide-react";
import { type CSSProperties, useCallback, useMemo, useState } from "react";
import { getMaterialIconUrl } from "../data/materialVisualSet";
import type { GameplayState } from "../logic/gameplayTypes";
import { createMerchantNpcDefinition } from "../logic/homeTown";
import {
  type BackpackItemCategory,
  type BackpackStack,
  type BackpackState,
  countBackpackItem,
  getItemSellPrice,
  ITEM_CATEGORY_LABELS,
  isItemSellable,
} from "../logic/inventory";
import {
  countMaterialAcrossContainers,
  MERCHANT_BUY_OFFERS,
  type MerchantBuyOffer,
} from "../logic/metaProgression";
import {
  buildMerchantDialogueNodes,
  createNpcInstance,
  DEFAULT_CURRENCY_ID,
  DIALOGUE_ACTION_OPEN_STATION,
  getCurrencyBalance,
  META_FLAG_MET_MERCHANT,
  type NpcDialogueChoice,
} from "../logic/npc";
import { getWeaponGemById } from "../logic/weaponGems";
import { getGemIdFromBackpackStack } from "../logic/weaponGems/loot";
import styles from "./MetaStations.module.scss";
import {
  NpcDialogShell,
  NpcDialogueView,
  useDialogueTypewriter,
} from "./NpcDialogShell";
import npcStyles from "./NpcInteractionModal.module.scss";
import { FacetedGemIcon } from "./WeaponForgeModal";

interface MerchantMarketModalProps {
  backpack: BackpackState;
  gameplay: GameplayState;
  onBuyOffer: (offer: MerchantBuyOffer, quantity: number) => void;
  onClose: () => void;
  onMarkMet?: (flagKey: string) => void;
  onSellAllTreasures: () => void;
  onSellSlot: (
    source: "pack" | "vault",
    slotIndex: number,
    quantity: number,
  ) => void;
  stash: BackpackState;
  statusMessage?: string | null;
}

type SellCategoryFilter =
  "all" | "consumable" | "gem" | "ingredient" | "valuable";
type BuyCategoryFilter = "all" | "consumable" | "ingredient";

interface SellableEntry {
  key: string;
  slotIndex: number;
  source: "pack" | "vault";
  stack: BackpackStack;
  unitPrice: number;
}

const SELL_CATEGORY_FILTERS: readonly SellCategoryFilter[] = [
  "all",
  "valuable",
  "ingredient",
  "consumable",
  "gem",
];

const BUY_CATEGORY_FILTERS: readonly BuyCategoryFilter[] = [
  "all",
  "ingredient",
  "consumable",
];

/**
 * Returns the display label for a category filter pill matching `HomeChestModal`.
 */
function getFilterLabel(category: "all" | BackpackItemCategory): string {
  if (category === "all") return "All";
  return ITEM_CATEGORY_LABELS[category];
}

/**
 * Renders the icon for a sellable stack (faceted gem, hand-drawn item PNG, or crown fallback).
 */
function renderStackArtwork(
  stack: BackpackStack,
  size: number,
  className?: string,
) {
  const gemId = getGemIdFromBackpackStack(stack);
  const gemDef = gemId ? getWeaponGemById(gemId) : undefined;
  if (gemDef) {
    return <FacetedGemIcon color={gemDef.color} cut={gemDef.cut} size={size} />;
  }
  const iconUrl = getMaterialIconUrl(stack.itemId);
  if (iconUrl) {
    return (
      // biome-ignore lint/performance/noImgElement: lightweight static item icon
      <img
        alt={stack.definition.name}
        className={className}
        src={iconUrl}
        style={{ height: size, objectFit: "contain", width: size }}
      />
    );
  }
  return <Crown aria-hidden="true" size={Math.round(size * 0.65)} />;
}

/**
 * Renders the icon for a merchant buy offer.
 */
function renderOfferArtwork(offer: MerchantBuyOffer, size: number) {
  const iconUrl = getMaterialIconUrl(offer.definition.id);
  if (iconUrl) {
    return (
      // biome-ignore lint/performance/noImgElement: lightweight static item icon
      <img
        alt={offer.definition.name}
        src={iconUrl}
        style={{ height: size, objectFit: "contain", width: size }}
      />
    );
  }
  return <ShoppingBag aria-hidden="true" size={Math.round(size * 0.65)} />;
}

interface SellSectionGridProps {
  activeSellKey: string | null;
  entries: readonly SellableEntry[];
  icon: React.ReactNode;
  onSelect: (key: string) => void;
  title: string;
}

/**
 * Renders one container compartment (`Your Pack` or `Town Vault`) inside the
 * Sell tab using the same chunky tile pattern as the rest of The Wanderers UI.
 */
function SellSectionGrid({
  activeSellKey,
  entries,
  icon,
  onSelect,
  title,
}: SellSectionGridProps) {
  if (entries.length === 0) return null;
  return (
    <section className={styles.groupSection}>
      <div className={styles.groupHeader}>
        {icon}
        <span>{title}</span>
        <span className={styles.groupHeaderCount}>
          {entries.length} {entries.length === 1 ? "item" : "items"}
        </span>
      </div>
      <div className={styles.cardGrid}>
        {entries.map((entry) => {
          const isTreasure = entry.stack.definition.category === "valuable";
          const isSelected = activeSellKey === entry.key;
          const accent = entry.stack.definition.color ?? "#f59e0b";
          return (
            <button
              aria-pressed={isSelected}
              className={`${styles.slotCard} ${isSelected ? styles.slotCardSelected : ""}`}
              key={entry.key}
              onClick={() => onSelect(entry.key)}
              style={{ "--slot-bg": `${accent}26` } as CSSProperties}
              type="button"
            >
              <span
                className={`${styles.badgeTop} ${isTreasure ? "" : styles.badgeGreen}`}
              >
                ×{entry.stack.quantity}
              </span>
              <div className={styles.medallion}>
                {renderStackArtwork(entry.stack, 36, styles.medallionImg)}
              </div>
              <span className={styles.cardName}>
                {entry.stack.definition.name}
              </span>
              <span className={styles.cardSub}>{entry.unitPrice}g</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

interface MerchantSellDetailPanelProps {
  entry: SellableEntry;
  onClose: () => void;
  onSellSlot: (
    source: "pack" | "vault",
    slotIndex: number,
    quantity: number,
  ) => void;
}

/**
 * Docked right-side detail window for inspecting and selling a selected item
 * from either Your Pack or the Town Vault, matching Bram & Lyra's workshop UI.
 */
function MerchantSellDetailPanel({
  entry,
  onClose,
  onSellSlot,
}: MerchantSellDetailPanelProps) {
  const accent = entry.stack.definition.color ?? "#f59e0b";
  const totalValue = entry.unitPrice * entry.stack.quantity;
  const locationLabel = entry.source === "pack" ? "Your Pack" : "Town Vault";
  const categoryLabel = ITEM_CATEGORY_LABELS[entry.stack.definition.category];
  const hasMultiple = entry.stack.quantity > 1;

  return (
    <aside
      aria-label={`${entry.stack.definition.name} details`}
      className={styles.detailWindow}
      style={
        {
          "--detail-bg": `${accent}2b`,
          "--detail-glow": `${accent}42`,
        } as CSSProperties
      }
    >
      <div className={styles.detailHero}>
        <div className={styles.detailHeroTop}>
          <span className={styles.detailKindBadge}>{categoryLabel}</span>
          <button
            aria-label="Close item details"
            className={styles.detailCloseBtn}
            onClick={onClose}
            type="button"
          >
            <X aria-hidden="true" size={16} />
          </button>
        </div>

        <div className={styles.detailPedestal}>
          <div className={styles.detailArt}>
            {renderStackArtwork(entry.stack, 78)}
          </div>
        </div>

        <h3 className={styles.detailTitle}>{entry.stack.definition.name}</h3>
        <p className={styles.detailTagline}>Stored in {locationLabel}</p>
      </div>

      <div className={styles.detailBody}>
        <p className={styles.detailDescription}>
          {entry.stack.definition.description}
        </p>

        <div className={styles.detailSpecGrid}>
          <div className={styles.detailSpecCard}>
            <span className={styles.detailSpecLabel}>Sell Price</span>
            <span className={styles.detailSpecValue}>{entry.unitPrice}g</span>
          </div>
          <div className={styles.detailSpecCard}>
            <span className={styles.detailSpecLabel}>Quantity</span>
            <span className={styles.detailSpecValue}>
              ×{entry.stack.quantity}
            </span>
          </div>
          <div className={styles.detailSpecCard}>
            <span className={styles.detailSpecLabel}>Total Value</span>
            <span className={styles.detailSpecValue}>{totalValue}g</span>
          </div>
          <div className={styles.detailSpecCard}>
            <span className={styles.detailSpecLabel}>Location</span>
            <span className={styles.detailSpecValue}>{locationLabel}</span>
          </div>
        </div>
      </div>

      <div className={styles.detailFooter}>
        <p className={styles.detailFooterHint}>
          {hasMultiple
            ? `Sell the whole stack for +${totalValue}g`
            : `Trade for +${entry.unitPrice}g`}
        </p>
        <button
          className={styles.juicyForgeBtn}
          onClick={() =>
            onSellSlot(entry.source, entry.slotIndex, entry.stack.quantity)
          }
          type="button"
        >
          <Coins aria-hidden="true" size={20} strokeWidth={2.5} />
          {hasMultiple
            ? `Sell All (+${totalValue}g)`
            : `Sell (+${entry.unitPrice}g)`}
        </button>
        {hasMultiple ? (
          <button
            className={styles.detailSubBtn}
            onClick={() => onSellSlot(entry.source, entry.slotIndex, 1)}
            type="button"
          >
            Sell 1 (+{entry.unitPrice}g)
          </button>
        ) : null}
      </div>
    </aside>
  );
}

interface MerchantBuyDetailPanelProps {
  backpack: BackpackState;
  coins: number;
  offer: MerchantBuyOffer;
  onBuyOffer: (offer: MerchantBuyOffer, quantity: number) => void;
  onClose: () => void;
  packIsFull: boolean;
  stash: BackpackState;
}

/**
 * Builds the status hint line shown above the Buy button.
 */
function resolveBuyHintText(
  canBuyOne: boolean,
  packIsFull: boolean,
  shortage: number,
): string {
  if (!canBuyOne) {
    return `Need ${shortage}g more to buy`;
  }
  if (packIsFull) {
    return "Pack is full — purchases go to Town Vault";
  }
  return "Added to Your Pack (overflow goes to Town Vault)";
}

/**
 * Docked right-side detail window for inspecting and purchasing supplies from
 * Milo, showing live Your Pack vs Town Vault stock counts.
 */
function MerchantBuyDetailPanel({
  backpack,
  coins,
  offer,
  onBuyOffer,
  onClose,
  packIsFull,
  stash,
}: MerchantBuyDetailPanelProps) {
  const accent = offer.definition.color ?? "#22c55e";
  const inPack = countBackpackItem(backpack, offer.definition.id);
  const inVault = countBackpackItem(stash, offer.definition.id);
  const categoryLabel = ITEM_CATEGORY_LABELS[offer.definition.category];
  const canBuyOne = coins >= offer.buyPrice;
  const canBuyFive = coins >= offer.buyPrice * 5;
  const hintText = resolveBuyHintText(
    canBuyOne,
    packIsFull,
    offer.buyPrice - coins,
  );

  return (
    <aside
      aria-label={`${offer.definition.name} details`}
      className={styles.detailWindow}
      style={
        {
          "--detail-bg": `${accent}2b`,
          "--detail-glow": `${accent}42`,
        } as CSSProperties
      }
    >
      <div className={styles.detailHero}>
        <div className={styles.detailHeroTop}>
          <span className={styles.detailKindBadge}>{categoryLabel}</span>
          <button
            aria-label="Close item details"
            className={styles.detailCloseBtn}
            onClick={onClose}
            type="button"
          >
            <X aria-hidden="true" size={16} />
          </button>
        </div>

        <div className={styles.detailPedestal}>
          <div className={styles.detailArt}>
            {renderOfferArtwork(offer, 78)}
          </div>
        </div>

        <h3 className={styles.detailTitle}>{offer.definition.name}</h3>
        <p className={styles.detailTagline}>{offer.buyPrice}g each</p>
      </div>

      <div className={styles.detailBody}>
        <p className={styles.detailDescription}>
          {offer.definition.description}
        </p>

        <div className={styles.detailSpecGrid}>
          <div className={styles.detailSpecCard}>
            <span className={styles.detailSpecLabel}>Price</span>
            <span className={styles.detailSpecValue}>{offer.buyPrice}g</span>
          </div>
          <div className={styles.detailSpecCard}>
            <span className={styles.detailSpecLabel}>Category</span>
            <span className={styles.detailSpecValue}>{categoryLabel}</span>
          </div>
          <div className={styles.detailSpecCard}>
            <span className={styles.detailSpecLabel}>Your Pack</span>
            <span className={styles.detailSpecValue}>{inPack}</span>
          </div>
          <div className={styles.detailSpecCard}>
            <span className={styles.detailSpecLabel}>Town Vault</span>
            <span className={styles.detailSpecValue}>{inVault}</span>
          </div>
        </div>
      </div>

      <div className={styles.detailFooter}>
        <p
          className={`${styles.detailFooterHint} ${canBuyOne ? "" : styles.detailFooterHintShort}`}
        >
          {hintText}
        </p>
        <button
          className={styles.juicyForgeBtn}
          disabled={!canBuyOne}
          onClick={() => onBuyOffer(offer, 1)}
          type="button"
        >
          <ShoppingBag aria-hidden="true" size={20} strokeWidth={2.5} />
          Buy ×1 ({offer.buyPrice}g)
        </button>
        <button
          className={styles.detailSubBtn}
          disabled={!canBuyFive}
          onClick={() => onBuyOffer(offer, 5)}
          type="button"
        >
          Buy ×5 ({offer.buyPrice * 5}g)
        </button>
      </div>
    </aside>
  );
}

/**
 * Milo the Merchant's trade & dialogue modal, matching Mayor Rowan's two-column
 * shell and the rest of The Wanderers' Storybook inventory UI:
 * - Standard `Sell` / `Buy` / `Talk` tabs with matching category filter pills.
 * - `Sell` groups sellable stacks into clear **Your Pack** and **Town Vault**
 *   compartments so stored items are always visible without separate drawers.
 * - Clicking any item opens the same docked right-side detail window used by
 *   Bram & Lyra with Pack/Vault counts and chunky action buttons.
 * @param props - Live containers, gameplay state, and trade callbacks
 * @returns Fullscreen Mayor-style Merchant modal overlay
 */
export function MerchantMarketModal({
  backpack,
  gameplay,
  onBuyOffer,
  onClose,
  onMarkMet,
  onSellAllTreasures,
  onSellSlot,
  stash,
  statusMessage,
}: MerchantMarketModalProps) {
  const hasMet = Boolean(gameplay.worldFlags?.[META_FLAG_MET_MERCHANT]);
  const [tab, setTab] = useState<"buy" | "sell" | "talk">(
    hasMet ? "sell" : "talk",
  );
  const [sellCategory, setSellCategory] = useState<SellCategoryFilter>("all");
  const [buyCategory, setBuyCategory] = useState<BuyCategoryFilter>("all");
  const [selectedSellKey, setSelectedSellKey] = useState<string | null>(null);
  const [selectedBuyId, setSelectedBuyId] = useState<string | null>(null);
  const [dialogueNodeId, setDialogueNodeId] = useState<string>("greeting");

  const coins = getCurrencyBalance(gameplay, DEFAULT_CURRENCY_ID);
  const vaultUsedSlots = useMemo(
    () => stash.slots.filter((slot) => slot !== null).length,
    [stash.slots],
  );
  const packIsFull = useMemo(
    () => backpack.slots.every((slot) => slot !== null),
    [backpack.slots],
  );

  const npc = useMemo(() => {
    const existing = gameplay.npcs?.find(
      (entry) => entry.id === "npc-merchant",
    );
    if (existing) return existing;
    return createNpcInstance(createMerchantNpcDefinition(), { x: 0, y: 0 });
  }, [gameplay.npcs]);

  const sellableEntries = useMemo<SellableEntry[]>(() => {
    const entries: SellableEntry[] = [];
    for (const [source, container] of [
      ["pack", backpack],
      ["vault", stash],
    ] as const) {
      container.slots.forEach((slot, idx) => {
        if (!slot || !isItemSellable(slot.definition)) return;
        entries.push({
          key: `${source}-${idx}-${slot.itemId}`,
          slotIndex: idx,
          source,
          stack: slot,
          unitPrice: getItemSellPrice(slot.definition, slot.instanceData),
        });
      });
    }
    return entries.sort((a, b) => {
      const aVal = a.stack.definition.category === "valuable" ? 0 : 1;
      const bVal = b.stack.definition.category === "valuable" ? 0 : 1;
      if (aVal !== bVal) return aVal - bVal;
      return b.unitPrice * b.stack.quantity - a.unitPrice * a.stack.quantity;
    });
  }, [backpack, stash]);

  const filteredSellEntries = useMemo(() => {
    if (sellCategory === "all") return sellableEntries;
    return sellableEntries.filter(
      (entry) => entry.stack.definition.category === sellCategory,
    );
  }, [sellCategory, sellableEntries]);

  const packSellEntries = useMemo(
    () => filteredSellEntries.filter((entry) => entry.source === "pack"),
    [filteredSellEntries],
  );
  const vaultSellEntries = useMemo(
    () => filteredSellEntries.filter((entry) => entry.source === "vault"),
    [filteredSellEntries],
  );

  const filteredBuyOffers = useMemo(() => {
    if (buyCategory === "all") return MERCHANT_BUY_OFFERS;
    return MERCHANT_BUY_OFFERS.filter(
      (offer) => offer.definition.category === buyCategory,
    );
  }, [buyCategory]);

  const treasureTotal = useMemo(
    () =>
      sellableEntries
        .filter((e) => e.stack.definition.category === "valuable")
        .reduce((sum, e) => sum + e.unitPrice * e.stack.quantity, 0),
    [sellableEntries],
  );

  const activeSell = selectedSellKey
    ? (filteredSellEntries.find((e) => e.key === selectedSellKey) ?? null)
    : null;
  const activeBuy = selectedBuyId
    ? (filteredBuyOffers.find((o) => o.id === selectedBuyId) ?? null)
    : null;

  const dialogueNodes = useMemo(
    () => buildMerchantDialogueNodes(treasureTotal),
    [treasureTotal],
  );
  const activeDialogueNode =
    dialogueNodes.find((node) => node.id === dialogueNodeId) ??
    dialogueNodes[0];

  const activeSpeechText =
    tab === "talk"
      ? (activeDialogueNode?.text ?? null)
      : (statusMessage ?? null);
  const { finishNow, isTyping, revealedCount } = useDialogueTypewriter(
    activeSpeechText,
    "character",
  );

  const openMarketTab = useCallback(
    (nextTab: "buy" | "sell") => {
      if (!hasMet) onMarkMet?.(META_FLAG_MET_MERCHANT);
      setSelectedSellKey(null);
      setSelectedBuyId(null);
      setTab(nextTab);
    },
    [hasMet, onMarkMet],
  );

  const handleSelectDialogueChoice = useCallback(
    (choice?: NpcDialogueChoice) => {
      if (!choice) {
        onClose();
        return;
      }
      if (choice.actionTag === DIALOGUE_ACTION_OPEN_STATION) {
        openMarketTab("sell");
        return;
      }
      if (choice.close) {
        if (!hasMet) onMarkMet?.(META_FLAG_MET_MERCHANT);
        onClose();
        return;
      }
      if (choice.nextNodeId) {
        setDialogueNodeId(choice.nextNodeId);
      }
    },
    [hasMet, onClose, onMarkMet, openMarketTab],
  );

  const headerControls = (
    <div className={npcStyles.tabGroup} role="tablist">
      <button
        aria-selected={tab === "sell"}
        className={npcStyles.tabPill}
        data-active={tab === "sell"}
        onClick={() => openMarketTab("sell")}
        role="tab"
        type="button"
      >
        <Coins aria-hidden="true" size={14} />
        Sell ({sellableEntries.length})
      </button>
      <button
        aria-selected={tab === "buy"}
        className={npcStyles.tabPill}
        data-active={tab === "buy"}
        onClick={() => openMarketTab("buy")}
        role="tab"
        type="button"
      >
        <Store aria-hidden="true" size={14} />
        Buy
      </button>
      <button
        aria-selected={tab === "talk"}
        className={npcStyles.tabPill}
        data-active={tab === "talk"}
        onClick={() => {
          setSelectedSellKey(null);
          setSelectedBuyId(null);
          setDialogueNodeId("greeting");
          setTab("talk");
        }}
        role="tab"
        type="button"
      >
        <MessageCircle aria-hidden="true" size={14} />
        Talk
      </button>
    </div>
  );

  const footer = (
    <div className={npcStyles.footerWallet}>
      <div className={npcStyles.footerWalletRow}>
        <Coins aria-hidden="true" color="#ffdb57" size={16} />
        <b>Gold Coins</b>
        <span>{coins}g</span>
      </div>
      <div className={npcStyles.footerWalletRow}>
        <Crown aria-hidden="true" color="#ffae51" size={15} />
        <b>Treasures</b>
        <span>{treasureTotal > 0 ? `${treasureTotal}g` : "None"}</span>
      </div>
      <div className={npcStyles.footerWalletRow}>
        <Archive aria-hidden="true" color="#93c5fd" size={15} />
        <b>Town Vault</b>
        <span>
          {vaultUsedSlots} / {stash.slots.length}
        </span>
      </div>
    </div>
  );

  let sectionTitle = "Buy Supplies";
  if (tab === "talk") {
    sectionTitle = "Conversation";
  } else if (tab === "sell") {
    sectionTitle = "Sell Treasures";
  }

  let sidePanel: React.ReactNode = null;
  if (tab === "sell" && activeSell) {
    sidePanel = (
      <MerchantSellDetailPanel
        entry={activeSell}
        onClose={() => setSelectedSellKey(null)}
        onSellSlot={onSellSlot}
      />
    );
  } else if (tab === "buy" && activeBuy) {
    sidePanel = (
      <MerchantBuyDetailPanel
        backpack={backpack}
        coins={coins}
        offer={activeBuy}
        onBuyOffer={onBuyOffer}
        onClose={() => setSelectedBuyId(null)}
        packIsFull={packIsFull}
        stash={stash}
      />
    );
  }

  return (
    <NpcDialogShell
      closeLabel="Close Milo's Stall"
      emoteIcon={<Store color="#ca8a04" size={15} strokeWidth={2.5} />}
      footer={footer}
      headerControls={headerControls}
      interactionKind={tab === "talk" ? "dialogue" : "shop"}
      isSpeaking={isTyping}
      npc={npc}
      npcName="Milo"
      npcTitle="Town Curio Merchant"
      onClose={onClose}
      roleBadge="Merchant"
      sectionTitle={sectionTitle}
      sidePanel={sidePanel}
      stageTheme="meadow"
    >
      {tab === "talk" && activeDialogueNode ? (
        <NpcDialogueView
          dialogueNode={activeDialogueNode}
          finishNow={finishNow}
          isTyping={isTyping}
          onSelectChoice={handleSelectDialogueChoice}
          primaryActionTag={DIALOGUE_ACTION_OPEN_STATION}
          revealedCount={revealedCount}
          worldFlags={gameplay.worldFlags}
        />
      ) : (
        <div className={styles.stationPane}>
          {statusMessage || (tab === "sell" && treasureTotal > 0) ? (
            <div
              className={`${styles.stationQuip} ${statusMessage ? styles.stationQuipHighlight : ""}`}
              role={statusMessage ? "status" : undefined}
            >
              <p>{statusMessage ?? `${treasureTotal}g in treasures`}</p>
              {tab === "sell" && treasureTotal > 0 ? (
                <button
                  className={styles.primaryBtn}
                  onClick={onSellAllTreasures}
                  type="button"
                >
                  <Coins aria-hidden="true" size={13} />
                  Sell All (+{treasureTotal}g)
                </button>
              ) : null}
            </div>
          ) : null}

          {tab === "sell" ? (
            <div className={styles.filterBar}>
              {SELL_CATEGORY_FILTERS.map((cat) => (
                <button
                  aria-pressed={sellCategory === cat}
                  className={`${styles.filterPill} ${sellCategory === cat ? styles.filterPillActive : ""}`}
                  key={cat}
                  onClick={() => setSellCategory(cat)}
                  type="button"
                >
                  {getFilterLabel(cat)}
                </button>
              ))}
            </div>
          ) : (
            <div className={styles.filterBar}>
              {BUY_CATEGORY_FILTERS.map((cat) => (
                <button
                  aria-pressed={buyCategory === cat}
                  className={`${styles.filterPill} ${buyCategory === cat ? styles.filterPillActive : ""}`}
                  key={cat}
                  onClick={() => setBuyCategory(cat)}
                  type="button"
                >
                  {getFilterLabel(cat)}
                </button>
              ))}
            </div>
          )}

          <div className={styles.gridWrap}>
            {tab === "sell" && filteredSellEntries.length === 0 ? (
              <div className={styles.emptyState}>
                No sellable items match this filter across Your Pack or Town
                Vault.
              </div>
            ) : null}

            {tab === "sell" && filteredSellEntries.length > 0 ? (
              <>
                <SellSectionGrid
                  activeSellKey={activeSell?.key ?? null}
                  entries={packSellEntries}
                  icon={<Backpack aria-hidden="true" size={14} />}
                  onSelect={setSelectedSellKey}
                  title="Your Pack"
                />
                <SellSectionGrid
                  activeSellKey={activeSell?.key ?? null}
                  entries={vaultSellEntries}
                  icon={<Archive aria-hidden="true" size={14} />}
                  onSelect={setSelectedSellKey}
                  title="Town Vault"
                />
              </>
            ) : null}

            {tab === "buy" ? (
              <div className={styles.cardGrid}>
                {filteredBuyOffers.map((offer) => {
                  const owned = countMaterialAcrossContainers(
                    backpack,
                    stash,
                    offer.definition.id,
                  );
                  const isSelected = activeBuy?.id === offer.id;
                  const accent = offer.definition.color ?? "#22c55e";
                  return (
                    <button
                      aria-pressed={isSelected}
                      className={`${styles.slotCard} ${isSelected ? styles.slotCardSelected : ""}`}
                      key={offer.id}
                      onClick={() => setSelectedBuyId(offer.id)}
                      style={{ "--slot-bg": `${accent}26` } as CSSProperties}
                      type="button"
                    >
                      <span className={styles.badgeTop}>Own {owned}</span>
                      <div className={styles.medallion}>
                        {renderOfferArtwork(offer, 36)}
                      </div>
                      <span className={styles.cardName}>
                        {offer.definition.name}
                      </span>
                      <span className={styles.cardSub}>{offer.buyPrice}g</span>
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>
        </div>
      )}
    </NpcDialogShell>
  );
}
