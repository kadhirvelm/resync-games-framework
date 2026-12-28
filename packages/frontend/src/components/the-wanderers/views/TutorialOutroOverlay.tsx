"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { THE_WANDERERS_HERO_PORTRAIT_SRC } from "../data/heroVisualSet";
import styles from "./TutorialIntroOverlay.module.scss";

// Leave a beat of silence on either side of the transmission.
const TRANSMISSION = [
  { at: 550, text: "Hello, little Wanderer." },
  { at: 2800, text: "" },
  { at: 3250, text: "Escape." },
  { at: 5250, text: "" },
];
const ENTER_TOWN_MS = 5700;

/** Props for the farewell welcome dialog shown right before exiting the tutorial. */
interface TutorialOutroOverlayProps {
  /** Called when the player steps out of the cave into Haven Town. */
  onContinue: () => void;
}

/**
 * Storybook closing welcome overlay shown as the player crosses the tutorial's
 * Haven Waystone exit portal, right before emerging from the Awakening Cave.
 * @param props - Continue callback entering Haven Town
 * @returns Full-screen welcome overlay
 */
export function TutorialOutroOverlay({
  onContinue,
}: TutorialOutroOverlayProps) {
  const [interrupted, setInterrupted] = useState(false);
  const [message, setMessage] = useState("");
  const enterTown = useEffectEvent(onContinue);

  useEffect(() => {
    if (!interrupted) return;
    const timers = TRANSMISSION.map(({ at, text }) =>
      window.setTimeout(() => setMessage(text), at),
    );
    timers.push(window.setTimeout(() => enterTown(), ENTER_TOWN_MS));
    return () => {
      for (const timer of timers) window.clearTimeout(timer);
    };
  }, [interrupted]);

  useEffect(() => {
    /** Keep outro input out of the pause menu and Journal shortcuts. */
    const onKeyDown = (event: KeyboardEvent) => {
      event.stopPropagation();
      if (!["Enter", " ", "Escape"].includes(event.key)) return;
      event.preventDefault();
      if (event.repeat) return;
      if (interrupted) enterTown();
      else setInterrupted(true);
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [interrupted]);

  if (interrupted) {
    return (
      <div
        aria-label="Unknown voice"
        aria-modal="true"
        className={styles.interruption}
        role="dialog"
      >
        <span aria-atomic="true" aria-live="assertive">
          {message && (
            <span className={styles.transmission} key={message}>
              {message}
            </span>
          )}
        </span>
        <button
          aria-label="Skip message"
          className={styles.skipMessage}
          onClick={onContinue}
          type="button"
        />
      </div>
    );
  }

  return (
    <div
      aria-label="Welcome to The Wanderers"
      className={styles.overlay}
      data-beat="2"
      role="dialog"
    >
      <div className={styles.stage}>
        <div aria-hidden="true" className={styles.heroHalo}>
          {/* biome-ignore lint/performance/noImgElement: static hand-drawn hero portrait under public/the-wanderers/hero/ */}
          <img
            alt=""
            className={styles.heroSilhouette}
            src={THE_WANDERERS_HERO_PORTRAIT_SRC}
          />
        </div>

        <h2 className={styles.line} style={{ minHeight: "auto" }}>
          Welcome to the world of The Wanderers.
        </h2>

        <p
          style={{
            color: "rgba(255, 250, 240, 0.88)",
            fontFamily: "var(--font-inter), Inter, sans-serif",
            fontSize: "15.5px",
            lineHeight: 1.65,
            margin: 0,
            maxWidth: "500px",
          }}
        >
          There&apos;s a whole world to explore — dozens of weapons, endless
          combinations, evolutions, towns, and towers waiting ahead.
        </p>

        <button
          className={styles.promptBtn}
          onClick={() => setInterrupted(true)}
          type="button"
        >
          Step into Haven Town
        </button>
      </div>
    </div>
  );
}
