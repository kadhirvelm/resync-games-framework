"use client";

import {
  ArrowLeft,
  Backpack,
  Coins,
  Play,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { getHeroPortraitForEvolution } from "../data/heroVisualSet";
import {
  formatSaveSlotUpdatedAt,
  type WanderersSaveSlotId,
  type WanderersSaveSlotSummary,
} from "../logic/saveSlots";
import { formatTowerRegionLabel } from "../logic/worldMap";
import styles from "./TitleScreen.module.scss";

/** One rendered slot entry on the title screen save picker. */
export interface TitleScreenSlotEntry {
  slotId: WanderersSaveSlotId;
  slotNumber: number;
  summary: WanderersSaveSlotSummary | null;
}

/** Props for the Wanderers main title screen & save-slot selector. */
interface TitleScreenProps {
  /** Called when the player deletes a populated save slot. */
  onDeleteSlot: (slotId: WanderersSaveSlotId) => void;
  /** Called when the player selects an empty or populated save slot to play. */
  onSelectSlot: (slotId: WanderersSaveSlotId) => void;
  /** All 3 save slots in display order. */
  slots: readonly TitleScreenSlotEntry[];
}

/**
 * Full-screen storybook title screen using the Wanderers cover illustration,
 * allowing players to choose between 3 isolated save slots before entering play.
 * @param props - Save slot summaries and selection/deletion callbacks
 * @returns Title screen overlay
 */
export function TitleScreen({
  onDeleteSlot,
  onSelectSlot,
  slots,
}: TitleScreenProps) {
  const [confirmDeleteId, setConfirmDeleteId] =
    useState<WanderersSaveSlotId | null>(null);

  const preferredSlotId = (() => {
    let best: WanderersSaveSlotId | null = null;
    let bestTime = -1;
    for (const entry of slots) {
      if (!entry.summary) continue;
      const t = Date.parse(entry.summary.updatedAt);
      const score = Number.isFinite(t) ? t : 0;
      if (score >= bestTime) {
        bestTime = score;
        best = entry.slotId;
      }
    }
    return best ?? slots[0]?.slotId ?? null;
  })();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (confirmDeleteId !== null) {
        if (event.key === "Escape") {
          event.preventDefault();
          setConfirmDeleteId(null);
        }
        return;
      }
      if (event.key !== "Enter" || !preferredSlotId) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("button, a, input, select, textarea")) return;
      event.preventDefault();
      onSelectSlot(preferredSlotId);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [confirmDeleteId, onSelectSlot, preferredSlotId]);

  return (
    <section aria-label="The Wanderers main menu" className={styles.screen}>
      <div aria-hidden="true" className={styles.backdrop} />
      <div aria-hidden="true" className={styles.scrim} />

      <div className={styles.leftColumn}>
        <Link className={styles.libraryLink} href="/">
          <ArrowLeft aria-hidden="true" size={14} strokeWidth={2.6} />
          All games
        </Link>

        <h1 className={styles.title}>The Wanderers</h1>

        <div className={styles.slotsStack}>
          {slots.map(({ slotId, slotNumber, summary }) => {
            if (!summary) {
              return (
                <article
                  className={`${styles.slotCard} ${styles.slotCardEmpty}`}
                  key={slotId}
                >
                  <div className={styles.slotTop}>
                    <div
                      aria-hidden="true"
                      className={`${styles.portraitBadge} ${styles.portraitEmpty}`}
                    >
                      <Sparkles size={18} strokeWidth={2.2} />
                    </div>
                    <div className={styles.slotMeta}>
                      <span className={styles.slotName}>Slot {slotNumber}</span>
                      <span className={styles.slotRegion}>Empty</span>
                    </div>
                  </div>

                  <div className={styles.slotActions}>
                    <button
                      className={styles.playBtn}
                      onClick={() => onSelectSlot(slotId)}
                      type="button"
                    >
                      <Plus aria-hidden="true" size={14} strokeWidth={2.8} />
                      New Game
                    </button>
                  </div>
                </article>
              );
            }

            const portraitSrc = getHeroPortraitForEvolution(
              summary.affinityPath,
              summary.evolutionFormId,
            );
            const locationLabel =
              summary.currentZone === "wilds"
                ? formatTowerRegionLabel(summary.regionName)
                : "Haven Town Square";
            const isConfirming = confirmDeleteId === slotId;

            return (
              <article className={styles.slotCard} key={slotId}>
                <div className={styles.slotTop}>
                  <div className={styles.portraitBadge}>
                    <img alt="" src={portraitSrc} />
                  </div>
                  <div className={styles.slotMeta}>
                    <div className={styles.slotTitleRow}>
                      <span className={styles.slotName}>Slot {slotNumber}</span>
                      <span className={styles.slotTime}>
                        {formatSaveSlotUpdatedAt(summary.updatedAt)}
                      </span>
                    </div>
                    <span className={styles.slotRegion}>{locationLabel}</span>
                    <div className={styles.chipsRow}>
                      <span
                        className={`${styles.statChip} ${styles.statChipDark}`}
                      >
                        Lv. {summary.level}
                      </span>
                      <span className={styles.statChip}>
                        <Coins aria-hidden="true" size={10} />
                        {summary.coins}
                      </span>
                      <span className={styles.statChip}>
                        <Backpack aria-hidden="true" size={10} />
                        {summary.packItemCount}
                      </span>
                    </div>
                  </div>
                </div>

                <div className={styles.slotActions}>
                  {isConfirming ? (
                    <div className={styles.confirmRow}>
                      <button
                        className={styles.confirmDeleteBtn}
                        onClick={() => {
                          setConfirmDeleteId(null);
                          onDeleteSlot(slotId);
                        }}
                        type="button"
                      >
                        Delete Slot {slotNumber}
                      </button>
                      <button
                        className={styles.cancelDeleteBtn}
                        onClick={() => setConfirmDeleteId(null)}
                        type="button"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <>
                      <button
                        className={styles.playBtn}
                        onClick={() => onSelectSlot(slotId)}
                        type="button"
                      >
                        <Play
                          aria-hidden="true"
                          fill="currentColor"
                          size={12}
                        />
                        Continue
                      </button>
                      <button
                        aria-label={`Delete Slot ${slotNumber}`}
                        className={styles.deleteBtn}
                        onClick={() => setConfirmDeleteId(slotId)}
                        title={`Delete Slot ${slotNumber}`}
                        type="button"
                      >
                        <Trash2 aria-hidden="true" size={14} />
                      </button>
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
