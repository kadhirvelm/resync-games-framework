"use client";

import { Flame, Leaf, Snowflake, Sparkles } from "lucide-react";
import {
  type AffinityPath,
  EVOLUTION_CHOICES,
  type EvolutionChoiceOption,
} from "../data/regionContent";
import styles from "../TheWanderersExperience.module.scss";

interface EvolutionChoiceModalProps {
  onSelect: (choice: AffinityPath) => void;
}

/**
 * Renders the affinity icon for an evolution card.
 */
function EvolutionIcon({ id }: { id: AffinityPath }) {
  if (id === "ember") return <Flame aria-hidden="true" size={26} />;
  if (id === "frost") return <Snowflake aria-hidden="true" size={26} />;
  return <Leaf aria-hidden="true" size={26} />;
}

/**
 * Modal presented when the player touches a Wild Evolution Altar, letting them
 * pick 1 of 3 branching evolutions that permanently reshape their character's
 * visuals and attack affinity for the run.
 * @param props - Selection callback invoked with the chosen evolution path
 * @returns Accessible 3-option evolution picker dialog
 */
export function EvolutionChoiceModal({ onSelect }: EvolutionChoiceModalProps) {
  return (
    <div className={styles.menuBackdrop}>
      <div
        aria-labelledby="wanderers-evo-title"
        aria-modal="true"
        className={styles.evoModal}
        role="dialog"
      >
        <div className={styles.evoHeader}>
          <span className={styles.evoKicker}>
            <Sparkles aria-hidden="true" size={14} /> Wild Boost Awakened
          </span>
          <h2 className={styles.evoTitle} id="wanderers-evo-title">
            Choose Your Evolution
          </h2>
          <p className={styles.evoSubtitle}>
            Pick 1 of 3 paths for this run. Your form, size, and attacks will
            transform immediately.
          </p>
        </div>

        <div className={styles.evoGrid}>
          {EVOLUTION_CHOICES.map((option: EvolutionChoiceOption) => (
            <button
              className={styles.evoCard}
              key={option.id}
              onClick={() => onSelect(option.id)}
              style={{ borderTopColor: option.color }}
              type="button"
            >
              <div
                className={styles.evoIconBadge}
                style={{
                  background: option.accentBg,
                  borderColor: option.color,
                  color: option.color,
                }}
              >
                <EvolutionIcon id={option.id} />
              </div>
              <strong className={styles.evoCardName}>{option.name}</strong>
              <span className={styles.evoCardTagline}>{option.tagline}</span>
              <span
                className={styles.evoScaleChip}
                style={{ background: option.accentBg }}
              >
                {option.scaleLabel}
              </span>
              <p className={styles.evoCardVisual}>{option.visualNote}</p>
              <p className={styles.evoCardMech}>{option.mechanicalNote}</p>
              <span
                className={styles.evoChooseCta}
                style={{ background: option.color }}
              >
                Evolve
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
