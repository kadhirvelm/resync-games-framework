"use client";

import {
  Crosshair,
  Droplets,
  Flame,
  FlaskConical,
  HeartPulse,
  HelpCircle,
  Shield,
  ShieldAlert,
  Snowflake,
  Sparkles,
  Swords,
  Zap,
} from "lucide-react";
import Image from "next/image";
import { SWIFT_WIND_VFX_SRC } from "../data/swiftVisualSet";
import {
  type StatusBadge,
  type StatusGlyphKind,
  statusDurationRatio,
} from "../logic/statusIndicators";
import styles from "../TheWanderersExperience.module.scss";

interface StatusBadgeTrayProps {
  /** Accessible region label (e.g. `"Active player buffs"` or `"Boss status effects"`). */
  ariaLabel: string;
  /** Priority-sorted active status badges to render. */
  badges: readonly StatusBadge[];
  /** Compact variant used underneath the Boss HP bar. */
  compact?: boolean;
}

/**
 * Renders the distinct Lucide icon matching one status glyph so icons remain
 * instantly recognizable alongside color and duration rings.
 */
function StatusIcon({
  color,
  glyph,
  size,
}: {
  color: string;
  glyph: StatusGlyphKind;
  size: number;
}) {
  const props = { "aria-hidden": true as const, color, size, strokeWidth: 2.4 };
  if (glyph === "burn") return <Flame {...props} />;
  if (glyph === "chill") return <Snowflake {...props} />;
  if (glyph === "bleed") return <Droplets {...props} />;
  if (glyph === "poison") return <FlaskConical {...props} />;
  if (glyph === "confusion") return <HelpCircle {...props} />;
  if (glyph === "stun") return <Zap {...props} />;
  if (glyph === "mark") return <Crosshair {...props} />;
  if (glyph === "barrier") return <Shield {...props} />;
  if (glyph === "fortify") return <ShieldAlert {...props} />;
  if (glyph === "parry") return <Swords {...props} />;
  if (glyph === "regen") return <HeartPulse {...props} />;
  if (glyph === "swift") {
    return (
      <Image
        alt=""
        aria-hidden="true"
        className={styles.statusDialImg}
        height={20}
        src={SWIFT_WIND_VFX_SRC}
        unoptimized={true}
        width={20}
      />
    );
  }
  return <Sparkles {...props} />;
}

/**
 * Compact HUD status tray displaying active buffs, debuffs, or stacked marks
 * with distinct icons, radial duration sweeps, stack counts, and tooltips.
 * @param props - Tray label, active badges, and optional compact flag
 */
export function StatusBadgeTray({
  ariaLabel,
  badges,
  compact = false,
}: StatusBadgeTrayProps) {
  if (badges.length === 0) return null;

  return (
    <section
      aria-label={ariaLabel}
      className={compact ? styles.bossStatusRow : styles.playerStatusTray}
    >
      {badges.map((badge) => {
        const pct = Math.round(statusDurationRatio(badge) * 100);
        const expiring = badge.remainingSeconds < 0.7;
        const atMaxStacks =
          badge.stacks !== undefined &&
          badge.maxStacks !== undefined &&
          badge.stacks >= badge.maxStacks;
        const timeLabel = `${badge.remainingSeconds.toFixed(1)}s`;
        const showTimerPill = !compact && badge.remainingSeconds > 0;
        const metaText =
          badge.stacks !== undefined
            ? `×${badge.stacks}`
            : (badge.valueText ?? (showTimerPill ? null : timeLabel));

        return (
          <div
            className={styles.statusChip}
            data-category={badge.category}
            data-expiring={expiring ? "true" : undefined}
            data-max-stacks={atMaxStacks ? "true" : undefined}
            key={badge.id}
            title={`${badge.label} (${timeLabel}): ${badge.description}`}
          >
            <span
              className={styles.statusDial}
              style={{
                background: `conic-gradient(${badge.accentColor} ${pct}%, #d8d2c6 ${pct}% 100%)`,
              }}
            >
              <span
                className={styles.statusDialInner}
                style={{ backgroundColor: badge.bgColor }}
              >
                <StatusIcon
                  color={badge.accentColor}
                  glyph={badge.glyph}
                  size={compact ? 11 : 14}
                />
              </span>
            </span>
            <span className={styles.statusChipLabel}>{badge.label}</span>
            {metaText ? (
              <span className={styles.statusChipValue}>{metaText}</span>
            ) : null}
            {showTimerPill ? (
              <span className={styles.statusTimerPill}>{timeLabel}</span>
            ) : null}
          </div>
        );
      })}
    </section>
  );
}
