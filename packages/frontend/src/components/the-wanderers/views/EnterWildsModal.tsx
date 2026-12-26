/** @jsxRuntime automatic */
/** @jsxImportSource react */
"use client";

import { X } from "lucide-react";
import Image from "next/image";
import type { GameplayState } from "../logic/gameplayTypes";
import styles from "./EnterWildsModal.module.scss";

export interface EnterWildsCoopVoteState {
  /** Whether the local player has currently voted to enter the Tower. */
  hasLocalVoted: boolean;
  /** Number of connected players who currently agree. */
  readyCount: number;
  /** Total connected players in the co-op room. */
  totalCount: number;
  /** Display names of players who currently voted yes. */
  voterNames: string[];
}

interface EnterWildsModalProps {
  /** Optional co-op unanimous vote state when entering from a multiplayer room. */
  coopVote?: EnterWildsCoopVoteState;
  /** Current gameplay state (kept on props contract for callers). */
  gameplay: GameplayState;
  /** Dismisses the modal and stays in Haven Town. */
  onCancel: () => void;
  /** Optional callback to withdraw an active co-op Tower vote. */
  onCancelVote?: () => void;
  /** Commits departure (solo) or casts an `"enter"` vote (co-op). */
  onConfirm: () => void;
}

/**
 * Resolves the label and typography mode shown inside the Tower portal plaque.
 * @param coopVote - Optional multiplayer room vote state
 * @returns Button label string and whether to render compact UI sans-serif copy
 */
function resolvePlaqueCopy(coopVote?: EnterWildsCoopVoteState): {
  compact: boolean;
  label: string;
} {
  if (!coopVote || coopVote.totalCount <= 1) {
    return { compact: false, label: "Enter the Tower" };
  }
  if (coopVote.hasLocalVoted) {
    return {
      compact: true,
      label: `Ready (${coopVote.readyCount}/${coopVote.totalCount}) · Waiting…`,
    };
  }
  if (coopVote.readyCount > 0) {
    return {
      compact: true,
      label: `Agree & Enter (${coopVote.readyCount}/${coopVote.totalCount})`,
    };
  }
  return {
    compact: true,
    label: `Vote to Enter (${coopVote.readyCount}/${coopVote.totalCount})`,
  };
}

/**
 * Renders a tiny 4-point storybook sparkle star SVG.
 * @param props - CSS class controlling size, tint, and twinkle delay
 * @returns Decorative SVG sparkle
 */
function SparkleMote({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="currentColor"
      viewBox="0 0 24 24"
    >
      <path d="M12 1.5C12.9 7.4 16.6 11.1 22.5 12C16.6 12.9 12.9 16.6 12 22.5C11.1 16.6 7.4 12.9 1.5 12C7.4 11.1 11.1 7.4 12 1.5Z" />
    </svg>
  );
}

/**
 * Storybook confirmation dialog for stepping from Haven Town into the Tower:
 * colossal Tower spire against the twilight-to-village backdrop on the left,
 * and a softly painted twilight parchment panel on the right featuring a
 * hand-drawn carved-stone and swirling-amethyst portal plaque button.
 * @param props - Cancel/confirm callbacks and optional co-op vote status
 * @returns Accessible confirmation dialog
 */
export function EnterWildsModal({
  coopVote,
  onCancel,
  onCancelVote,
  onConfirm,
}: EnterWildsModalProps) {
  const isMultiPlayerVote = Boolean(coopVote && coopVote.totalCount > 1);
  const { compact, label } = resolvePlaqueCopy(coopVote);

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
        aria-labelledby="wanderers-enter-tower-title"
        aria-modal="true"
        className={styles.modal}
        role="dialog"
      >
        <aside className={styles.leftPane}>
          <div className={styles.spireStage}>
            <div aria-hidden="true" className={styles.spirePortalGlow} />
            <Image
              alt="Tri Elemental Tower"
              className={styles.spireImg}
              height={960}
              src="/the-wanderers/ui/tower-tri-elemental.webp?v=1"
              unoptimized={true}
              width={397}
            />
            <div aria-hidden="true" className={styles.spirePad} />
          </div>
        </aside>

        <div className={styles.rightPane}>
          <button
            aria-label="Stay in Haven Town"
            className={styles.closeBtn}
            onClick={onCancel}
            type="button"
          >
            <X aria-hidden="true" size={18} />
          </button>

          <span className={styles.eyebrowPill}>Tower Gate</span>
          <h2 className={styles.title} id="wanderers-enter-tower-title">
            Tri Elemental Tower
          </h2>

          {isMultiPlayerVote && coopVote ? (
            <p className={styles.voteStatus}>
              All {coopVote.totalCount} party members must agree to enter the
              Tower together.
              {coopVote.voterNames.length > 0 ? (
                <span className={styles.voteNames}>
                  Ready: {coopVote.voterNames.join(", ")}
                </span>
              ) : null}
            </p>
          ) : (
            <p className={styles.subtitle}>
              The runes glow warm and the gate stands open.
              <br />
              Step inside to begin your climb.
            </p>
          )}

          <div className={styles.plaqueWrap}>
            <div aria-hidden="true" className={styles.plaqueAura} />
            <SparkleMote className={styles.moteLeft} />
            <SparkleMote className={styles.moteTop} />
            <SparkleMote className={styles.moteRight} />

            <button
              className={styles.plaqueBtn}
              disabled={Boolean(isMultiPlayerVote && coopVote?.hasLocalVoted)}
              onClick={onConfirm}
              type="button"
            >
              {/* biome-ignore lint/performance/noImgElement: crisp pre-cropped transparent UI plaque button art */}
              <img
                alt=""
                aria-hidden="true"
                className={styles.plaqueImg}
                height={355}
                src="/the-wanderers/ui/tower-enter-plaque.webp?v=1"
                width={880}
              />
              <span aria-hidden="true" className={styles.plaqueSheen} />
              <span className={styles.plaqueLabel} data-compact={compact}>
                {label}
              </span>
            </button>
          </div>

          {isMultiPlayerVote && coopVote?.hasLocalVoted && onCancelVote ? (
            <button
              className={styles.cancelVoteBtn}
              onClick={onCancelVote}
              type="button"
            >
              Cancel My Vote
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
