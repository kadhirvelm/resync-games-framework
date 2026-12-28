"use client";

import {
  ChevronLeft,
  ChevronRight,
  Flame,
  Leaf,
  Snowflake,
  Sparkles,
} from "lucide-react";
import { type CSSProperties, useCallback, useEffect, useState } from "react";
import {
  SUMMIT_LOOKOUT_SLIDES,
  SUMMIT_TRI_RELIC_ITEMS,
} from "../logic/summitLookout";
import styles from "./SummitLookoutCutscene.module.scss";

interface SummitLookoutCutsceneProps {
  /** True when replaying the vista from the Summit Sanctuary lookout station. */
  isReplay?: boolean;
  onClose: () => void;
}

/**
 * Renders the matching Lucide emblem for one of the 3 Tower Spirit elemental crests.
 */
function CrestElementIcon({
  color,
  elementLabel,
}: {
  color: string;
  elementLabel: string;
}) {
  if (elementLabel === "Fire") {
    return <Flame aria-hidden="true" color={color} size={22} />;
  }
  if (elementLabel === "Frost") {
    return <Snowflake aria-hidden="true" color={color} size={22} />;
  }
  return <Leaf aria-hidden="true" color={color} size={22} />;
}

/**
 * Illustrated 4-beat storybook cutscene played the very first time a player
 * defeats Astral Archon and ascends to the top of the Tower: reveals distant
 * towers across the world, introduces the Tower Spirit, and presents the 3
 * permanently unlocked elemental Sanctum relics (Earth, Fire, Frost).
 * @param props - Replay flag and completion callback
 * @returns Fullscreen cutscene overlay
 */
export function SummitLookoutCutscene({
  isReplay = false,
  onClose,
}: SummitLookoutCutsceneProps) {
  const [slideIndex, setSlideIndex] = useState(0);
  const totalSlides = SUMMIT_LOOKOUT_SLIDES.length;
  const activeSlide =
    SUMMIT_LOOKOUT_SLIDES[slideIndex] ?? SUMMIT_LOOKOUT_SLIDES[0];
  const isLastSlide = slideIndex >= totalSlides - 1;

  const handleNext = useCallback(() => {
    if (isLastSlide) {
      onClose();
      return;
    }
    setSlideIndex((idx) => Math.min(SUMMIT_LOOKOUT_SLIDES.length - 1, idx + 1));
  }, [isLastSlide, onClose]);

  const handleBack = useCallback(() => {
    setSlideIndex((idx) => Math.max(0, idx - 1));
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (
        event.key === "ArrowRight" ||
        event.key === "Enter" ||
        event.key === " "
      ) {
        event.preventDefault();
        handleNext();
        return;
      }
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        handleBack();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleBack, handleNext, onClose]);

  if (!activeSlide) return null;

  return (
    <div
      aria-label="Tower Summit Lookout"
      aria-modal="true"
      className={styles.overlay}
      role="dialog"
    >
      <div className={styles.frame}>
        <div className={styles.imageStage}>
          {/* biome-ignore lint/performance/noImgElement: static widescreen storybook cutscene illustration */}
          <img
            alt={activeSlide.alt}
            className={styles.sceneImg}
            key={activeSlide.id}
            src={activeSlide.imageSrc}
          />
          <div className={styles.vignette} />
          <div className={styles.topBar}>
            <span className={styles.eyebrow}>
              <Sparkles aria-hidden="true" size={12} />
              {isReplay && slideIndex === 0
                ? "Summit Vista · Replay"
                : activeSlide.eyebrow}
            </span>
            <button className={styles.skipBtn} onClick={onClose} type="button">
              {isLastSlide ? "Close" : "Skip"}
            </button>
          </div>
        </div>

        <div className={styles.caption}>
          <h2 className={styles.title}>{activeSlide.title}</h2>
          <p className={styles.body}>{activeSlide.body}</p>

          {activeSlide.showRewards ? (
            <div className={styles.rewardsRow}>
              {SUMMIT_TRI_RELIC_ITEMS.map((relic) => (
                <div
                  className={styles.rewardCard}
                  key={relic.id}
                  style={
                    {
                      "--crest-bg": `${relic.color}24`,
                      "--crest-color": relic.color,
                    } as CSSProperties
                  }
                >
                  <div className={styles.rewardOrb}>
                    <CrestElementIcon
                      color={relic.color}
                      elementLabel={relic.elementLabel}
                    />
                  </div>
                  <div className={styles.rewardInfo}>
                    <span className={styles.rewardElement}>
                      {relic.elementLabel} · Sanctum Relic
                    </span>
                    <span className={styles.rewardName}>{relic.name}</span>
                    <span className={styles.rewardStat}>{relic.shortTag}</span>
                  </div>
                </div>
              ))}
            </div>
          ) : null}
        </div>

        <footer className={styles.footer}>
          <fieldset
            aria-label="Cutscene progress"
            className={styles.dots}
            style={{ border: "none", margin: 0, padding: 0 }}
          >
            {SUMMIT_LOOKOUT_SLIDES.map((slide, idx) => (
              <button
                aria-current={idx === slideIndex ? "step" : undefined}
                aria-label={`Scene ${idx + 1}: ${slide.title}`}
                className={`${styles.dot} ${idx === slideIndex ? styles.dotActive : ""}`}
                key={slide.id}
                onClick={() => setSlideIndex(idx)}
                type="button"
              />
            ))}
          </fieldset>

          <div className={styles.navActions}>
            <button
              className={styles.secondaryBtn}
              disabled={slideIndex === 0}
              onClick={handleBack}
              type="button"
            >
              <ChevronLeft aria-hidden="true" size={16} />
              Back
            </button>
            <button
              className={styles.primaryBtn}
              onClick={handleNext}
              type="button"
            >
              {isLastSlide
                ? isReplay
                  ? "Finish Vista"
                  : "Claim Blessings"
                : "Continue"}
              <ChevronRight aria-hidden="true" size={16} />
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
