import type { BossIntroCutsceneState } from "../logic/bossIntroCutscene";
import styles from "./BossIntroCutsceneOverlay.module.scss";

interface BossIntroCutsceneOverlayProps {
  /** Active boss intro cutscene snapshot, or `null` when none is playing. */
  cutscene: BossIntroCutsceneState;
}

/**
 * Full-screen cinematic overlay rendered during a boss's entrance cutscene.
 * Slides in deep-ink letterbox bars, pulses a biome-tinted roar vignette, and
 * slams in the boss's name & subtitle in bold display lettering while keeping
 * the center of the viewport clear so the boss roar animation reads cleanly.
 * @param props - Active cutscene animation state
 * @returns Non-interactive cinematic overlay element
 */
export function BossIntroCutsceneOverlay({
  cutscene,
}: BossIntroCutsceneOverlayProps) {
  const barHeightVh = 10.5 * cutscene.letterboxProgress;
  const lineWidthPct = Math.round(
    Math.min(100, Math.max(12, cutscene.roarShockwaveProgress * 120)),
  );
  const accentStyle = {
    "--boss-accent": cutscene.accentColor,
  } as React.CSSProperties;

  return (
    <div
      aria-live="assertive"
      className={styles.overlay}
      role="status"
      style={accentStyle}
    >
      <div
        className={`${styles.vignette} ${cutscene.isRoaring ? styles.vignetteRoar : ""}`}
      />
      <div
        className={`${styles.letterbox} ${styles.letterboxTop}`}
        style={{ height: `${barHeightVh.toFixed(2)}vh` }}
      />
      <div
        className={`${styles.letterbox} ${styles.letterboxBottom}`}
        style={{ height: `${barHeightVh.toFixed(2)}vh` }}
      />
      <div
        className={styles.titleCard}
        style={
          {
            "--title-scale": cutscene.titleScale.toFixed(3),
            opacity: cutscene.titleOpacity,
          } as React.CSSProperties
        }
      >
        <span className={styles.eyebrow}>{cutscene.subtitle}</span>
        <h2 className={styles.bossName}>{cutscene.name.toUpperCase()}</h2>
        <div
          className={styles.accentRule}
          style={{ width: `${lineWidthPct}%` }}
        />
      </div>
    </div>
  );
}
