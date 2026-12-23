"use client";

import {
  Coins,
  FlaskConical,
  Gem,
  KeyRound,
  Leaf,
  Package,
  ScrollText,
  Sparkles,
  X,
} from "lucide-react";
import Image from "next/image";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import type { GameplayState } from "../logic/gameplayTypes";
import {
  type BackpackItemCategory,
  type BackpackStack,
  getBackpackState,
  getBackpackTotalWeight,
  getItemSellPrice,
  ITEM_CATEGORY_LABELS,
  ITEM_RARITY_COLORS,
  isItemDroppable,
  isItemSellable,
} from "../logic/inventory";
import { DEFAULT_CURRENCY_ID, getCurrencyBalance } from "../logic/npc";
import styles from "./BackpackModal.module.scss";
import { DropIconButton } from "./DropIconButton";

interface BackpackModalProps {
  focusedItemId?: string | null;
  gameplay: GameplayState;
  statusMessage?: string | null;
  onClose: () => void;
  onDropSlot: (slotIndex: number, quantity: number) => void;
  onSort?: () => void;
  onUseSlot: (slotIndex: number) => void;
}

/**
 * Returns the Lucide icon representing an item's taxonomy category.
 */
function CategoryIcon({
  category,
  size = 18,
}: {
  category: BackpackItemCategory;
  size?: number;
}) {
  switch (category) {
    case "valuable":
      return <Gem aria-hidden="true" size={size} />;
    case "ingredient":
      return <Leaf aria-hidden="true" size={size} />;
    case "consumable":
      return <FlaskConical aria-hidden="true" size={size} />;
    case "quest":
      return <ScrollText aria-hidden="true" size={size} />;
    case "key":
      return <KeyRound aria-hidden="true" size={size} />;
    default:
      return <Package aria-hidden="true" size={size} />;
  }
}

/**
 * Hand-drawn watercolor explorer satchel shown on the left stage when no
 * specific backpack slot is selected.
 */
function SatchelIllustration() {
  return (
    <Image
      alt="Explorer satchel"
      className={styles.satchelSvg}
      height={180}
      src="/the-wanderers/ui/pack-satchel.png?v=2"
      unoptimized={true}
      width={180}
    />
  );
}

/**
 * Illustrated left-pane stage for the backpack: displays the Wanderer's satchel
 * by default or zooms into the currently selected item stack.
 */
function BackpackVisualStage({
  activeStack,
}: {
  activeStack: BackpackStack | null;
}) {
  const rarityColor = activeStack
    ? (activeStack.definition.color ??
      ITEM_RARITY_COLORS[activeStack.definition.rarity ?? "common"])
    : "#d97706";

  return (
    <div className={styles.stageFigureWrap}>
      {activeStack ? (
        <div
          className={styles.itemShowcase}
          style={{ "--item-color": rarityColor } as CSSProperties}
        >
          <span className={styles.itemShowcaseMedallion}>
            <CategoryIcon
              category={activeStack.definition.category}
              size={44}
            />
          </span>
          {activeStack.quantity > 1 ? (
            <span className={styles.itemShowcaseQty}>
              ×{activeStack.quantity}
            </span>
          ) : null}
        </div>
      ) : (
        <div className={styles.stageSprite}>
          <SatchelIllustration />
        </div>
      )}

      <div aria-hidden="true" className={styles.stageFloorPad} />
    </div>
  );
}

/**
 * Storybook two-column Backpack Modal matching `CharacterSheetModal` and
 * `NpcInteractionModal`:
 * - Left pane: illustrated satchel / selected item inspector with `Use`/`Drop`
 *   actions and a dark-ink footer showing capacity, weight, and wallet.
 * - Right pane: category filters, sort control, and chunky sketchbook slot grid.
 * @param props - Live gameplay state and backpack action callbacks
 * @returns Accessible two-column backpack dialog
 */
