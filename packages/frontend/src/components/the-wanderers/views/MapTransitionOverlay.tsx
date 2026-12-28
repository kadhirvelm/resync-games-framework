"use client";

import styles from "./MapTransitionOverlay.module.scss";

interface MapTransitionOverlayProps {
  /** Destination map name shown in display serif typography. */
  destinationLabel: string;
  /** Short travel label shown in the dark-ink eyebrow pill. */
  eyebrow: string;
  /** Optional live loading status line (e.g. "Loading terrain & creatures…"). */
  stageText?: string;
  /** Flavor copy displayed under the destination heading. */
  subtitle: string;
  /** Whether the loading curtain is faded in (`true`) or fading out (`false`). */
  visible: boolean;
}

/**
 * Cozy storybook fade/loading overlay displayed when walking out of a town or
 * road exit threshold into the next map (Haven Town ↔ Whispering Meadow ↔ Bramblewick).
 * Pauses simulation while destination assets and initial terrain chunks settle.
 * @param props - Transition destination labels, live stage text, and fade visibility
 * @returns Fullscreen transition overlay
 */
export function MapTransitionOverlay({
  destinationLabel,
  eyebrow,
  stageText,
  subtitle,
  visible,
}: MapTransitionOverlayProps) {
  return (
    <div
      aria-live="polite"
      className={`${styles.overlay} ${visible ? styles.visible : ""}`}
      role="status"
    >
      <div className={styles.card}>
        <span className={styles.eyebrow}>{eyebrow}</span>
        <h2 className={styles.title}>{destinationLabel}</h2>
        <p className={styles.subtitle}>{stageText ?? subtitle}</p>
        <div aria-hidden="true" className={styles.footsteps}>
          <span className={styles.dot} />
          <span className={styles.dot} />
          <span className={styles.dot} />
        </div>
      </div>
    </div>
  );
}
