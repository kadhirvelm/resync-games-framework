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
  Crown,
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
import { type CSSProperties, type DragEvent, useMemo, useState } from "react";
import { getMaterialIconUrl } from "../data/materialVisualSet";
import {
  type BackpackItemCategory,
  type BackpackStack,
  type BackpackState,
  getItemSellPrice,
  ITEM_CATEGORY_LABELS,
  ITEM_RARITY_COLORS,
  isItemSellable,
} from "../logic/inventory";
import { getWeaponGemById } from "../logic/weaponGems";
import { getGemIdFromBackpackStack } from "../logic/weaponGems/loot";
import { summarizeBackpackHaul } from "../logic/wildsLoot";
import styles from "./HomeChestModal.module.scss";
import detailStyles from "./MetaStations.module.scss";
import { FacetedGemIcon } from "./WeaponForgeModal";
import { isDragLeavingCurrentTarget } from "./weaponForgeDrag";

type ContainerSide = "pack" | "stash";
type FilterCategory = "all" | BackpackItemCategory;

interface SelectedItemRef {
  side: ContainerSide;
  slotIndex: number;
}

const CORE_FILTER_ORDER: readonly FilterCategory[] = [
  "all",
  "valuable",
  "ingredient",
  "consumable",
  "gem",
];

const EXTRA_FILTER_ORDER: readonly BackpackItemCategory[] = [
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
      return <Crown aria-hidden="true" size={size} />;
    case "gem":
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
 * Renders either the faceted weapon gem icon (for stored gems), the hand-drawn
 * material/treasure/consumable icon, or the category icon fallback.
 */
function StackIcon({
  size = 24,
  stack,
}: {
  size?: number;
  stack: BackpackStack;
}) {
  const gemId = getGemIdFromBackpackStack(stack);
  const gemDef = gemId ? getWeaponGemById(gemId) : undefined;
  if (gemDef) {
    return (
      <FacetedGemIcon color={gemDef.color} cut={gemDef.cut} size={size + 2} />
    );
  }
  const iconUrl = getMaterialIconUrl(stack.itemId);
  if (iconUrl) {
    return (
      // biome-ignore lint/performance/noImgElement: lightweight static hand-drawn item icon
      <img
        alt={stack.definition.name}
        height={size + 6}
        src={iconUrl}
        style={{ height: size + 6, objectFit: "contain", width: size + 6 }}
        width={size + 6}
      />
    );
  }
  return <CategoryIcon category={stack.definition.category} size={size} />;
}

interface ChestItemDetailPanelProps {
  onClose: () => void;
  onMoveSelected: () => void;
  side: ContainerSide;
  stack: BackpackStack;
}

/**
 * Docked right-side detail window shared with Bram, Lyra, and Milo's modals
 * for inspecting a selected Pack or Town Vault item and moving it across.
 */
function ChestItemDetailPanel({
  onClose,
  onMoveSelected,
  side,
  stack,
}: ChestItemDetailPanelProps) {
  const accent =
    stack.definition.color ??
    ITEM_RARITY_COLORS[stack.definition.rarity ?? "common"];
  const sellable = isItemSellable(stack.definition);
  const unitPrice = sellable
    ? getItemSellPrice(stack.definition, stack.instanceData)
    : 0;
  const totalValue = unitPrice * stack.quantity;
  const locationLabel = side === "pack" ? "Your Pack" : "Town Vault";
  const categoryLabel = ITEM_CATEGORY_LABELS[stack.definition.category];
  const buttonLabel = side === "pack" ? "Store in Vault" : "Move to Pack";

  return (
    <aside
      aria-label={`${stack.definition.name} details`}
      className={detailStyles.detailWindow}
      style={
        {
          "--detail-bg": `${accent}2b`,
          "--detail-glow": `${accent}42`,
        } as CSSProperties
      }
    >
      <div className={detailStyles.detailHero}>
        <div className={detailStyles.detailHeroTop}>
          <span className={detailStyles.detailKindBadge}>{categoryLabel}</span>
          <button
            aria-label="Close item details"
            className={detailStyles.detailCloseBtn}
            onClick={onClose}
            type="button"
          >
            <X aria-hidden="true" size={16} />
          </button>
        </div>

        <div className={detailStyles.detailPedestal}>
          <div className={detailStyles.detailArt}>
            <StackIcon size={68} stack={stack} />
          </div>
        </div>

        <h3 className={detailStyles.detailTitle}>{stack.definition.name}</h3>
        <p className={detailStyles.detailTagline}>Stored in {locationLabel}</p>
      </div>

      <div className={detailStyles.detailBody}>
        <p className={detailStyles.detailDescription}>
          {stack.definition.description}
        </p>

        <div className={detailStyles.detailSpecGrid}>
          <div className={detailStyles.detailSpecCard}>
            <span className={detailStyles.detailSpecLabel}>Quantity</span>
            <span className={detailStyles.detailSpecValue}>
              ×{stack.quantity}
            </span>
          </div>
          <div className={detailStyles.detailSpecCard}>
            <span className={detailStyles.detailSpecLabel}>Location</span>
            <span className={detailStyles.detailSpecValue}>
              {locationLabel}
            </span>
          </div>
          {sellable ? (
            <>
              <div className={detailStyles.detailSpecCard}>
                <span className={detailStyles.detailSpecLabel}>Sell Value</span>
                <span className={detailStyles.detailSpecValue}>
                  {unitPrice}g
                </span>
              </div>
              <div className={detailStyles.detailSpecCard}>
                <span className={detailStyles.detailSpecLabel}>
                  Total Value
                </span>
                <span className={detailStyles.detailSpecValue}>
                  {totalValue}g
                </span>
              </div>
            </>
          ) : (
            <div className={detailStyles.detailSpecCard}>
              <span className={detailStyles.detailSpecLabel}>Rarity</span>
              <span className={detailStyles.detailSpecValue}>
                {stack.definition.rarity ?? "common"}
              </span>
            </div>
          )}
        </div>
      </div>

      <div className={detailStyles.detailFooter}>
        <p className={detailStyles.detailFooterHint}>
          {side === "pack"
            ? "Double-click or drag to store quickly"
            : "Double-click or drag to take quickly"}
        </p>
        <button
          className={detailStyles.juicyForgeBtn}
          onClick={onMoveSelected}
          type="button"
        >
          {side === "pack" ? (
            <>
              {buttonLabel}
              <ArrowRight aria-hidden="true" size={20} strokeWidth={2.5} />
            </>
          ) : (
            <>
              <ArrowLeft aria-hidden="true" size={20} strokeWidth={2.5} />
              {buttonLabel}
            </>
          )}
        </button>
      </div>
    </aside>
  );
}

/**
 * Renders one side's chunky Storybook slot grid (`Your Pack` or `Town Vault`).
 * When a category filter is active, matching stacks pack cleanly together with
 * no blank numbered gaps.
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
  const isFiltered = filter !== "all";
  const allEntries = Array.from({ length: container.slots.length }, (_, i) => ({
    slotIndex: i,
    stack: container.slots[i] ?? null,
  }));

  const visibleEntries = isFiltered
    ? allEntries.filter(
        (entry): entry is { slotIndex: number; stack: BackpackStack } =>
          entry.stack !== null && entry.stack.definition.category === filter,
      )
    : allEntries;

  const actionHint =
    side === "pack"
      ? "Click to inspect · Double-click or drag to store in Town Vault"
      : "Click to inspect · Double-click or drag to move to Your Pack";

  return (
    <section
      aria-label={side === "pack" ? "Your Pack slots" : "Town Vault slots"}
      className={styles.scrollBody}
      data-drop-target={dragActive}
      onDragLeave={onDragLeave}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      {isFiltered && visibleEntries.length === 0 ? (
        <div className={styles.emptyFilterState}>
          No {ITEM_CATEGORY_LABELS[filter]} items here.
        </div>
      ) : (
        <div className={styles.grid}>
          {visibleEntries.map(({ slotIndex, stack }) => {
            if (!stack) {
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

            const accent =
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
                key={`${side}-slot-${slotIndex}-${stack.itemId}`}
                onClick={() => onSelect(slotIndex)}
                onDoubleClick={() => onQuickTransfer(slotIndex)}
                onDragEnd={onDragEnd}
                onDragStart={(e) => onDragStart(e, slotIndex)}
                style={{ "--slot-bg": `${accent}26` } as CSSProperties}
                title={actionHint}
                type="button"
              >
                {stack.quantity > 1 ? (
                  <span className={styles.slotQty}>×{stack.quantity}</span>
                ) : null}
                <span className={styles.slotIcon}>
                  <span className={styles.slotGlyph}>
                    <StackIcon size={20} stack={stack} />
                  </span>
                </span>
                <span className={styles.slotName}>{stack.definition.name}</span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

/**
 * Storybook Haven Storage Chest modal aligned with `MerchantMarketModal` and
 * `MetaWorkshopModal`:
 * - Clean header with `Stack →`, `Store All`, and `Take All` quick actions.
 * - Shared category filter bar matching `MerchantMarketModal` (compacts items
 *   cleanly with no empty gaps when filtered).
 * - Equal side-by-side **Your Pack** and **Town Vault** grids supporting
 *   click-to-inspect, double-click instant transfer, and drag-and-drop.
 * - Docked right-side detail window with a chunky primary move button when an
 *   item is selected.
 * @param props - Pack state, Vault state, and transfer/sort callbacks
 * @returns Accessible storage chest dialog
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

  const availableFilters = useMemo(() => {
    const presentExtra = new Set<BackpackItemCategory>();
    for (const container of [backpack, stash]) {
      for (const slot of container.slots) {
        if (!slot) continue;
        if (EXTRA_FILTER_ORDER.includes(slot.definition.category)) {
          presentExtra.add(slot.definition.category);
        }
      }
    }
    return [
      ...CORE_FILTER_ORDER,
      ...EXTRA_FILTER_ORDER.filter((cat) => presentExtra.has(cat)),
    ];
  }, [backpack, stash]);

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

  const hasSidePanel = Boolean(activeStack && selected);

  return (
    <div className={styles.backdrop}>
      <button
        aria-label="Close Storage Chest"
        className={styles.dismiss}
        onClick={onClose}
        tabIndex={-1}
        type="button"
      />
      <div className={hasSidePanel ? styles.modalCluster : styles.modalSolo}>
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

            <div className={styles.headerActions}>
              <button
                className={styles.actionPrimaryPill}
                disabled={!canAutoStack}
                onClick={() => {
                  onAutoStack();
                  setSelected(null);
                }}
                title="Auto-stack Pack items that already exist in Town Vault"
                type="button"
              >
                <Layers aria-hidden="true" size={13} />
                Stack →
              </button>
              <button
                className={styles.actionPrimaryPill}
                disabled={packSummary.stackCount === 0}
                onClick={() => {
                  onDepositAll();
                  setSelected(null);
                }}
                title="Move everything from Your Pack into Town Vault"
                type="button"
              >
                <ChevronsRight aria-hidden="true" size={14} />
                Store All
              </button>
              <button
                className={styles.actionPill}
                disabled={stashSummary.stackCount === 0}
                onClick={() => {
                  onTakeAll();
                  setSelected(null);
                }}
                title="Pull as many items as fit from Town Vault into Your Pack"
                type="button"
              >
                <ChevronsLeft aria-hidden="true" size={14} />
                Take All
              </button>
              <button
                aria-label="Close Storage Chest"
                className={styles.closeBtn}
                onClick={onClose}
                type="button"
              >
                <X aria-hidden="true" size={18} />
              </button>
            </div>
          </header>

          {/* FILTER BAR & OPTIONAL STATUS NOTE */}
          <div className={styles.subBar}>
            <div className={styles.filterRow}>
              {availableFilters.map((category) => (
                <button
                  aria-pressed={filter === category}
                  className={styles.filterPill}
                  data-active={filter === category}
                  key={category}
                  onClick={() => setFilter(category)}
                  type="button"
                >
                  {category === "all" ? "All" : ITEM_CATEGORY_LABELS[category]}
                </button>
              ))}
            </div>
            {statusMessage ? (
              <p className={styles.statusNote} role="status">
                <Sparkles aria-hidden="true" size={13} />
                {statusMessage}
              </p>
            ) : null}
          </div>

          {/* SIDE-BY-SIDE PACK & TOWN VAULT */}
          <div className={styles.workspace}>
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
                  title="Auto-sort Your Pack by category & rarity"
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
                  title="Auto-sort Town Vault by category & rarity"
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

          {/* DARK-INK CAPACITY STRIP */}
          <footer className={styles.footerBar}>
            <p className={styles.footerHint}>
              Click to inspect · Double-click or drag items between{" "}
              <strong>Your Pack</strong> and <strong>Town Vault</strong>.
            </p>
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

        {activeStack && selected ? (
          <div className={styles.sidePanelSlot}>
            <ChestItemDetailPanel
              onClose={() => setSelected(null)}
              onMoveSelected={handleMoveSelected}
              side={selected.side}
              stack={activeStack}
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}
