"use client";

import { ArrowRight, ChevronDown, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  getAvailableDialogueChoices,
  getDialogueTypewriterConfig,
  type NpcCategory,
  type NpcDialogueChoice,
  type NpcDialogueNode,
  type NpcInstance,
  type NpcInteractionKind,
  type NpcStageTheme,
  type NpcWorldFlags,
  resolveNpcStageTheme,
} from "../logic/npc";
import styles from "./NpcInteractionModal.module.scss";
import { NpcVisualStage } from "./NpcVisualStage";

/**
 * Typewriter reveal hook for NPC dialogue text with category-tuned pacing
 * (rapid reveal for signposts), click/key instant-finish, and reduced-motion
 * support.
 * @param text - Active dialogue text to reveal
 * @param category - NPC category used to pick reveal speed
 * @returns Revealed character count, typing flag, and instant-finish callback
 */
export function useDialogueTypewriter(
  text: string | null,
  category?: NpcCategory,
) {
  const [revealedCount, setRevealedCount] = useState(0);
  const config = useMemo(
    () => getDialogueTypewriterConfig(category),
    [category],
  );

  useEffect(() => {
    if (!text) {
      setRevealedCount(0);
      return;
    }
    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) {
      setRevealedCount(text.length);
      return;
    }
    setRevealedCount(0);
  }, [text]);

  useEffect(() => {
    if (!text || revealedCount >= text.length) return;
    const prevChar = revealedCount > 0 ? (text[revealedCount - 1] ?? "") : "";
    const delay =
      revealedCount === 0
        ? config.initialDelayMs
        : config.stepDelayMs(prevChar);
    const startedAt = performance.now();
    const timer = window.setTimeout(() => {
      const elapsed = Math.max(delay, performance.now() - startedAt);
      const stepScale = Math.max(1, Math.floor(elapsed / Math.max(1, delay)));
      const advance = Math.min(
        config.charsPerStep * stepScale,
        config.charsPerStep * 4,
      );
      setRevealedCount((count) => Math.min(text.length, count + advance));
    }, delay);
    return () => window.clearTimeout(timer);
  }, [config, revealedCount, text]);

  const finishNow = useCallback(() => {
    if (text) setRevealedCount(text.length);
  }, [text]);

  const isTyping = Boolean(text && revealedCount < text.length);
  return { finishNow, isTyping, revealedCount };
}

interface NpcDialogueViewProps {
  dialogueNode: NpcDialogueNode;
  finishNow: () => void;
  isTyping: boolean;
  onSelectChoice: (choice?: NpcDialogueChoice) => void;
  /** Optional `actionTag` whose matching choice button renders in primary gold. */
  primaryActionTag?: string;
  revealedCount: number;
  worldFlags?: NpcWorldFlags;
}

/**
 * Shared Mayor-style typewriter speech bubble + numbered choice buttons with
 * `Space`/`Enter` skip-or-continue and `1–9` keyboard shortcuts.
 * @param props - Active dialogue node, typewriter state, and choice handler
 * @returns Dialogue speech bubble and tactile choice list
 */
