/** @jsxRuntime automatic */
/** @jsxImportSource react */
"use client";

import {
  Backpack,
  Coins,
  FlaskConical,
  Gem,
  Home,
  KeyRound,
  Leaf,
  Package,
  RotateCcw,
  ScrollText,
  Sparkles,
  X,
} from "lucide-react";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import type { GameplayState } from "../logic/gameplayTypes";
import {
  type BackpackItemCategory,
  getItemSellPrice,
  ITEM_RARITY_COLORS,
} from "../logic/inventory";
import { summarizeBackpackHaul } from "../logic/wildsLoot";
import styles from "./ReturnHomeModal.module.scss";

interface ReturnHomeModalProps {
  characterSrc: string;
  gameplay: GameplayState;
  mode: "confirm" | "transition";
  onCancel: () => void;
  onCommitSwap: () => void;
  onConfirm: () => void;
  onOpenPack?: () => void;
  onTransitionComplete: () => void;
}

/**
 * Hand-drawn sketchbook Waystone Portal Archway SVG matching the Pack satchel
 * and Haven chest illustrations.
 */
function WaystoneArchIllustration() {
  return (
    <svg aria-hidden="true" className={styles.archSvg} viewBox="0 0 180 180">
      {/* Glow sparkles */}
      <path
        d="M34 48l3 8 8 3-8 3-3 8-3-8-8-3 8-3ZM146 38l4 10 10 4-10 4-4 10-4-10-10-4 10-4Z"
        fill="#fffdf3"
        stroke="#263349"
        strokeLinejoin="round"
        strokeWidth="2"
      />
      {/* Swirling emerald portal core */}
      <path
        d="M52 146V94a38 38 0 0 1 76 0v52Z"
        fill="#38c9a1"
        stroke="#263349"
        strokeWidth="3.5"
      />
      <ellipse cx="90" cy="100" fill="#a7f3d0" rx="22" ry="30" />
      <ellipse cx="90" cy="100" fill="#fffaf0" rx="9" ry="14" />
      {/* Carved stone archway frame */}
      <path
        d="M34 150V94a56 56 0 0 1 112 0v56h-20V94a36 36 0 0 0-72 0v56Z"
        fill="#e5dcc8"
        stroke="#263349"
        strokeLinejoin="round"
        strokeWidth="4"
      />
      {/* Plinth bases */}
      <rect
        fill="#c4baa6"
        height="16"
        rx="4"
        stroke="#263349"
        strokeWidth="3.5"
        width="30"
        x="29"
        y="138"
      />
      <rect
        fill="#c4baa6"
        height="16"
        rx="4"
        stroke="#263349"
        strokeWidth="3.5"
        width="30"
        x="121"
        y="138"
      />
      {/* Crown keystone gem */}
      <polygon
        fill="#ffdb57"
        points="90,26 101,42 90,56 79,42"
        stroke="#263349"
        strokeLinejoin="round"
        strokeWidth="3.2"
      />
    </svg>
  );
}

/**
 * Renders the category icon matching a Pack item's taxonomy.
 */
