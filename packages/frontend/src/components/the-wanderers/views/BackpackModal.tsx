"use client";

import {
  ArrowDownWideNarrow,
  Backpack,
  Coins,
  FlaskConical,
  Gem,
  KeyRound,
  Leaf,
  Package,
  ScrollText,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { type CSSProperties, useState } from "react";
import type { GameplayState } from "../logic/gameplayTypes";
import {
  type BackpackItemCategory,
  type BackpackStack,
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
 * Hand-drawn sketchbook leather satchel SVG shown on the left stage when no
 * specific backpack slot is selected.
 */
function SatchelIllustration() {
  return (
    <svg aria-hidden="true" className={styles.satchelSvg} viewBox="0 0 180 180">
      {/* Rolled parchment map peeking out */}
      <g transform="rotate(-12 118 52)">
        <rect
          fill="#fffaf0"
          height="54"
          rx="9"
          stroke="#263349"
          strokeWidth="3.5"
          width="24"
          x="108"
          y="26"
        />
        <ellipse
          cx="120"
          cy="34"
          fill="#efe4cc"
          rx="10"
          ry="4.5"
          stroke="#263349"
          strokeWidth="2.5"
        />
      </g>
      {/* Carry handle */}
      <path
        d="M66 64Q90 30 114 64"
        fill="none"
        stroke="#7f5539"
        strokeLinecap="round"
        strokeWidth="9"
      />
      <path
        d="M66 64Q90 30 114 64"
        fill="none"
        stroke="#263349"
        strokeLinecap="round"
        strokeWidth="3.5"
      />
      {/* Main satchel body */}
      <rect
        fill="#b08968"
        height="92"
        rx="20"
        stroke="#263349"
        strokeWidth="4"
        width="116"
        x="32"
        y="62"
      />
      {/* Side pocket */}
      <rect
        fill="#9c6644"
        height="46"
        rx="10"
        stroke="#263349"
        strokeWidth="3.5"
        width="18"
        x="22"
        y="94"
      />
      <rect
        fill="#9c6644"
        height="46"
        rx="10"
        stroke="#263349"
        strokeWidth="3.5"
        width="18"
        x="140"
        y="94"
      />
      {/* Top flap */}
      <path
        d="M32 82q0-20 20-20h76q20 0 20 20v16q-58 14-116 0Z"
        fill="#c89f7c"
        stroke="#263349"
        strokeLinejoin="round"
        strokeWidth="4"
      />
      {/* Twin leather straps */}
      <rect
        fill="#7f5539"
        height="58"
        rx="4"
        stroke="#263349"
        strokeWidth="3"
        width="12"
        x="56"
        y="78"
      />
      <rect
        fill="#7f5539"
        height="58"
        rx="4"
        stroke="#263349"
        strokeWidth="3"
        width="12"
        x="112"
        y="78"
      />
      {/* Brass buckles */}
      <rect
        fill="#ffdb57"
        height="16"
        rx="4"
        stroke="#263349"
        strokeWidth="3"
        width="18"
        x="53"
        y="96"
      />
      <rect
        fill="#ffdb57"
        height="16"
        rx="4"
        stroke="#263349"
        strokeWidth="3"
        width="18"
        x="109"
        y="96"
      />
      {/* Sparkle charm */}
      <path
        d="M150 48l3 8 8 3-8 3-3 8-3-8-8-3 8-3Z"
        fill="#fffdf3"
        stroke="#263349"
        strokeLinejoin="round"
        strokeWidth="2"
      />
    </svg>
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
      <svg
        aria-hidden="true"
        className={styles.landscape}
        preserveAspectRatio="none"
        viewBox="0 0 300 240"
      >
        <circle cx="150" cy="112" fill="#fed7aa" r="94" />
        <circle
          cx="150"
          cy="112"
          fill="none"
          r="104"
          stroke="#d4944c"
          strokeDasharray="3 7"
        />
        <path
          d="M0 164 45 96 87 150 124 120 193 154 249 84 300 144V240H0Z"
          fill="#bda48e"
        />
        <path d="M0 142Q182 224 300 134V240H0Z" fill="#7c6b5e" />
        <path d="M0 178Q90 162 173 182T300 168V240H0Z" fill="#d9bd8b" />
        <path d="M0 198Q110 222 300 184V240H0Z" fill="#b89563" />
        <path
          d="M53 42l3 9 9 3-9 3-3 9-3-9-9-3 9-3ZM246 32l4 11 11 4-11 4-4 11-4-11-11-4 11-4Z"
          fill="#fffdf3"
        />
      </svg>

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
  const slotPct =
    backpack.capacity > 0
      ? Math.min(100, (usedSlots / backpack.capacity) * 100)
      : 0;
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
    hidden:
      stack !== null &&
      filter !== "all" &&
      stack.definition.category !== filter,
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
    <div className={styles.backdrop}>
      <button
        aria-label="Dismiss backpack"
        className={styles.dismissLayer}
        onClick={onClose}
        tabIndex={-1}
        type="button"
      />
      <div
        aria-labelledby="wanderers-backpack-title"
        aria-modal="true"
        className={styles.modal}
        role="dialog"
      >
        {/* LEFT PANE — Illustrated satchel or selected item inspector */}
        <aside className={styles.packLeft}>
          <div className={styles.packIdentity}>
            <span className={styles.rolePill}>
              {activeStack
                ? ITEM_CATEGORY_LABELS[activeStack.definition.category]
                : "Backpack"}
            </span>
            <h2 className={styles.packName} id="wanderers-backpack-title">
              {activeStack ? activeStack.definition.name : "Wanderer's Pack"}
            </h2>
            <span className={styles.packSub}>
              {activeStack
                ? activeStack.definition.rarity
                  ? `${activeStack.definition.rarity} item`
                  : "Collected item"
                : `${usedSlots} of ${backpack.capacity} slots filled`}
            </span>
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
              <div className={styles.selectedActions}>
                {canUseSelected ? (
                  <button
                    className={styles.chunkyPrimaryBtn}
                    onClick={() => onUseSlot(activeStack.slotIndex)}
                    type="button"
                  >
                    Use
                  </button>
                ) : null}
                <button
                  className={styles.chunkySecondaryBtn}
                  disabled={!canDropSelected}
                  onClick={() => onDropSlot(activeStack.slotIndex, 1)}
                  type="button"
                >
                  <Trash2 aria-hidden="true" size={13} />
                  {canDropSelected ? "Drop 1" : "Locked"}
                </button>
              </div>
            </div>
          ) : null}

          <div className={styles.packFooterBar}>
            <div className={styles.miniBarRow}>
              <Backpack aria-hidden="true" color="#ffe494" size={15} />
              <b>Slots</b>
              <div className={styles.miniTrack}>
                <div
                  className={styles.miniFillSlots}
                  style={{ width: `${slotPct}%` }}
                />
              </div>
              <span>
                {usedSlots}/{backpack.capacity}
              </span>
            </div>

            {backpack.maxWeight !== undefined ? (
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
            ) : null}

            <div className={styles.footerWallet}>
              {displayWallet.map(([currencyId, amount]) => (
                <div className={styles.footerWalletRow} key={currencyId}>
                  <Coins aria-hidden="true" color="#ffdb57" size={15} />
                  <b>{currencyId}</b>
                  <span>{Math.max(0, Math.floor(amount))}</span>
                </div>
              ))}
            </div>
          </div>
        </aside>

        {/* RIGHT PANE — Category filters, sort control & sketchbook slot grid */}
        <div className={styles.packRight}>
          <div className={styles.packTopBar}>
            <h3>Inventory</h3>
            <button
              className={styles.sortPill}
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
              <X aria-hidden="true" size={18} />
            </button>
          </div>

          <div className={styles.filterRow} role="tablist">
            {FILTER_ORDER.map((category) => (
              <button
                aria-selected={filter === category}
                className={styles.filterPill}
                data-active={filter === category}
                key={category}
                onClick={() => setFilter(category)}
                role="tab"
                type="button"
              >
                {category === "all" ? "All" : ITEM_CATEGORY_LABELS[category]}
              </button>
            ))}
          </div>

          <div className={styles.scrollBody}>
            {statusMessage ? (
              <p className={styles.statusNote} role="status">
                <Sparkles aria-hidden="true" size={14} />
                {statusMessage}
              </p>
            ) : null}

            <div className={styles.grid}>
              {visibleSlots.map(({ hidden, slotIndex, stack }) => {
                if (!stack || hidden) {
                  return (
                    <div
                      className={styles.slotEmpty}
                      key={`empty-${slotIndex}`}
                    >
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
                return (
                  <button
                    aria-label={`${stack.definition.name} (${stack.quantity})`}
                    aria-pressed={isSelected}
                    className={styles.slotFilled}
                    data-selected={isSelected}
                    key={`slot-${slotIndex}`}
                    onClick={() =>
                      setSelectedSlot(isSelected ? null : slotIndex)
                    }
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

            {usedSlots === 0 ? (
              <p className={styles.emptyHint}>
                Your satchel is empty. Valuables, ingredients, consumables,
                keys, and quest items you gather on expeditions will appear
                here.
              </p>
            ) : !activeStack ? (
              <p className={styles.selectHint}>
                Click any item slot to inspect, use, or drop it.
              </p>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
