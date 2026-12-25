/** @jsxRuntime automatic */
/** @jsxImportSource react */
"use client";

import { Compass, X } from "lucide-react";
import Image from "next/image";
import type { GameplayState } from "../logic/gameplayTypes";
import styles from "./ReturnHomeModal.module.scss";

interface EnterWildsModalProps {
  /** Current gameplay state (kept on props contract for callers). */
  gameplay: GameplayState;
  /** Dismisses the modal and stays in Haven Town. */
  onCancel: () => void;
  /** Commits departure and enters the Tower. */
  onConfirm: () => void;
}

/**
 * Minimal confirmation dialog for stepping from Haven Town into the Tower:
 * colossal Tower spire against the sky-to-cosmos backdrop on the left, close
 * button and one large tactile "Enter the Tower" button on the right.
 * @param props - Cancel/confirm callbacks
 * @returns Accessible confirmation dialog
 */
export function EnterWildsModal({ onCancel, onConfirm }: EnterWildsModalProps) {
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
        aria-label="Enter the Tower"
        aria-modal="true"
        className={styles.modal}
        role="dialog"
      >
        <aside className={styles.towerLeftPane}>
          <div className={styles.towerSpireStage}>
            <Image
              alt="Colossal Endless Tower Spire"
              className={styles.towerSpireImg}
              height={460}
              src="/the-wanderers/ui/tower-portal.png?v=2"
              unoptimized={true}
              width={254}
            />
            <div aria-hidden="true" className={styles.towerSpirePad} />
          </div>
        </aside>

        <div className={styles.towerRightPane}>
          <button
            aria-label="Stay in Haven Town"
            className={`${styles.closeBtn} ${styles.towerCloseBtn}`}
            onClick={onCancel}
            type="button"
          >
            <X aria-hidden="true" size={18} />
          </button>

          <button
            className={styles.towerEnterBtn}
            onClick={onConfirm}
            type="button"
          >
            <Compass aria-hidden="true" size={24} strokeWidth={2.4} />
            Enter the Tower
          </button>
        </div>
      </div>
    </div>
  );
}
