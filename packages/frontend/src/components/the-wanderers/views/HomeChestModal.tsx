/** @jsxRuntime automatic */
/** @jsxImportSource react */
"use client";

import {
  Archive,
  ArrowDownWideNarrow,
  ArrowLeft,
  ArrowRight,
  Backpack,
  ChevronsLeft,
  ChevronsRight,
  Coins,
  FlaskConical,
  Gem,
  KeyRound,
  Layers,
  Leaf,
  Package,
  ScrollText,
  Sparkles,
  X,
} from "lucide-react";
import { type CSSProperties, type DragEvent, useState } from "react";
import {
  type BackpackItemCategory,
  type BackpackStack,
  type BackpackState,
  getItemSellPrice,
  ITEM_CATEGORY_LABELS,
  ITEM_RARITY_COLORS,
  isItemSellable,
} from "../logic/inventory";
import { summarizeBackpackHaul } from "../logic/wildsLoot";
import styles from "./HomeChestModal.module.scss";
import { isDragLeavingCurrentTarget } from "./weaponForgeDrag";

type ContainerSide = "pack" | "stash";
type FilterCategory = "all" | BackpackItemCategory;

interface SelectedItemRef {
  side: ContainerSide;
  slotIndex: number;
}

const FILTER_ORDER: readonly FilterCategory[] = [
  "all",
  "valuable",
  "ingredient",
  "consumable",
  "quest",
  "key",
  "misc",
];

