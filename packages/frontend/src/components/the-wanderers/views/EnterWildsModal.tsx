/** @jsxRuntime automatic */
/** @jsxImportSource react */
"use client";

import { Compass, Sparkles, X } from "lucide-react";
import Image from "next/image";
import type { GameplayState } from "../logic/gameplayTypes";
import { getBackpackState } from "../logic/inventory";
import { summarizeBackpackHaul } from "../logic/wildsLoot";
import styles from "./ReturnHomeModal.module.scss";

interface EnterWildsModalProps {
  /** Current gameplay state used to summarize carried Pack items before departing. */
  gameplay: GameplayState;
  /** Dismisses the modal and stays in Haven Town. */
  onCancel: () => void;
  /** Commits departure and enters the Wilds. */
  onConfirm: () => void;
}

/**
 * Confirmation dialog for stepping from Haven Town into the Wilds through
 * the violet Wilds Gate archway. Mirrors `ReturnHomeModal` with the hand-drawn
 * fuzzy-charcoal `wilds-portal.png` centerpiece and keeps the left pane clean.
 * @param props - Gameplay state and cancel/confirm callbacks
 * @returns Accessible confirmation dialog
 */
export function EnterWildsModal({
  gameplay,
  onCancel,
  onConfirm,
}: EnterWildsModalProps) {
  const haul = summarizeBackpackHaul(getBackpackState(gameplay));

  return (
    <div className={styles.backdrop}>
      <button
        aria-label="Stay in Haven Town"
        className={styles.dismiss}
        onClick={onCancel}
        tabIndex={-1}
        type="button"
      />
      <div
        aria-label="Enter the Wilds"
        aria-modal="true"
        className={styles.modal}
        role="dialog"
      >
        <aside className={styles.leftPane}>
          <div className={styles.stageFigureWrap}>
            <div className={styles.stageSprite}>
              <Image
                alt="Wilds Gate Portal"
                className={styles.archSvg}
                height={210}
                src="/the-wanderers/ui/wilds-portal.png?v=2"
                unoptimized={true}
                width={210}
              />
            </div>
            <div aria-hidden="true" className={styles.stageFloorPad} />
          </div>
        </aside>

        <div className={styles.rightPane}>
          <div className={styles.topBar}>
            <h3>Enter the Wilds?</h3>
            <button
              aria-label="Stay in Haven Town"
              className={styles.closeBtn}
              onClick={onCancel}
              type="button"
            >
              <X aria-hidden="true" size={18} />
            </button>
          </div>

          <div className={styles.scrollBody}>
            <div className={styles.emptyHaul}>
              <Sparkles aria-hidden="true" size={20} />
              <div>
                <strong>Ready to head out?</strong>
                <span>
                  {haul.itemCount > 0
                    ? `You are carrying ${haul.itemCount} ${haul.itemCount === 1 ? "item" : "items"} in your Pack (~${haul.totalValue}g). You can stash them in the Haven Chest first or head straight in.`
                    : "Explore the Wilds, battle bosses, collect loot, and return through the Haven Portal whenever you're ready."}
                </span>
              </div>
            </div>
          </div>

          <div className={styles.actions}>
            <button
              className={styles.chunkySecondaryBtn}
              onClick={onCancel}
              type="button"
            >
              Stay in Town
            </button>
            <button
              className={styles.chunkyPrimaryBtn}
              onClick={onConfirm}
              type="button"
            >
              <Compass aria-hidden="true" size={16} />
              Enter the Wilds
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
