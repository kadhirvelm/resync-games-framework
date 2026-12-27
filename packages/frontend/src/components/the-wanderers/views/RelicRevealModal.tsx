"use client";

import { Gem, Heart, Shield, Sparkles, Swords, Zap } from "lucide-react";
import Image from "next/image";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import {
  RELIC_REVEAL_PAUSE_MS,
  type RelicRevealPayload,
  type RelicRewardEntry,
} from "../logic/relicReveal";
import styles from "./RelicRevealModal.module.scss";

interface RelicRevealModalProps {
  /** Number of additional relics queued immediately behind the current reveal. */
  queuedCount?: number;
  /** Newly collected relic payload to animate and break down. */
  reveal: RelicRevealPayload;
  /** Dismisses the current reveal and resumes play. */
  onContinue: () => void;
  /** Dismisses the reveal and opens Journal -> Boosts focused on this relic. */
  onViewInBoosts: (relicId: string) => void;
}

/**
 * Picks the icon representing each relic reward row type.
 * @param reward - Structured reward line inside the relic reveal
 * @returns Lucide icon element
 */
function RewardKindIcon({ reward }: { reward: RelicRewardEntry }) {
  if (reward.kind === "trait") return <Zap aria-hidden="true" size={18} />;
  if (reward.kind === "passive") {
    return <Sparkles aria-hidden="true" size={18} />;
  }
  if (reward.id === "stat-hp" || reward.kind === "heal") {
    return <Heart aria-hidden="true" size={18} />;
  }
  if (reward.id === "stat-atk") return <Swords aria-hidden="true" size={18} />;
  return <Shield aria-hidden="true" size={18} />;
}

/**
 * Celebratory two-beat relic pickup overlay matching the Storybook Pack design
 * system. First pauses the world for a brief sunburst rise animation, then
 * reveals the relic artwork, every exact stat/trait/passive it grants, and a
 * crystal-clear note distinguishing **Boosts [U]** (active this run) from the
 * **Pack [B]** (treasures, materials & potions kept in Haven Town).
 * @param props - Active relic reveal payload, queue count, and dismissal handlers
 * @returns Full-viewport modal overlay
 */
export function RelicRevealModal({
  onContinue,
  onViewInBoosts,
  queuedCount = 0,
  reveal,
}: RelicRevealModalProps) {
  const [phase, setPhase] = useState<"pause" | "reveal">("pause");
  const continueBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (prefersReducedMotion) {
      setPhase("reveal");
      return;
    }
    setPhase("pause");
    const timer = window.setTimeout(() => {
      setPhase("reveal");
    }, RELIC_REVEAL_PAUSE_MS);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (phase === "reveal") {
      continueBtnRef.current?.focus();
    }
  }, [phase]);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (phase === "pause") {
        if (
          event.code === "Escape" ||
          event.code === "Enter" ||
          event.code === "Space"
        ) {
          event.preventDefault();
          event.stopPropagation();
          setPhase("reveal");
        }
        return;
      }
      if (
        event.code === "Escape" ||
        event.code === "Enter" ||
        event.code === "Space"
      ) {
        event.preventDefault();
        event.stopPropagation();
        onContinue();
        return;
      }
      if (event.code === "KeyU") {
        event.preventDefault();
        event.stopPropagation();
        onViewInBoosts(reveal.item.id);
      }
    };
    window.addEventListener("keydown", handleKey, true);
    return () => window.removeEventListener("keydown", handleKey, true);
  }, [onContinue, onViewInBoosts, phase, reveal.item.id]);

  const accentStyle = {
    "--relic-accent": reveal.accentColor,
  } as CSSProperties;

  return (
    <div
      aria-labelledby="relic-reveal-title"
      aria-modal="true"
      className={styles.overlay}
      role="dialog"
      style={accentStyle}
    >
      <div
        aria-hidden="true"
        className={styles.scrim}
        onClick={() => {
          if (phase === "pause") {
            setPhase("reveal");
          } else {
            onContinue();
          }
        }}
      />

      {phase === "pause" ? (
        <div className={styles.burstStage}>
          <div aria-hidden="true" className={styles.burstRays} />
          <div aria-hidden="true" className={styles.burstRing} />
          <Image
            alt=""
            className={styles.burstEmblem}
            height={148}
            src={reveal.iconUrl}
            unoptimized={true}
            width={148}
          />
          <span className={styles.burstLabel}>{reveal.sourceLabel}</span>
        </div>
      ) : (
        <div className={styles.card}>
          <aside className={styles.leftStage}>
            <div className={styles.identity}>
              <span className={styles.eyebrow}>
                {reveal.sourceLabel} · Run Boost
              </span>
              <h2 className={styles.relicName} id="relic-reveal-title">
                {reveal.item.name}
              </h2>
              <span className={styles.rarityTag}>{reveal.rarityLabel}</span>
            </div>

            <div className={styles.pedestalWrap}>
              <div aria-hidden="true" className={styles.pedestalGlow} />
              <div className={styles.emblemMedallion}>
                <Image
                  alt={reveal.item.name}
                  className={styles.emblemImg}
                  height={98}
                  src={reveal.iconUrl}
                  unoptimized={true}
                  width={98}
                />
              </div>
            </div>

            {reveal.flavor ? (
              <p className={styles.flavorQuote}>“{reveal.flavor}”</p>
            ) : null}
          </aside>

          <section className={styles.rightPane}>
            <div className={styles.sectionHeader}>
              <h3 className={styles.sectionTitle}>
                <Sparkles aria-hidden="true" size={14} />
                What You Got
              </h3>
              {queuedCount > 0 ? (
                <span className={styles.rarityTag}>+{queuedCount} more</span>
              ) : null}
            </div>

            <div className={styles.rewardsList}>
              {reveal.rewards.map((reward, index) => (
                <div
                  className={styles.rewardRow}
                  key={reward.id}
                  style={
                    {
                      "--reward-color": reward.color,
                      animationDelay: `${index * 65}ms`,
                    } as CSSProperties
                  }
                >
                  <div className={styles.rewardIcon}>
                    <RewardKindIcon reward={reward} />
                  </div>
                  <div className={styles.rewardCopy}>
                    <span className={styles.rewardLabel}>{reward.label}</span>
                    <p className={styles.rewardDetail}>{reward.detail}</p>
                  </div>
                </div>
              ))}
            </div>

            <div className={styles.destinationBanner}>
              <Gem
                aria-hidden="true"
                className={styles.destinationIcon}
                size={18}
              />
              <div className={styles.destinationText}>
                <span className={styles.destinationTitle}>
                  Active in Boosts <kbd>U</kbd> — not your Pack <kbd>B</kbd>
                </span>
                <span className={styles.destinationSub}>
                  Powers you up for this Tower run. Treasures, materials &amp;
                  potions stay in your Pack when returning to Haven Town.
                </span>
              </div>
            </div>

            <div className={styles.actions}>
              <button
                className={styles.secondaryBtn}
                onClick={() => onViewInBoosts(reveal.item.id)}
                type="button"
              >
                Open Boosts
              </button>
              <button
                className={styles.primaryBtn}
                onClick={onContinue}
                ref={continueBtnRef}
                type="button"
              >
                {queuedCount > 0 ? "Next Relic" : "Keep Going"}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
