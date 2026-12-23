"use client";

import { ArrowDownToLine } from "lucide-react";
import styles from "./DropIconButton.module.scss";

interface DropIconButtonProps {
  /** Accessible button label describing what will be dropped. */
  ariaLabel: string;
  /** Optional class name for layout placement (e.g. `margin-left: auto`). */
  className?: string;
  /** Disables dropping when a prerequisite/rule blocks removal. */
  disabled?: boolean;
  /** Invoked when the player clicks to drop the item onto the ground. */
  onClick: () => void;
  /** Short message revealed in the delayed hover/focus tooltip. */
  tooltip?: string;
}

/**
 * Compact icon-only drop control with a delayed hover/focus tooltip matching
 * the Wanderers Storybook UI palette.
 * @param props - Accessibility label, disabled state, tooltip text, and click handler
 * @returns Icon button that drops an item, gem, relic, or passive onto the ground
 */
export function DropIconButton({
  ariaLabel,
  className,
  disabled = false,
  onClick,
  tooltip = "Drop on ground",
}: DropIconButtonProps) {
  return (
    <button
      aria-label={ariaLabel}
      className={
        className ? `${styles.dropIconBtn} ${className}` : styles.dropIconBtn
      }
      data-tooltip={tooltip}
      disabled={disabled}
      onClick={onClick}
      type="button"
    >
      <ArrowDownToLine aria-hidden="true" size={14} strokeWidth={2.2} />
    </button>
  );
}
