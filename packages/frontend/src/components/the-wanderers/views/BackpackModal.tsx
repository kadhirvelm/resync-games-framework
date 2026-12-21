"use client";

import { ArrowDownWideNarrow, Coins, X } from "lucide-react";
import { useState } from "react";
import type { GameplayState } from "../logic/gameplayTypes";
import {
  type BackpackItemCategory,
  getBackpackState,
  getBackpackTotalWeight,
  getBackpackUsedSlots,
  getItemSellPrice,
  ITEM_CATEGORY_LABELS,
  ITEM_RARITY_COLORS,
  isItemDroppable,
  isItemSellable,
} from "../logic/inventory";
import { DEFAULT_CURRENCY_ID, getCurrencyBalance } from "../logic/npc";
import styles from "./BackpackModal.module.scss";

type FilterCategory = "all" | BackpackItemCategory;

const FILTER_ORDER: readonly FilterCategory[] = [
  "all",
  "valuable",
  "ingredient",
  "consumable",
  "quest",
  "key",
  "misc",
];

interface BackpackModalProps {
  gameplay: GameplayState;
  statusMessage?: string | null;
  onClose: () => void;
  onDropSlot: (slotIndex: number, quantity: number) => void;
  onSort: () => void;
  onUseSlot: (slotIndex: number) => void;
}

/**
 * Compact sketchbook backpack modal showing slot inventory, category filters,
 * wallet balances, sorting, and item inspection (`Use` / `Drop`).
 * @param props - Live gameplay state and backpack action callbacks
 * @returns Accessible backpack dialog
 */
export function BackpackModal({
  gameplay,
  onClose,
  onDropSlot,
  onSort,
  onUseSlot,
  statusMessage,
}: BackpackModalProps) {
  const [filter, setFilter] = useState<FilterCategory>("all");
  const [selectedSlot, setSelectedSlot] = useState<number | null>(null);

  const backpack = getBackpackState(gameplay);
  const usedSlots = getBackpackUsedSlots(backpack);
  const totalWeight = getBackpackTotalWeight(backpack);
  const walletEntries = Object.entries(gameplay.wallet ?? {}).filter(
    ([, balance]) => balance > 0,
  );
  const displayWallet =
    walletEntries.length > 0
      ? walletEntries
      : [[DEFAULT_CURRENCY_ID, getCurrencyBalance(gameplay)] as const];

  const activeStack =
    selectedSlot !== null ? (backpack.slots[selectedSlot] ?? null) : null;
  const visibleSlots = backpack.slots.map((stack, slotIndex) => ({
    hidden:
      stack !== null &&
      filter !== "all" &&
      stack.definition.category !== filter,
    slotIndex,
    stack,
  }));

  return (
    <div className={styles.backdrop}>
      <div
        aria-labelledby="wanderers-backpack-title"
        aria-modal="true"
        className={styles.modal}
        role="dialog"
      >
        <div className={styles.header}>
          <div className={styles.titleGroup}>
            <span className={styles.kicker}>
              Backpack · {usedSlots} / {backpack.capacity} slots
              {backpack.maxWeight !== undefined
                ? ` · ${totalWeight.toFixed(1)} / ${backpack.maxWeight} wt`
                : ""}
            </span>
            <h2 className={styles.title} id="wanderers-backpack-title">
              Wanderer&apos;s Pack
            </h2>
          </div>
          <div className={styles.headerActions}>
            <button
              className={styles.utilityBtn}
              onClick={onSort}
              title="Sort items by category & rarity"
              type="button"
            >
              <ArrowDownWideNarrow aria-hidden="true" size={14} />
              Sort
            </button>
            <button
              aria-label="Close backpack"
              className={styles.closeBtn}
              onClick={onClose}
              type="button"
            >
              <X aria-hidden="true" size={16} />
            </button>
          </div>
        </div>

        <div className={styles.toolbar}>
          <div className={styles.filterRow}>
            {FILTER_ORDER.map((category) => (
              <button
                className={`${styles.filterBtn} ${
                  filter === category ? styles.filterBtnActive : ""
                }`}
                key={category}
                onClick={() => setFilter(category)}
                type="button"
              >
                {category === "all" ? "All" : ITEM_CATEGORY_LABELS[category]}
              </button>
            ))}
          </div>
          <div className={styles.walletRow}>
            {displayWallet.map(([currencyId, amount]) => (
              <span className={styles.currencyPill} key={currencyId}>
                <Coins aria-hidden="true" size={12} />
                {Math.max(0, Math.floor(amount))} {currencyId}
              </span>
            ))}
          </div>
        </div>

        <div className={styles.body}>
          {statusMessage ? (
            <p className={styles.statusNote}>{statusMessage}</p>
          ) : null}

          <div className={styles.grid}>
            {visibleSlots.map(({ hidden, slotIndex, stack }) => {
              if (!stack || hidden) {
                return (
                  <div className={styles.slot} key={`empty-${slotIndex}`} />
                );
              }
              const rarityColor =
                stack.definition.color ??
                ITEM_RARITY_COLORS[stack.definition.rarity ?? "common"];
              const isSelected = selectedSlot === slotIndex;
              return (
                <button
                  aria-label={`${stack.definition.name} (${stack.quantity})`}
                  className={`${styles.slot} ${styles.slotFilled} ${
                    isSelected ? styles.slotSelected : ""
                  }`}
                  key={`slot-${slotIndex}`}
                  onClick={() => setSelectedSlot(slotIndex)}
                  type="button"
                >
                  <span
                    className={styles.slotIcon}
                    style={{ background: rarityColor }}
                  >
                    {stack.definition.name.slice(0, 1).toUpperCase()}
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

          {usedSlots === 0 ? (
            <p className={styles.emptyHint}>
              Your backpack is empty. Valuables, ingredients, consumables, keys,
              and quest items you collect will appear here.
            </p>
          ) : null}

          {activeStack ? (
            <div className={styles.inspector}>
              <div className={styles.inspectorTop}>
                <div>
                  <h3 className={styles.inspectorTitle}>
                    {activeStack.definition.name}
                    {activeStack.quantity > 1
                      ? ` ×${activeStack.quantity}`
                      : ""}
                  </h3>
                  <p className={styles.inspectorDesc}>
                    {activeStack.definition.description}
                  </p>
                </div>
                <span className={styles.metaTag}>
                  {ITEM_CATEGORY_LABELS[activeStack.definition.category]}
                </span>
              </div>

              {activeStack.definition.loreNote ? (
                <p className={styles.loreText}>
                  {activeStack.definition.loreNote}
                </p>
              ) : null}

              <div className={styles.tagRow}>
                {activeStack.definition.rarity ? (
                  <span className={styles.metaTag}>
                    {activeStack.definition.rarity}
                  </span>
                ) : null}
                {isItemSellable(activeStack.definition) ? (
                  <span className={styles.metaTag}>
                    Value:{" "}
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

              <div className={styles.inspectorActions}>
                {activeStack.definition.effects &&
                activeStack.definition.effects.length > 0 ? (
                  <button
                    className={styles.primaryBtn}
                    onClick={() => onUseSlot(activeStack.slotIndex)}
                    type="button"
                  >
                    Use
                  </button>
                ) : null}
                <button
                  className={styles.secondaryBtn}
                  disabled={!isItemDroppable(activeStack.definition)}
                  onClick={() => onDropSlot(activeStack.slotIndex, 1)}
                  type="button"
                >
                  {isItemDroppable(activeStack.definition)
                    ? "Drop 1"
                    : "Cannot drop"}
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
