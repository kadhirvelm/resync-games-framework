"use client";

import {
  Backpack,
  Coins,
  Crown,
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
import { getMaterialIconUrl } from "../data/materialVisualSet";
import type { GameplayState } from "../logic/gameplayTypes";
import {
  type BackpackItemCategory,
  type BackpackSectionId,
  type BackpackStack,
  getBackpackState,
  getBackpackTotalWeight,
  getBackpackUsedSlots,
  getItemSellPrice,
  groupBackpackIntoSections,
  ITEM_CATEGORY_LABELS,
  ITEM_RARITY_COLORS,
  isItemDroppable,
  isItemSellable,
} from "../logic/inventory";
import { DEFAULT_CURRENCY_ID, getCurrencyBalance } from "../logic/npc";
import { getWeaponGemById } from "../logic/weaponGems";
import { getGemIdFromBackpackStack } from "../logic/weaponGems/loot";
import styles from "./BackpackModal.module.scss";
import { DropIconButton } from "./DropIconButton";
import type { PackDropTarget } from "./Journal";
import { FacetedGemIcon } from "./WeaponForgeModal";

interface BackpackModalProps {
  focusedItemId?: string | null;
  gameplay: GameplayState;
  packDrop?: PackDropTarget;
  statusMessage?: string | null;
  onClose: () => void;
  onDropSlot: (slotIndex: number, quantity: number) => void;
  onEquipGem?: (slotIndex: number) => void;
  onSort?: () => void;
  onUseSlot: (slotIndex: number) => void;
}

const SECTION_ACCENTS: Record<BackpackSectionId, string> = {
  consumables: "#f97316",
  gems: "#8b5cf6",
  materials: "#22c55e",
  other: "#64748b",
  treasures: "#f59e0b",
};

const SECTION_EMPTY_COPY: Record<BackpackSectionId, string> = {
  consumables: "No consumables yet",
  gems: "No gems stored yet",
  materials: "No materials yet",
  other: "No other items",
  treasures: "No treasures yet",
};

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
 * Returns the section header icon for one of the four Pack compartments.
 */
function SectionIcon({
  id,
  size = 15,
}: {
  id: BackpackSectionId;
  size?: number;
}) {
  switch (id) {
    case "consumables":
      return <FlaskConical aria-hidden="true" size={size} />;
    case "materials":
      return <Leaf aria-hidden="true" size={size} />;
    case "treasures":
      return <Crown aria-hidden="true" size={size} />;
    case "gems":
      return <Gem aria-hidden="true" size={size} />;
    default:
      return <Package aria-hidden="true" size={size} />;
  }
}

/**
 * Renders either the faceted weapon gem icon (for stored gems), the hand-drawn
 * material/treasure/consumable icon, or the category icon fallback.
 */
function StackGlyph({
  size = 18,
  stack,
}: {
  size?: number;
  stack: BackpackStack;
}) {
  const gemId = getGemIdFromBackpackStack(stack);
  const gemDef = gemId ? getWeaponGemById(gemId) : undefined;
  if (gemDef) {
    return (
      <FacetedGemIcon color={gemDef.color} cut={gemDef.cut} size={size + 6} />
    );
  }
  const iconUrl = getMaterialIconUrl(stack.itemId);
  if (iconUrl) {
    return (
      <img
        alt={stack.definition.name}
        height={size + 14}
        src={iconUrl}
        style={{ height: size + 14, objectFit: "contain", width: size + 14 }}
        width={size + 14}
      />
    );
  }
  return <CategoryIcon category={stack.definition.category} size={size} />;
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
  const activeGemId = activeStack
    ? getGemIdFromBackpackStack(activeStack)
    : null;
  const activeGemDef = activeGemId ? getWeaponGemById(activeGemId) : undefined;

  return (
    <div className={styles.stageFigureWrap}>
      {activeStack ? (
        <div
          className={styles.itemShowcase}
          style={{ "--item-color": rarityColor } as CSSProperties}
        >
          <span
            className={
              activeGemDef
                ? styles.itemShowcaseGemMedallion
                : styles.itemShowcaseMedallion
            }
          >
            <StackGlyph size={activeGemDef ? 58 : 44} stack={activeStack} />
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
 * Storybook two-column Backpack Modal separating the Pack into four distinct
 * compartments — Consumables, Materials, Treasures, and Gems — with an optional
 * Other section when quest or key items are carried.
 * - Left pane: illustrated satchel / selected item inspector with `Use`/`Equip`/`Drop`
 *   actions and a dark-ink footer when weight capacity is active.
 * - Right pane: wallet & capacity readout plus four labeled compartment grids,
 *   with the Gems compartment acting as a live drag-and-drop target when a gem
 *   is staged in the Journal.
 * @param props - Live gameplay state, optional `packDrop` target, and backpack callbacks
 * @returns Accessible two-column backpack dialog
 */
export function BackpackModal({
  focusedItemId,
  gameplay,
  onClose,
  onDropSlot,
  onEquipGem,
  onUseSlot,
  packDrop,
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

  const usedSlots = getBackpackUsedSlots(backpack);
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
  const activeGemId = activeStack
    ? getGemIdFromBackpackStack(activeStack)
    : null;
  const sections = groupBackpackIntoSections(backpack);

  const canUseSelected = Boolean(
    activeStack?.definition.effects &&
      activeStack.definition.effects.length > 0,
  );
  const canEquipSelectedGem = Boolean(activeGemId && onEquipGem);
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
            <>
              <h2 className={styles.packName} id="wanderers-backpack-title">
                Pack
              </h2>
              <p className={styles.packSubtitle}>
                Treasures, materials &amp; potions · Kept in Haven
              </p>
            </>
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
                  tooltip={
                    activeGemId
                      ? `Drop ${activeStack.definition.name} on ground`
                      : `Drop ${activeStack.definition.name}`
                  }
                />
              ) : null}
            </div>
            {canUseSelected || canEquipSelectedGem ? (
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
                {canEquipSelectedGem ? (
                  <button
                    className={styles.chunkyPrimaryBtn}
                    onClick={() => onEquipGem?.(activeStack.slotIndex)}
                    type="button"
                  >
                    Equip
                  </button>
                ) : null}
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

      {/* RIGHT PANE — Four separated Pack compartments */}
      <div className={styles.packRight}>
        <div className={styles.packTopBar}>
          <span className={styles.capacityPill}>
            <Backpack aria-hidden="true" size={13} />
            <strong>
              {usedSlots}/{backpack.capacity}
            </strong>
          </span>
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

          {sections.map((section) => {
            const sectionQty = section.entries.reduce(
              (total, entry) => total + entry.stack.quantity,
              0,
            );
            const isGemDropZone = section.id === "gems" && Boolean(packDrop);
            const sectionAccent = SECTION_ACCENTS[section.id];

            return (
              <section
                aria-label={section.label}
                className={styles.sectionCard}
                data-drop-blocked={
                  isGemDropZone && packDrop?.blocked ? "true" : undefined
                }
                data-drop-hover={
                  isGemDropZone && packDrop?.isHovered && !packDrop.blocked
                    ? "true"
                    : undefined
                }
                data-drop-ready={
                  isGemDropZone && !packDrop?.blocked ? "true" : undefined
                }
                data-placement={isGemDropZone ? packDrop?.id : undefined}
                data-section={section.id}
                key={section.id}
                style={{ "--section-accent": sectionAccent } as CSSProperties}
              >
                <header className={styles.sectionHeader}>
                  <span className={styles.sectionIcon}>
                    <SectionIcon id={section.id} size={14} />
                  </span>
                  <h3 className={styles.sectionTitle}>{section.label}</h3>
                  <span className={styles.sectionCount}>{sectionQty}</span>
                  {isGemDropZone ? (
                    <span className={styles.sectionDropHint}>
                      {packDrop?.blocked ?? "Drop gem here"}
                    </span>
                  ) : null}
                </header>

                {section.entries.length === 0 ? (
                  <div className={styles.sectionEmpty}>
                    {isGemDropZone && !packDrop?.blocked
                      ? "Release a gem here to store it for later"
                      : SECTION_EMPTY_COPY[section.id]}
                  </div>
                ) : (
                  <div className={styles.grid}>
                    {section.entries.map(({ slotIndex, stack }) => {
                      const rarityColor =
                        stack.definition.color ??
                        ITEM_RARITY_COLORS[stack.definition.rarity ?? "common"];
                      const isSelected = selectedSlot === slotIndex;
                      const isFocused = focusedSlot === slotIndex;
                      const isGemStack =
                        getGemIdFromBackpackStack(stack) !== null;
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
                          style={
                            { "--slot-accent": rarityColor } as CSSProperties
                          }
                          type="button"
                        >
                          <span
                            className={
                              isGemStack ? styles.slotGemIcon : styles.slotIcon
                            }
                          >
                            <StackGlyph size={18} stack={stack} />
                          </span>
                          <span className={styles.slotName}>
                            {stack.definition.name}
                          </span>
                          {stack.quantity > 1 ? (
                            <span className={styles.slotQty}>
                              {stack.quantity}
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
