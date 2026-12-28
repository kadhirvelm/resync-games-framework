"use client";

import { useCallback, useEffect, useState } from "react";
import { THE_WANDERERS_HERO_PORTRAIT_SRC } from "../data/heroVisualSet";
import styles from "./TutorialIntroOverlay.module.scss";

const INTRO_BEATS = [
  "Somewhere in the dark, a stone falls.",
  "Then another. A little light stirs beside you.",
  "You remember the light. Not your name.",
] as const;

/** Props for the darkness wake-up cutscene at the start of a new game. */
interface TutorialIntroOverlayProps {
  /** Called when the cutscene finishes or is skipped. */
  onComplete: () => void;
}

/**
 * Short 3-beat darkness wake-up cutscene leading seamlessly into the Awakening
 * Sanctuary tutorial. Click, Space, or Enter advances; Skip exits immediately.
 * @param props - Completion callback
 * @returns Full-screen wake-up cutscene overlay
 */
export function TutorialIntroOverlay({
  onComplete,
}: TutorialIntroOverlayProps) {
  const [beat, setBeat] = useState(0);

  const handleAdvance = useCallback(() => {
    if (beat === INTRO_BEATS.length - 1) onComplete();
    else setBeat(beat + 1);
  }, [beat, onComplete]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || document.querySelector("dialog[open]")) return;
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        handleAdvance();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleAdvance]);

  const isLast = beat >= INTRO_BEATS.length - 1;

  return (
    <div
      aria-label="Awakening cutscene"
      className={styles.overlay}
      data-beat={beat}
      role="dialog"
    >
      <button className={styles.skipBtn} onClick={onComplete} type="button">
        Skip intro
      </button>

      <div className={styles.stage}>
        <div aria-hidden="true" className={styles.heroHalo}>
          <img
            alt=""
            className={styles.heroSilhouette}
            src={THE_WANDERERS_HERO_PORTRAIT_SRC}
          />
        </div>

        <p className={styles.line}>{INTRO_BEATS[beat]}</p>

        <button
          className={styles.promptBtn}
          onClick={handleAdvance}
          type="button"
        >
          {isLast ? "Wake up" : "Continue"}
        </button>

        <div aria-hidden="true" className={styles.dots}>
          {INTRO_BEATS.map((line, idx) => (
            <span
              className={`${styles.dot} ${idx === beat ? styles.dotActive : ""}`}
              key={line}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