export function BackpackModal({
  focusedItemId,
  gameplay,
  onClose,
  onDropSlot,
  onUseSlot,
  statusMessage,
}: BackpackModalProps) {
  const backpack = getBackpackState(gameplay);

  const resolveFocusedSlot = (
    itemId: string | null | undefined,
  ): number | null => {
    if (!itemId) return null;
    for (let i = backpack.slots.length - 1; i >= 0; i -= 1) {
      if (backpack.slots[i]?.definition.id === itemId) {
        return i;
      }
    }
    return null;
  };

  const initialFocusSlot = resolveFocusedSlot(focusedItemId);
  const [selectedSlot, setSelectedSlot] = useState<number | null>(
    initialFocusSlot,
  );
  const [focusedSlot, setFocusedSlot] = useState<number | null>(
    initialFocusSlot,
  );
  const focusedSlotRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!focusedItemId) {
      setFocusedSlot(null);
      return;
    }
    let matched: number | null = null;
    for (let i = backpack.slots.length - 1; i >= 0; i -= 1) {
      if (backpack.slots[i]?.definition.id === focusedItemId) {
        matched = i;
        break;
      }
    }
    setFocusedSlot(matched);
    if (matched !== null) {
      setSelectedSlot(matched);
    }
  }, [focusedItemId, backpack.slots]);

  useEffect(() => {
    if (focusedSlot !== null) {
      focusedSlotRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    }
  }, [focusedSlot]);
  const totalWeight = getBackpackTotalWeight(backpack);
  const weightPct =
    backpack.maxWeight && backpack.maxWeight > 0
      ? Math.min(100, (totalWeight / backpack.maxWeight) * 100)
      : 0;

  const walletEntries = Object.entries(gameplay.wallet ?? {}).filter(
    ([, balance]) => balance > 0,
  );
  const displayWallet =
    walletEntries.length > 0
      ? walletEntries
      : ([[DEFAULT_CURRENCY_ID, getCurrencyBalance(gameplay)]] as const);

  const activeStack =
    selectedSlot !== null ? (backpack.slots[selectedSlot] ?? null) : null;
  const visibleSlots = backpack.slots.map((stack, slotIndex) => ({
    slotIndex,
    stack,
  }));

  const canUseSelected = Boolean(
    activeStack?.definition.effects &&
      activeStack.definition.effects.length > 0,
  );
  const canDropSelected = activeStack
    ? isItemDroppable(activeStack.definition)
    : false;

  return (
    <div
      aria-labelledby="wanderers-backpack-title"
      className={styles.modal}
      id="journal-panel"
      role="tabpanel"
    >
      {/* LEFT PANE — Illustrated satchel or selected item inspector */}
      <aside className={styles.packLeft}>
        <div className={styles.packIdentity}>
          {activeStack ? (
            <>
              <span className={styles.rolePill}>
                {ITEM_CATEGORY_LABELS[activeStack.definition.category]}
              </span>
              <h2 className={styles.packName} id="wanderers-backpack-title">
                {activeStack.definition.name}
              </h2>
            </>
          ) : (
            <h2 className={styles.packName} id="wanderers-backpack-title">
              Pack
            </h2>
          )}
        </div>

        <BackpackVisualStage activeStack={activeStack} />

        {activeStack ? (
          <div className={styles.selectedCard}>
            <p className={styles.selectedDesc}>
              {activeStack.definition.description}
            </p>
            {activeStack.definition.loreNote ? (
              <p className={styles.selectedLore}>
                {activeStack.definition.loreNote}
              </p>
            ) : null}
            <div className={styles.selectedFooterRow}>
              <div className={styles.tagRow}>
                {isItemSellable(activeStack.definition) ? (
                  <span className={styles.valueTag}>
                    <Coins aria-hidden="true" size={11} />
                    {getItemSellPrice(
                      activeStack.definition,
                      activeStack.instanceData,
                    )}{" "}
                    {activeStack.definition.currencyId ?? DEFAULT_CURRENCY_ID}
                  </span>
                ) : (
                  <span className={styles.metaTag}>Not sellable</span>
                )}
                {activeStack.definition.questBound ? (
                  <span className={styles.metaTag}>Quest item</span>
                ) : null}
                {(activeStack.definition.tags ?? []).map((tag) => (
                  <span className={styles.metaTag} key={tag}>
                    #{tag}
                  </span>
                ))}
              </div>
              {canDropSelected ? (
                <DropIconButton
                  ariaLabel={`Drop 1 ${activeStack.definition.name}`}
                  onClick={() => onDropSlot(activeStack.slotIndex, 1)}
                  tooltip={`Drop ${activeStack.definition.name}`}
                />
              ) : null}
            </div>
            {canUseSelected ? (
              <div className={styles.selectedActions}>
                <button
                  className={styles.chunkyPrimaryBtn}
                  onClick={() => onUseSlot(activeStack.slotIndex)}
                  type="button"
                >
                  Use
                </button>
              </div>
            ) : null}
          </div>
        ) : null}

        {backpack.maxWeight !== undefined ? (
          <div className={styles.packFooterBar}>
            <div className={styles.miniBarRow}>
              <Package aria-hidden="true" color="#6ad5aa" size={15} />
              <b>Wt</b>
              <div className={styles.miniTrack}>
                <div
                  className={styles.miniFillWeight}
                  style={{ width: `${weightPct}%` }}
                />
              </div>
              <span>
                {totalWeight.toFixed(1)}/{backpack.maxWeight}
              </span>
            </div>
          </div>
        ) : null}
      </aside>

      {/* RIGHT PANE — Category filters, sort control & sketchbook slot grid */}
      <div className={styles.packRight}>
        <div className={styles.packTopBar}>
          <div className={styles.topWallet}>
            {displayWallet.map(([currencyId, amount]) => (
              <span
                className={styles.walletPill}
                key={currencyId}
                title={currencyId}
              >
                <Coins aria-hidden="true" size={14} />
                <strong>{Math.max(0, Math.floor(amount))}</strong>
              </span>
            ))}
          </div>
          <button
            aria-label="Close backpack"
            className={styles.closeBtn}
            onClick={onClose}
            type="button"
          >
            <X aria-hidden="true" size={18} />
          </button>
        </div>

        <div className={styles.scrollBody}>
          {statusMessage ? (
            <p className={styles.statusNote} role="status">
              <Sparkles aria-hidden="true" size={14} />
              {statusMessage}
            </p>
          ) : null}

          <div className={styles.grid}>
            {visibleSlots.map(({ slotIndex, stack }) => {
              if (!stack) {
                return (
                  <div className={styles.slotEmpty} key={`empty-${slotIndex}`}>
                    <span aria-hidden="true" className={styles.slotIndex}>
                      {slotIndex + 1}
                    </span>
                  </div>
                );
              }
              const rarityColor =
                stack.definition.color ??
                ITEM_RARITY_COLORS[stack.definition.rarity ?? "common"];
              const isSelected = selectedSlot === slotIndex;
              const isFocused = focusedSlot === slotIndex;
              return (
                <button
                  aria-label={`${stack.definition.name} (${stack.quantity})`}
                  aria-pressed={isSelected}
                  className={styles.slotFilled}
                  data-focused={isFocused ? "true" : undefined}
                  data-selected={isSelected}
                  key={`slot-${slotIndex}`}
                  onClick={() => {
                    setFocusedSlot(null);
                    setSelectedSlot(isSelected ? null : slotIndex);
                  }}
                  ref={isFocused ? focusedSlotRef : undefined}
                  style={{ "--slot-accent": rarityColor } as CSSProperties}
                  type="button"
                >
                  <span aria-hidden="true" className={styles.slotIndex}>
                    {slotIndex + 1}
                  </span>
                  <span className={styles.slotIcon}>
                    <CategoryIcon
                      category={stack.definition.category}
                      size={18}
                    />
                  </span>
                  <span className={styles.slotName}>
                    {stack.definition.name}
                  </span>
                  {stack.quantity > 1 ? (
                    <span className={styles.slotQty}>{stack.quantity}</span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
