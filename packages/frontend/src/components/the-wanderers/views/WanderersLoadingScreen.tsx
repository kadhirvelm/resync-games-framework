/** @jsxRuntime automatic */
/** @jsxImportSource react */
"use client";

import type { CSSProperties } from "react";
import {
  getStartupProgressPercent,
  STARTUP_LOCATING_ACCENT,
  type StartupLoadState,
} from "../logic/refreshLoader";
import styles from "./WanderersLoadingScreen.module.scss";

interface WanderersLoadingScreenProps {
  assetProgress: number;
  /** Hero portrait URL (defaults to the base Egg Hero or confirmed evolution portrait). */
  heroPortraitSrc: string;
  /** Current startup loading state machine snapshot. */
  state: StartupLoadState;
}

type LoaderAccentStyle = CSSProperties & {
  "--loader-accent"?: string;
};

/**
 * Compact storybook loading curtain shown on initial mount / browser refresh.
 * First confirms where the Wanderer is (solo progression or co-op party),
 * then displays the confirmed destination while the world and HUD settle
 * underneath, and fades out smoothly so refresh never feels jumpy.
 * @param props - Active hero portrait and startup loading state
 * @returns Fullscreen loading overlay, or `null` once ready
 */
export function WanderersLoadingScreen({
  assetProgress,
  heroPortraitSrc,
  state,
}: WanderersLoadingScreenProps) {
  if (state.phase === "ready") {
    return null;
  }

  const { destination, phase, rejoiningCoop } = state;
  const accentColor = destination?.accentColor ?? STARTUP_LOCATING_ACCENT;
  const eyebrow =
    destination?.eyebrow ??
    (rejoiningCoop ? "CO-OP EXPEDITION" : "THE WANDERERS");
  const title =
    destination?.title ??
    (rejoiningCoop ? "Finding your party…" : "Locating your Wanderer…");
  const subtitle = destination?.subtitle ?? "Checking where you left off";
  const progressPercent =
    phase === "loading" ? assetProgress : getStartupProgressPercent(phase);
  const locationConfirmed = phase !== "locating";
  const worldLoaded = phase === "revealing";

  const locationStepClass =
    (locationConfirmed ? styles.stepDone : styles.stepActive) ?? "";
  let areaStepClass = "";
  if (worldLoaded) {
    areaStepClass = styles.stepDone ?? "";
  } else if (locationConfirmed) {
    areaStepClass = styles.stepActive ?? "";
  }

  const overlayStyle: LoaderAccentStyle = {
    "--loader-accent": accentColor,
  };

  return (
    <div
      aria-busy={phase !== "revealing"}
      aria-live="polite"
      className={`${styles.overlay} ${phase === "revealing" ? styles.revealing : ""}`}
      role="status"
      style={overlayStyle}
    >
      <div aria-hidden="true" className={styles.paperDots} />
      <div className={styles.stage}>
        <div className={styles.medallionWrap}>
          <div aria-hidden="true" className={styles.orbitRing} />
          <div className={styles.medallion}>
            {/* biome-ignore lint/performance/noImgElement: lightweight storybook portrait inside startup loader */}
            <img
              alt=""
              aria-hidden="true"
              className={styles.heroPortrait}
              src={heroPortraitSrc}
            />
          </div>
        </div>

        <span className={styles.eyebrow}>{eyebrow}</span>
        <h1 className={styles.title}>{title}</h1>
        <p className={styles.subtitle}>{subtitle}</p>

        <div aria-hidden="true" className={styles.progressTrack}>
          <div
            className={styles.progressFill}
            style={{ width: `${progressPercent}%` }}
          />
        </div>

        <div aria-hidden="true" className={styles.steps}>
          <span className={`${styles.step} ${locationStepClass}`}>
            <span className={styles.stepDot} />
            Confirming location
          </span>
          <span className={`${styles.step} ${areaStepClass}`}>
            <span className={styles.stepDot} />
            Loading area{phase === "loading" ? ` · ${assetProgress}%` : ""}
          </span>
        </div>
      </div>
    </div>
  );
}