export function NpcDialogueView({
  dialogueNode,
  finishNow,
  isTyping,
  onSelectChoice,
  primaryActionTag,
  revealedCount,
  worldFlags,
}: NpcDialogueViewProps) {
  const choices = useMemo(
    () => getAvailableDialogueChoices(dialogueNode, worldFlags),
    [dialogueNode, worldFlags],
  );
  const visibleText = dialogueNode.text.slice(0, revealedCount);
  const hiddenText = dialogueNode.text.slice(revealedCount);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isTextField =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      if (isTextField) return;

      if (event.code === "Space" || event.code === "Enter") {
        event.preventDefault();
        if (isTyping) {
          finishNow();
          return;
        }
        if (choices.length === 0) {
          onSelectChoice(undefined);
          return;
        }
        const soleChoice = choices.length === 1 ? choices[0] : undefined;
        if (soleChoice) {
          onSelectChoice(soleChoice);
        }
        return;
      }

      if (event.code.startsWith("Digit")) {
        const index = Number(event.code.slice(5)) - 1;
        const picked = index >= 0 ? choices[index] : undefined;
        if (picked) {
          event.preventDefault();
          onSelectChoice(picked);
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [choices, finishNow, isTyping, onSelectChoice]);

  return (
    <div className={styles.dialogueLayout}>
      <button
        aria-label={isTyping ? "Finish reading line" : "Dialogue line"}
        className={styles.speechBubble}
        data-typing={isTyping}
        onClick={isTyping ? finishNow : undefined}
        type="button"
      >
        {dialogueNode.speaker ? (
          <span className={styles.speakerTag}>{dialogueNode.speaker}</span>
        ) : null}
        <p className={styles.dialogueText}>
          <span>{visibleText}</span>
          {hiddenText ? (
            <span aria-hidden="true" className={styles.ghostText}>
              {hiddenText}
            </span>
          ) : null}
        </p>
        <span aria-hidden="true" className={styles.bubbleCue}>
          {isTyping ? (
            "Click or Space to skip"
          ) : (
            <ChevronDown className={styles.continueChevron} size={16} />
          )}
        </span>
      </button>

      <div className={styles.choiceList}>
        {choices.length > 0 ? (
          choices.map((choice, idx) => {
            const isPrimary = Boolean(
              primaryActionTag && choice.actionTag === primaryActionTag,
            );
            return (
              <button
                className={`${styles.choiceBtn} ${isPrimary ? styles.choiceBtnPrimary : ""}`}
                key={choice.id}
                onClick={() => onSelectChoice(choice)}
                type="button"
              >
                <span className={styles.choiceKeycap}>{idx + 1}</span>
                <span className={styles.choiceLabel}>{choice.label}</span>
                <ArrowRight
                  aria-hidden="true"
                  className={styles.choiceArrow}
                  size={16}
                  strokeWidth={2.75}
                />
              </button>
            );
          })
        ) : (
          <button
            className={`${styles.choiceBtn} ${styles.choiceBtnPrimary}`}
            onClick={() => onSelectChoice(undefined)}
            type="button"
          >
            <span className={styles.choiceKeycap}>Space</span>
            <span className={styles.choiceLabel}>
              {dialogueNode.nextNodeId ? "Continue" : "Farewell"}
            </span>
            <ArrowRight
              aria-hidden="true"
              className={styles.choiceArrow}
              size={16}
              strokeWidth={2.75}
            />
          </button>
        )}
      </div>
    </div>
  );
}

interface NpcDialogShellProps {
  /** Right-pane interaction content (dialogue, shop, crafting, loadout, etc.). */
  children: React.ReactNode;
  /** Accessible label for the close button. */
  closeLabel?: string;
  /** Optional custom icon for the NPC's floating emote bubble when not speaking. */
  emoteIcon?: React.ReactNode;
  /** Optional dark-ink footer content anchored at the bottom of the left NPC pane. */
  footer?: React.ReactNode;
  /** Optional mode/tab controls rendered in the right-pane top bar. */
  headerControls?: React.ReactNode;
  /** Interaction kind for default emote styling. */
  interactionKind: NpcInteractionKind;
  /** Animates the NPC portrait and floating speaking dots when true. */
  isSpeaking: boolean;
  /** Live or synthesized NPC instance displayed on the left scenic stage. */
  npc: NpcInstance;
  /** Optional display name override for the left stage (defaults to `npc.definition.name`). */
  npcName?: string;
  /** Optional subtitle override for the left stage (defaults to `npc.definition.title`). */
  npcTitle?: string;
  /** Dismisses the modal. */
  onClose: () => void;
  /** Tilted dark-ink role badge at the top of the left NPC pane. */
  roleBadge: string;
  /** Primary heading shown in the right-pane top bar. */
  sectionTitle: string;
  /** Optional sibling window docked to the right of the main modal. */
  sidePanel?: React.ReactNode;
  /** Optional scenic backdrop theme override (`meadow`, `hearth`, or `twilight`). */
  stageTheme?: NpcStageTheme;
}

/**
 * Unified Mayor-style two-column NPC modal shell:
 * - Left pane: illustrated scenic landscape stage, tilted role pill, serif NPC
 *   name/title, expressive portrait (`NpcVisualStage`), and dark-ink footer band.
 * - Right pane: top bar with heading, optional mode tabs, close button, and
 *   flexible interaction content (dialogue, crafting, trading, services, loadout).
 * @param props - NPC stage metadata, header controls, footer, and right-pane content
 * @returns Accessible two-column NPC interaction modal
 */
export function NpcDialogShell({
  children,
  closeLabel = "Close interaction",
  emoteIcon,
  footer,
  headerControls,
  interactionKind,
  isSpeaking,
  npc,
  npcName,
  npcTitle,
  onClose,
  roleBadge,
  sectionTitle,
  sidePanel,
  stageTheme,
}: NpcDialogShellProps) {
  const resolvedTheme = stageTheme ?? resolveNpcStageTheme(npc);
  const displayName = npcName ?? npc.definition.name;
  const displayTitle = npcTitle ?? npc.definition.title;

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div className={styles.backdrop}>
      <button
        aria-label={closeLabel}
        className={styles.dismissLayer}
        onClick={onClose}
        tabIndex={-1}
        type="button"
      />
      <div
        className={sidePanel ? styles.modalCluster : styles.modalSolo}
        data-has-side={sidePanel ? "true" : undefined}
      >
        <div
          aria-labelledby="wanderers-npc-title"
          aria-modal="true"
          className={styles.modal}
          role="dialog"
        >
          <aside className={styles.npcLeft} data-theme={resolvedTheme}>
            <div className={styles.npcIdentity}>
              <span className={styles.rolePill}>{roleBadge}</span>
              <h2 className={styles.npcName} id="wanderers-npc-title">
                {displayName}
              </h2>
              {displayTitle ? (
                <span className={styles.npcTitle}>{displayTitle}</span>
              ) : null}
            </div>

            <NpcVisualStage
              emoteIcon={emoteIcon}
              interactionKind={interactionKind}
              isSpeaking={isSpeaking}
              npc={npc}
              stageTheme={resolvedTheme}
            />

            {footer ? (
              <div className={styles.npcFooterBar}>{footer}</div>
            ) : null}
          </aside>

          <div className={styles.npcRight}>
            <div className={styles.npcTopBar}>
              <h3>{sectionTitle}</h3>
              {headerControls}
              <button
                aria-label={closeLabel}
                className={styles.closeBtn}
                onClick={onClose}
                type="button"
              >
                <X aria-hidden="true" size={18} />
              </button>
            </div>
            {children}
          </div>
        </div>
        {sidePanel ? (
          <div className={styles.sidePanelSlot}>{sidePanel}</div>
        ) : null}
      </div>
    </div>
  );
}
