/** @jsxRuntime automatic */
/** @jsxImportSource react */
"use client";

import {
  Backpack,
  Coins,
  Crown,
  FlaskConical,
  Gem,
  Home,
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
  getItemSellPrice,
  ITEM_RARITY_COLORS,
} from "../logic/inventory";
import { getWeaponGemById } from "../logic/weaponGems";
import { getGemIdFromBackpackStack } from "../logic/weaponGems/loot";
import { summarizeBackpackHaul } from "../logic/wildsLoot";
import styles from "./ReturnHomeModal.module.scss";
import { FacetedGemIcon } from "./WeaponForgeModal";

interface ReturnHomeModalProps {
  characterSrc: string;
  /** True when returning after conquering the Tower Summit (teases the distant towers & open East Gate). */
  completed?: boolean;
  gameplay: GameplayState;
  mode: "confirm" | "transition";
  onCancel: () => void;
  onCommitSwap: () => void;
  onConfirm: () => void;
  onOpenPack?: () => void;
  onTransitionComplete: () => void;
}

/**
 * Simple chunky hand-drawn Waystone Portal Archway matching the Egg Hero and Pack Satchel.
 */
function WaystoneArchIllustration() {
  return (
    <Image
      alt="Haven Waystone Portal"
      className={styles.archSvg}
      height={210}
      src="/the-wanderers/ui/haven-portal.png?v=2"
      unoptimized={true}
      width={210}
    />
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
  completed = false,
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
    let haulCaption = "Your Pack arrived safely.";
    if (completed) {
      haulCaption =
        "Distant towers pierce the mist — Haven Town's East Gate is now open!";
    } else if (haul.itemCount > 0) {
      haulCaption = `${haul.itemCount} ${haul.itemCount === 1 ? "item" : "items"} (~${haul.totalValue}g) safe in your Pack`;
    }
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

  return (
    <div className={styles.backdrop}>
      <button
        aria-label="Stay in the Tower"
        className={styles.dismiss}
        onClick={onCancel}
        tabIndex={-1}
        type="button"
      />
      <div
        aria-label="Return home"
        aria-modal="true"
        className={styles.modal}
        role="dialog"
      >
        {/* LEFT PANE — Illustrated Haven Portal stage & Haul Value footer */}
        <aside className={styles.leftPane}>
          <div className={styles.stageFigureWrap}>
            <div className={styles.stageSprite}>
              <WaystoneArchIllustration />
            </div>
            <div aria-hidden="true" className={styles.stageFloorPad} />
          </div>

          <div className={styles.footerBar}>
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
            <h3>Go Home</h3>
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
              aria-label="Stay in the Tower"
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
                    Ascend the Tower and defeat monsters to collect treasures,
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
                        {(() => {
                          const gemId = getGemIdFromBackpackStack(stack);
                          const gemDef = gemId
                            ? getWeaponGemById(gemId)
                            : undefined;
                          if (gemDef) {
                            return (
                              <FacetedGemIcon
                                color={gemDef.color}
                                cut={gemDef.cut}
                                size={24}
                              />
                            );
                          }
                          const iconUrl = getMaterialIconUrl(stack.itemId);
                          if (iconUrl) {
                            return (
                              // biome-ignore lint/performance/noImgElement: lightweight static hand-drawn item icon
                              <img
                                alt={stack.definition.name}
                                height={26}
                                src={iconUrl}
                                style={{
                                  height: 26,
                                  objectFit: "contain",
                                  width: 26,
                                }}
                                width={26}
                              />
                            );
                          }
                          return (
                            <HaulCategoryIcon
                              category={stack.definition.category}
                              size={18}
                            />
                          );
                        })()}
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
              Return Home
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