function HaulCategoryIcon({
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
 * Storybook two-column Return Home confirmation dialog & portal transition
 * matching `BackpackModal` and `HomeChestModal`:
 * - Left pane: illustrated Haven Portal archway, compact run-reset strip, and
 *   dark-ink footer showing Pack fill and total estimated gold value.
 * - Right pane: chunky sketchbook grid displaying every item coming home with
 *   you and chunky action buttons (`Inspect Pack`, `Keep Exploring`,
 *   `Bring Home N Items`).
 * @param props - Live gameplay state, hero portrait, current phase, and callbacks
 * @returns Confirmation dialog or fullscreen portal transition overlay
 */
export function ReturnHomeModal({
  characterSrc,
  gameplay,
  mode,
  onCancel,
  onCommitSwap,
  onConfirm,
  onOpenPack,
  onTransitionComplete,
}: ReturnHomeModalProps) {
  const [arrived, setArrived] = useState(false);
  const commitSwapRef = useRef(onCommitSwap);
  const completeRef = useRef(onTransitionComplete);
  const swappedRef = useRef(false);

  commitSwapRef.current = onCommitSwap;
  completeRef.current = onTransitionComplete;

  const haul = summarizeBackpackHaul(gameplay.backpack);

  useEffect(() => {
    if (mode !== "transition") {
      swappedRef.current = false;
      setArrived(false);
      return;
    }
    swappedRef.current = false;
    const swapTimer = window.setTimeout(() => {
      if (swappedRef.current) return;
      swappedRef.current = true;
      commitSwapRef.current();
      setArrived(true);
    }, 760);
    const doneTimer = window.setTimeout(() => {
      completeRef.current();
    }, 1450);
    return () => {
      window.clearTimeout(swapTimer);
      window.clearTimeout(doneTimer);
    };
  }, [mode]);

  if (mode === "transition") {
    const haulCaption =
      haul.itemCount > 0
        ? `${haul.itemCount} ${haul.itemCount === 1 ? "item" : "items"} (~${haul.totalValue}g) safe in your Pack`
        : "Your Pack arrived safely.";
    return (
      <div aria-live="polite" className={styles.portalOverlay} role="status">
        <div className={styles.portalStage}>
          <div className={styles.portalVortex}>
            <div aria-hidden="true" className={styles.ringOuter} />
            <div aria-hidden="true" className={styles.ringInner} />
            <div className={styles.portalCore}>
              {/* biome-ignore lint/performance/noImgElement: lightweight portal transition hero portrait */}
              <img
                alt=""
                aria-hidden="true"
                className={styles.portalHero}
                src={characterSrc}
              />
            </div>
          </div>
          <div className={styles.portalText}>
            <strong>
              {arrived
                ? "Welcome Back to Haven Town"
                : "Stepping Through Haven Portal…"}
            </strong>
            <span>
              {arrived
                ? haulCaption
                : "Securing your Pack for the journey home…"}
            </span>
          </div>
        </div>
        <div aria-hidden="true" className={styles.portalFlash} />
      </div>
    );
  }

  const resetChips: Array<{ id: string; label: string }> = [];
  if (gameplay.level > 1) {
    resetChips.push({
      id: "level",
      label: `Lv.${gameplay.level} → Lv.1`,
    });
  }
  if (gameplay.affinityPath) {
    resetChips.push({
      id: "evolution",
      label: `${gameplay.affinityPath} Evolution`,
    });
  }
  if (gameplay.collectedItems.length > 0) {
    resetChips.push({
      id: "relics",
      label: `${gameplay.collectedItems.length} Run ${gameplay.collectedItems.length === 1 ? "Relic" : "Relics"}`,
    });
  }

  const packPct =
    haul.capacity > 0
      ? Math.min(100, (haul.stackCount / haul.capacity) * 100)
      : 0;

  const confirmLabel =
    haul.itemCount > 0
      ? `Bring Home ${haul.itemCount} ${haul.itemCount === 1 ? "Item" : "Items"}`
      : "Return to Haven";

  return (
    <div className={styles.backdrop}>
      <button
        aria-label="Stay in the Wilds"
        className={styles.dismiss}
        onClick={onCancel}
        tabIndex={-1}
        type="button"
      />
      <div
        aria-labelledby="return-home-title"
        aria-modal="true"
        className={styles.modal}
        role="dialog"
      >
        {/* LEFT PANE — Illustrated Haven Portal stage & summary footer */}
        <aside className={styles.leftPane}>
          <div className={styles.identity}>
            <span className={styles.rolePill}>Haven Portal</span>
            <h2 className={styles.title} id="return-home-title">
              Return Home?
            </h2>
            <span className={styles.sub}>
              Your Pack, Coins, Weapons &amp; Gems come safely back to Haven
              Town
            </span>
          </div>

          <div className={styles.stageFigureWrap}>
            <svg
              aria-hidden="true"
              className={styles.landscape}
              preserveAspectRatio="none"
              viewBox="0 0 300 240"
            >
              <circle cx="150" cy="112" fill="#d1fae5" r="94" />
              <circle
                cx="150"
                cy="112"
                fill="none"
                r="104"
                stroke="#38c9a1"
                strokeDasharray="3 7"
              />
              <path
                d="M0 164 45 96 87 150 124 120 193 154 249 84 300 144V240H0Z"
                fill="#9ab5a8"
              />
              <path d="M0 142Q182 224 300 134V240H0Z" fill="#607b72" />
              <path d="M0 178Q90 162 173 182T300 168V240H0Z" fill="#d9bd8b" />
              <path d="M0 198Q110 222 300 184V240H0Z" fill="#b89563" />
              <path
                d="M53 42l3 9 9 3-9 3-3 9-3-9-9-3 9-3ZM246 32l4 11 11 4-11 4-4 11-4-11-11-4 11-4Z"
                fill="#fffdf3"
              />
            </svg>
            <div className={styles.stageSprite}>
              <WaystoneArchIllustration />
            </div>
            <div aria-hidden="true" className={styles.stageFloorPad} />
          </div>

          <div className={styles.resetCard}>
            <div className={styles.resetLabel}>
              <RotateCcw aria-hidden="true" size={13} />
              <span>Run power resets on return</span>
            </div>
            {resetChips.length === 0 ? (
              <p className={styles.resetNote}>Fresh Lv.1 run — nothing lost.</p>
            ) : (
              <div className={styles.resetChips}>
                {resetChips.map((chip) => (
                  <span className={styles.resetChip} key={chip.id}>
                    {chip.label}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className={styles.footerBar}>
            <div className={styles.miniBarRow}>
              <Backpack aria-hidden="true" color="#ffe494" size={15} />
              <b>Pack</b>
              <div className={styles.miniTrack}>
                <div
                  className={styles.miniFill}
                  style={{ width: `${packPct}%` }}
                />
              </div>
              <span>
                {haul.stackCount}/{haul.capacity}
              </span>
            </div>
            <div className={styles.footerValueRow}>
              <Coins aria-hidden="true" color="#ffdb57" size={15} />
              <b>Haul Value</b>
              <span>~{haul.totalValue}g</span>
            </div>
          </div>
        </aside>

        {/* RIGHT PANE — Haul grid matching BackpackModal slots */}
        <div className={styles.rightPane}>
          <div className={styles.topBar}>
            <h3>Bringing Home</h3>
            {onOpenPack ? (
              <button
                className={styles.packPill}
                onClick={onOpenPack}
                type="button"
              >
                <Backpack aria-hidden="true" size={14} />
                Open Pack
              </button>
            ) : null}
            <button
              aria-label="Stay in the Wilds"
              className={styles.closeBtn}
              onClick={onCancel}
              type="button"
            >
              <X aria-hidden="true" size={18} />
            </button>
          </div>

          <div className={styles.scrollBody}>
            {haul.topStacks.length === 0 ? (
              <div className={styles.emptyHaul}>
                <Sparkles aria-hidden="true" size={20} />
                <div>
                  <strong>Your Pack is empty right now</strong>
                  <span>
                    Explore the Wilds or defeat monsters to collect treasures,
                    ore, and supplies that come home with you.
                  </span>
                </div>
              </div>
            ) : (
              <div className={styles.grid}>
                {haul.topStacks.map((stack) => {
                  const accent =
                    stack.definition.color ??
                    ITEM_RARITY_COLORS[stack.definition.rarity ?? "common"];
                  const stackValue =
                    getItemSellPrice(stack.definition, stack.instanceData) *
                    stack.quantity;
                  return (
                    <div
                      className={styles.haulSlot}
                      key={`${stack.slotIndex}-${stack.itemId}`}
                      style={{ "--slot-accent": accent } as CSSProperties}
                    >
                      <span className={styles.slotIcon}>
                        <HaulCategoryIcon
                          category={stack.definition.category}
                          size={18}
                        />
                      </span>
                      <span className={styles.slotName}>
                        {stack.definition.name}
                      </span>
                      {stackValue > 0 ? (
                        <span className={styles.slotPrice}>~{stackValue}g</span>
                      ) : null}
                      {stack.quantity > 1 ? (
                        <span className={styles.slotQty}>{stack.quantity}</span>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className={styles.actions}>
            <button
              className={styles.chunkySecondaryBtn}
              onClick={onCancel}
              type="button"
            >
              Keep Exploring
            </button>
            <button
              className={styles.chunkyPrimaryBtn}
              onClick={onConfirm}
              type="button"
            >
              <Home aria-hidden="true" size={16} />
              {confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