interface HomeChestModalProps {
  backpack: BackpackState;
  onAutoStack: () => void;
  onClose: () => void;
  onDepositAll: () => void;
  onSortPack: () => void;
  onSortStash: () => void;
  onStoreFromPack: (slotIndex: number) => void;
  onTakeAll: () => void;
  onTakeFromStash: (slotIndex: number) => void;
  stash: BackpackState;
  statusMessage?: string | null;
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
 * Renders one side's chunky Storybook slot grid (`Your Pack` or `Town Vault`)
 * supporting click-to-inspect, double-click instant move, and drag-and-drop.
 */
function ContainerSlotGrid({
  container,
  dragActive,
  filter,
  onDragEnd,
  onDragLeave,
  onDragOver,
  onDragStart,
  onDrop,
  onQuickTransfer,
  onSelect,
  selected,
  side,
}: {
  container: BackpackState;
  dragActive: boolean;
  filter: FilterCategory;
  onDragEnd: () => void;
  onDragLeave: (event: DragEvent<HTMLElement>) => void;
  onDragOver: (event: DragEvent<HTMLElement>) => void;
  onDragStart: (event: DragEvent<HTMLButtonElement>, slotIndex: number) => void;
  onDrop: (event: DragEvent<HTMLElement>) => void;
  onQuickTransfer: (slotIndex: number) => void;
  onSelect: (slotIndex: number) => void;
  selected: SelectedItemRef | null;
  side: ContainerSide;
}) {
  const entries = Array.from({ length: container.slots.length }, (_, i) => {
    const stack = container.slots[i] ?? null;
    return {
      hidden:
        stack !== null &&
        filter !== "all" &&
        stack.definition.category !== filter,
      slotIndex: i,
      stack,
    };
  });

  const actionHint =
    side === "pack"
      ? "Click to inspect · Double-click or drag to store in Vault"
      : "Click to inspect · Double-click or drag to move to Pack";

  return (
    <section
      aria-label={side === "pack" ? "Your Pack slots" : "Town Vault slots"}
      className={styles.scrollBody}
      data-drop-target={dragActive}
      onDragLeave={onDragLeave}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      <div className={styles.grid}>
        {entries.map(({ hidden, slotIndex, stack }) => {
          if (!stack || hidden) {
            return (
              <div
                className={styles.slotEmpty}
                key={`${side}-empty-${slotIndex}`}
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
          const isSelected =
            selected?.side === side && selected.slotIndex === slotIndex;

          return (
            <button
              aria-label={`${stack.definition.name} (${stack.quantity})`}
              aria-pressed={isSelected}
              className={styles.slotFilled}
              data-selected={isSelected}
              draggable={true}
              key={`${side}-slot-${stack.slotIndex}-${stack.itemId}`}
              onClick={() => onSelect(slotIndex)}
              onDoubleClick={() => onQuickTransfer(slotIndex)}
              onDragEnd={onDragEnd}
              onDragStart={(e) => onDragStart(e, slotIndex)}
              style={{ "--slot-accent": rarityColor } as CSSProperties}
              title={actionHint}
              type="button"
            >
              <span aria-hidden="true" className={styles.slotIndex}>
                {slotIndex + 1}
              </span>
              <span className={styles.slotIcon}>
                <CategoryIcon category={stack.definition.category} size={18} />
              </span>
              <span className={styles.slotName}>{stack.definition.name}</span>
              {stack.quantity > 1 ? (
                <span className={styles.slotQty}>{stack.quantity}</span>
              ) : null}
            </button>
          );
        })}
      </div>
    </section>
  );
}

/**
 * Side-by-side Storybook Haven Storage Chest modal matching `BackpackModal`:
 * - **Left pane**: Your Pack (with Auto-Sort, fill count, gold value).
 * - **Center rail**: Chunky auto-move controls (`→` / `←` move selected,
 *   `Auto-Stack →`, `Store All →`, `Take All ←`).
 * - **Right pane**: Town Vault (with Auto-Sort, fill count, gold value).
 * - **Dark-ink footer**: Selected item inspector + Pack/Vault progress bars.
 *
 * Supports click-to-inspect, double-click instant move, and drag-and-drop
 * directly between Pack and Town Vault.
 * @param props - Pack state, Vault state, and transfer/sort callbacks
 * @returns Accessible side-by-side storage chest dialog
 */
export function HomeChestModal({
  backpack,
  onAutoStack,
  onClose,
  onDepositAll,
  onSortPack,
  onSortStash,
  onStoreFromPack,
  onTakeAll,
  onTakeFromStash,
  stash,
  statusMessage,
}: HomeChestModalProps) {
  const [filter, setFilter] = useState<FilterCategory>("all");
  const [selected, setSelected] = useState<SelectedItemRef | null>(null);
  const [draggingFrom, setDraggingFrom] = useState<SelectedItemRef | null>(
    null,
  );
  const [dropHoverSide, setDropHoverSide] = useState<ContainerSide | null>(
    null,
  );

  const packSummary = summarizeBackpackHaul(backpack);
  const stashSummary = summarizeBackpackHaul(stash);

  const packPct =
    packSummary.capacity > 0
      ? Math.min(100, (packSummary.stackCount / packSummary.capacity) * 100)
      : 0;
  const stashPct =
    stashSummary.capacity > 0
      ? Math.min(100, (stashSummary.stackCount / stashSummary.capacity) * 100)
      : 0;

  const vaultItemIds = new Set(
    stash.slots
      .filter((slot): slot is BackpackStack => slot !== null)
      .map((slot) => slot.itemId),
  );
  const canAutoStack = backpack.slots.some(
    (slot) => slot !== null && vaultItemIds.has(slot.itemId),
  );

  let activeStack: BackpackStack | null = null;
  if (selected) {
    const source = selected.side === "pack" ? backpack : stash;
    activeStack = source.slots[selected.slotIndex] ?? null;
  }

  const activeAccent = activeStack
    ? (activeStack.definition.color ??
      ITEM_RARITY_COLORS[activeStack.definition.rarity ?? "common"])
    : "#ffdb57";

  const handleSelect = (side: ContainerSide, slotIndex: number) => {
    setSelected((cur) =>
      cur && cur.side === side && cur.slotIndex === slotIndex
        ? null
        : { side, slotIndex },
    );
  };

  const handleMoveSelected = () => {
    if (!selected || !activeStack) return;
    if (selected.side === "pack") {
      onStoreFromPack(selected.slotIndex);
    } else {
      onTakeFromStash(selected.slotIndex);
    }
    setSelected(null);
  };

  const handleDragStart = (
    event: DragEvent<HTMLButtonElement>,
    side: ContainerSide,
    slotIndex: number,
  ) => {
    setDraggingFrom({ side, slotIndex });
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData(
      "text/plain",
      JSON.stringify({ side, slotIndex }),
    );
  };

  const handleDropOn = (
    event: DragEvent<HTMLElement>,
    targetSide: ContainerSide,
  ) => {
    event.preventDefault();
    setDropHoverSide(null);

    let origin = draggingFrom;
    if (!origin) {
      try {
        const raw = event.dataTransfer.getData("text/plain");
        const parsed = JSON.parse(raw) as Partial<SelectedItemRef>;
        if (
          (parsed.side === "pack" || parsed.side === "stash") &&
          typeof parsed.slotIndex === "number"
        ) {
          origin = { side: parsed.side, slotIndex: parsed.slotIndex };
        }
      } catch {
        origin = null;
      }
    }

    setDraggingFrom(null);
    if (!origin || origin.side === targetSide) return;

    if (origin.side === "pack") {
      onStoreFromPack(origin.slotIndex);
    } else {
      onTakeFromStash(origin.slotIndex);
    }
    setSelected(null);
  };

  return (
    <div className={styles.backdrop}>
      <button
        aria-label="Close Storage Chest"
        className={styles.dismiss}
        onClick={onClose}
        tabIndex={-1}
        type="button"
      />
      <div
        aria-labelledby="home-chest-title"
        aria-modal="true"
        className={styles.modal}
        role="dialog"
      >
        {/* TOP HEADER */}
        <header className={styles.header}>
          <div className={styles.titleBlock}>
            <span className={styles.rolePill}>Haven Storage</span>
            <h2 className={styles.title} id="home-chest-title">
              Storage Chest
            </h2>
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

          <button
            aria-label="Close Storage Chest"
            className={styles.closeBtn}
            onClick={onClose}
            type="button"
          >
            <X aria-hidden="true" size={18} />
          </button>
        </header>

        {statusMessage ? (
          <p className={styles.statusNote} role="status">
            <Sparkles aria-hidden="true" size={14} />
            {statusMessage}
          </p>
        ) : null}

        {/* SIDE-BY-SIDE PACK <-> CENTER TRANSFER RAIL <-> TOWN VAULT */}
        <div className={styles.workspace}>
          {/* LEFT: YOUR PACK */}
          <section className={styles.containerPane} data-pane="pack">
            <div className={styles.paneHeader}>
              <div className={styles.paneTitleGroup}>
                <span className={styles.paneIcon} data-tone="pack">
                  <Backpack aria-hidden="true" size={15} />
                </span>
                <h3>Your Pack</h3>
                <span className={styles.countBadge}>
                  {packSummary.stackCount}/{packSummary.capacity}
                </span>
                {packSummary.totalValue > 0 ? (
                  <span className={styles.valueBadge}>
                    <Coins aria-hidden="true" size={11} />~
                    {packSummary.totalValue}g
                  </span>
                ) : null}
              </div>
              <button
                className={styles.sortPill}
                disabled={packSummary.stackCount === 0}
                onClick={() => {
                  onSortPack();
                  setSelected(null);
                }}
                title="Auto-sort your Pack by category & rarity"
                type="button"
              >
                <ArrowDownWideNarrow aria-hidden="true" size={13} />
                Sort
              </button>
            </div>

            <ContainerSlotGrid
              container={backpack}
              dragActive={
                draggingFrom?.side === "stash" && dropHoverSide === "pack"
              }
              filter={filter}
              onDragEnd={() => {
                setDraggingFrom(null);
                setDropHoverSide(null);
              }}
              onDragLeave={(e) => {
                if (
                  isDragLeavingCurrentTarget(e.currentTarget, e.relatedTarget)
                ) {
                  setDropHoverSide(null);
                }
              }}
              onDragOver={(e) => {
                if (draggingFrom?.side === "stash") {
                  e.preventDefault();
                  setDropHoverSide("pack");
                }
              }}
              onDragStart={(e, idx) => handleDragStart(e, "pack", idx)}
              onDrop={(e) => handleDropOn(e, "pack")}
              onQuickTransfer={(idx) => {
                onStoreFromPack(idx);
                setSelected(null);
              }}
              onSelect={(idx) => handleSelect("pack", idx)}
              selected={selected}
              side="pack"
            />
          </section>

          {/* CENTER: AUTO-MOVE TRANSFER RAIL */}
          <nav
            aria-label="Quick transfer actions"
            className={styles.transferRail}
          >
            <button
              aria-label="Move selected item to Town Vault"
              className={styles.railBtn}
              disabled={selected?.side !== "pack" || !activeStack}
              onClick={handleMoveSelected}
              title="Move selected item to Vault"
              type="button"
            >
              <ArrowRight aria-hidden="true" size={15} />
              <span>Store</span>
            </button>

            <button
              aria-label="Move selected item to Pack"
              className={styles.railBtn}
              disabled={selected?.side !== "stash" || !activeStack}
              onClick={handleMoveSelected}
              title="Move selected item to Pack"
              type="button"
            >
              <ArrowLeft aria-hidden="true" size={15} />
              <span>Take</span>
            </button>

            <span aria-hidden="true" className={styles.railDivider} />

            <button
              className={styles.railPrimaryBtn}
              disabled={!canAutoStack}
              onClick={() => {
                onAutoStack();
                setSelected(null);
              }}
              title="Auto-stack Pack items that already exist in the Vault"
              type="button"
            >
              <Layers aria-hidden="true" size={14} />
              <span>Stack →</span>
            </button>

            <button
              className={styles.railPrimaryBtn}
              disabled={packSummary.stackCount === 0}
              onClick={() => {
                onDepositAll();
                setSelected(null);
              }}
              title="Move everything from your Pack into the Town Vault"
              type="button"
            >
              <ChevronsRight aria-hidden="true" size={15} />
              <span>Store All</span>
            </button>

            <button
              className={styles.railBtn}
              disabled={stashSummary.stackCount === 0}
              onClick={() => {
                onTakeAll();
                setSelected(null);
              }}
              title="Pull as many items as fit from Town Vault into your Pack"
              type="button"
            >
              <ChevronsLeft aria-hidden="true" size={15} />
              <span>Take All</span>
            </button>
          </nav>

          {/* RIGHT: TOWN VAULT */}
          <section className={styles.containerPane} data-pane="stash">
            <div className={styles.paneHeader}>
              <div className={styles.paneTitleGroup}>
                <span className={styles.paneIcon} data-tone="stash">
                  <Archive aria-hidden="true" size={15} />
                </span>
                <h3>Town Vault</h3>
                <span className={styles.countBadge}>
                  {stashSummary.stackCount}/{stashSummary.capacity}
                </span>
                {stashSummary.totalValue > 0 ? (
                  <span className={styles.valueBadge}>
                    <Coins aria-hidden="true" size={11} />~
                    {stashSummary.totalValue}g
                  </span>
                ) : null}
              </div>
              <button
                className={styles.sortPill}
                disabled={stashSummary.stackCount === 0}
                onClick={() => {
                  onSortStash();
                  setSelected(null);
                }}
                title="Auto-sort your Town Vault by category & rarity"
                type="button"
              >
                <ArrowDownWideNarrow aria-hidden="true" size={13} />
                Sort
              </button>
            </div>

            <ContainerSlotGrid
              container={stash}
              dragActive={
                draggingFrom?.side === "pack" && dropHoverSide === "stash"
              }
              filter={filter}
              onDragEnd={() => {
                setDraggingFrom(null);
                setDropHoverSide(null);
              }}
              onDragLeave={(e) => {
                if (
                  isDragLeavingCurrentTarget(e.currentTarget, e.relatedTarget)
                ) {
                  setDropHoverSide(null);
                }
              }}
              onDragOver={(e) => {
                if (draggingFrom?.side === "pack") {
                  e.preventDefault();
                  setDropHoverSide("stash");
                }
              }}
              onDragStart={(e, idx) => handleDragStart(e, "stash", idx)}
              onDrop={(e) => handleDropOn(e, "stash")}
              onQuickTransfer={(idx) => {
                onTakeFromStash(idx);
                setSelected(null);
              }}
              onSelect={(idx) => handleSelect("stash", idx)}
              selected={selected}
              side="stash"
            />
          </section>
        </div>

        {/* DARK-INK BOTTOM INSPECTOR & CAPACITY BAR */}
        <footer className={styles.footerBar}>
          <div className={styles.inspectorArea}>
            {activeStack && selected ? (
              <>
                <span
                  className={styles.inspectorMedallion}
                  style={{ "--slot-accent": activeAccent } as CSSProperties}
                >
                  <CategoryIcon
                    category={activeStack.definition.category}
                    size={20}
                  />
                </span>
                <div className={styles.inspectorText}>
                  <div className={styles.inspectorHeading}>
                    <strong>{activeStack.definition.name}</strong>
                    <span className={styles.inspectorTag}>
                      {ITEM_CATEGORY_LABELS[activeStack.definition.category]}
                    </span>
                    {isItemSellable(activeStack.definition) ? (
                      <span className={styles.inspectorGold}>
                        ~
                        {getItemSellPrice(
                          activeStack.definition,
                          activeStack.instanceData,
                        )}
                        g each
                      </span>
                    ) : null}
                  </div>
                  <p>{activeStack.definition.description}</p>
                </div>
                <button
                  className={styles.footerActionBtn}
                  onClick={handleMoveSelected}
                  type="button"
                >
                  {selected.side === "pack" ? (
                    <>
                      Store in Vault
                      <ArrowRight aria-hidden="true" size={14} />
                    </>
                  ) : (
                    <>
                      <ArrowLeft aria-hidden="true" size={14} />
                      Move to Pack
                    </>
                  )}
                </button>
              </>
            ) : (
              <p className={styles.inspectorHint}>
                Click any slot to inspect · Double-click or drag items between{" "}
                <strong>Your Pack</strong> and <strong>Town Vault</strong>. Use{" "}
                <strong>Stack →</strong> to auto-merge matching supplies.
              </p>
            )}
          </div>

          <div className={styles.meterGroup}>
            <div className={styles.miniBarRow}>
              <Backpack aria-hidden="true" color="#ffe494" size={14} />
              <b>Pack</b>
              <div className={styles.miniTrack}>
                <div
                  className={styles.miniFillPack}
                  style={{ width: `${packPct}%` }}
                />
              </div>
              <span>
                {packSummary.stackCount}/{packSummary.capacity}
              </span>
            </div>
            <div className={styles.miniBarRow}>
              <Archive aria-hidden="true" color="#6ad5aa" size={14} />
              <b>Vault</b>
              <div className={styles.miniTrack}>
                <div
                  className={styles.miniFillVault}
                  style={{ width: `${stashPct}%` }}
                />
              </div>
              <span>
                {stashSummary.stackCount}/{stashSummary.capacity}
              </span>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}
