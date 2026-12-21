"use client";

import {
  ArrowRight,
  Flame,
  Heart,
  Leaf,
  Snowflake,
  Sparkles,
  Swords,
  Wind,
} from "lucide-react";
import Image from "next/image";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import {
  type AffinityPath,
  EVOLUTION_CHOICES,
  type EvolutionChoiceOption,
} from "../data/regionContent";
import styles from "./EvolutionChoiceModal.module.scss";

interface EvolutionChoiceModalProps {
  characterSrc?: string;
  onSelect: (choice: AffinityPath) => void;
}

const DEFAULT_CHARACTER_SRC = "/the-wanderers/dummy-character.svg";

const EVOLUTION_STAGE_META: Record<
  AffinityPath,
  {
    farHills: string;
    halo: string;
    meadowBack: string;
    meadowFront: string;
    mountains: string;
    orb: string;
    perks: readonly { kind: "buff" | "tradeoff"; label: string }[];
    previewScale: number;
    skyGradient: string;
    snow: string;
  }
> = {
  ember: {
    farHills: "#b45309",
    halo: "#f97316",
    meadowBack: "#fb923c",
    meadowFront: "#ea580c",
    mountains: "#c26d47",
    orb: "#fed7aa",
    perks: [
      { kind: "buff", label: "+22% Base ATK" },
      { kind: "buff", label: "Burn DoT" },
      { kind: "tradeoff", label: "-0.2 Speed" },
    ],
    previewScale: 1.18,
    skyGradient: "linear-gradient(#ffedd5, #fff7ed 45%, #ea580c 85%)",
    snow: "#fff7ed",
  },
  frost: {
    farHills: "#0284c7",
    halo: "#38bdf8",
    meadowBack: "#7dd3fc",
    meadowFront: "#0ea5e9",
    mountains: "#93b7d6",
    orb: "#e0f2fe",
    perks: [
      { kind: "buff", label: "Chill -45% SPD" },
      { kind: "buff", label: "Ice Shatter" },
      { kind: "buff", label: "+0.45 Speed" },
    ],
    previewScale: 0.88,
    skyGradient: "linear-gradient(#e0f2fe, #f0f9ff 45%, #0ea5e9 85%)",
    snow: "#ffffff",
  },
  verdant: {
    farHills: "#15803d",
    halo: "#22c55e",
    meadowBack: "#86efac",
    meadowFront: "#22c55e",
    mountains: "#7ea88e",
    orb: "#dcfce7",
    perks: [
      { kind: "buff", label: "Life Siphon" },
      { kind: "buff", label: "+25 Max HP" },
      { kind: "buff", label: "Spore Aura" },
    ],
    previewScale: 1.06,
    skyGradient: "linear-gradient(#dcfce7, #f0fdf4 45%, #22c55e 85%)",
    snow: "#f0fdf4",
  },
};

/**
 * Renders the affinity icon for an evolution card.
 */
function EvolutionIcon({ id, size = 20 }: { id: AffinityPath; size?: number }) {
  if (id === "ember") return <Flame aria-hidden="true" size={size} />;
  if (id === "frost") return <Snowflake aria-hidden="true" size={size} />;
  return <Leaf aria-hidden="true" size={size} />;
}

/**
 * Renders the miniature stat icon for an evolution perk chip.
 */
function PerkIcon({ id }: { id: AffinityPath }) {
  if (id === "ember") return <Swords aria-hidden="true" size={11} />;
  if (id === "frost") return <Wind aria-hidden="true" size={11} />;
  return <Heart aria-hidden="true" size={11} />;
}

/**
 * Miniature scenic transformation stage showing the player's actual Wanderer
 * previewed with the evolution's live scale, elemental crown/shards/antlers,
 * and tinted meadow backdrop.
 */
function EvolutionPreviewStage({
  characterSrc,
  option,
}: {
  characterSrc: string;
  option: EvolutionChoiceOption;
}) {
  const meta = EVOLUTION_STAGE_META[option.id];

  return (
    <div
      className={styles.previewStage}
      data-affinity={option.id}
      style={{ background: meta.skyGradient }}
    >
      <svg
        aria-hidden="true"
        className={styles.previewLandscape}
        preserveAspectRatio="none"
        viewBox="0 0 260 155"
      >
        <circle cx="130" cy="70" fill={meta.orb} r="62" />
        <circle
          cx="130"
          cy="70"
          fill="none"
          r="70"
          stroke={meta.halo}
          strokeDasharray="3 6"
          strokeWidth="1.5"
        />
        <path
          d="M0 108 38 62 76 96 112 76 170 98 218 54 260 92V155H0Z"
          fill={meta.mountains}
        />
        <path
          d="M24 80 38 62 54 79 39 72ZM202 72 218 54 236 71 218 65Z"
          fill={meta.snow}
        />
        <path d="M0 98Q145 145 260 88V155H0Z" fill={meta.farHills} />
        <path d="M0 118Q80 106 150 120T260 110V155H0Z" fill={meta.meadowBack} />
        <path d="M0 130Q95 148 260 122V155H0Z" fill={meta.meadowFront} />
        <path
          d="M34 26l2.5 7 7 2.5-7 2.5-2.5 7-2.5-7-7-2.5 7-2.5ZM222 24l3 8 8 3-8 3-3 8-3-8-8-3 8-3Z"
          fill="#fffdf3"
        />
      </svg>

      {/* Elemental flair matching CharacterVisualStage */}
      {option.id === "ember" ? (
        <div aria-hidden="true" className={styles.emberCrown}>
          <Flame size={26} />
        </div>
      ) : null}

      {option.id === "frost" ? (
        <div aria-hidden="true" className={styles.frostOrbit}>
          <Snowflake className={styles.frostShardA} size={17} />
          <Snowflake className={styles.frostShardB} size={15} />
          <Snowflake className={styles.frostShardC} size={14} />
        </div>
      ) : null}

      {option.id === "verdant" ? (
        <div aria-hidden="true" className={styles.verdantCrown}>
          <Leaf className={styles.antlerLeft} size={21} />
          <Leaf className={styles.antlerRight} size={21} />
        </div>
      ) : null}

      <div
        className={styles.previewSprite}
        style={{ "--evo-scale": meta.previewScale } as CSSProperties}
      >
        <Image
          alt={`${option.name} preview`}
          height={104}
          src={characterSrc}
          unoptimized={true}
          width={104}
        />
      </div>

      <div
        aria-hidden="true"
        className={styles.previewFloorPad}
        style={{ borderColor: option.color }}
      />
    </div>
  );
}

/**
 * Celebratory storybook 3-card Wild Evolution Altar modal:
 * each card previews your actual Wanderer transformed on a miniature elemental
 * stage with live flair, stat perk pills, staggered card deal-in, and a brief
 * awakening burst on selection.
 * @param props - Optional character sprite URL and selection callback
 * @returns Accessible 3-option evolution picker dialog
 */
export function EvolutionChoiceModal({
  characterSrc = DEFAULT_CHARACTER_SRC,
  onSelect,
}: EvolutionChoiceModalProps) {
  const [chosenId, setChosenId] = useState<AffinityPath | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleChoose = (choice: AffinityPath) => {
    if (chosenId !== null) return;
    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) {
      onSelect(choice);
      return;
    }
    setChosenId(choice);
    timerRef.current = window.setTimeout(() => {
      onSelect(choice);
    }, 260);
  };

  return (
    <div className={styles.backdrop}>
      <div
        aria-labelledby="wanderers-evo-title"
        aria-modal="true"
        className={styles.modal}
        role="dialog"
      >
        <div className={styles.header}>
          <span className={styles.ribbonPill}>
            <Sparkles aria-hidden="true" size={14} /> Wild Evolution Awakened
          </span>
          <h2 className={styles.title} id="wanderers-evo-title">
            Choose Your Form
          </h2>
          <p className={styles.subtitle}>
            Your Wanderer will transform immediately — reshaping your size,
            silhouette, and attacks for this run.
          </p>
        </div>

        <div className={styles.cardGrid}>
          {EVOLUTION_CHOICES.map((option, index) => {
            const meta = EVOLUTION_STAGE_META[option.id];
            const isChosen = chosenId === option.id;
            const isDimmed = chosenId !== null && !isChosen;

            return (
              <button
                className={styles.evoCard}
                data-chosen={isChosen}
                data-dimmed={isDimmed}
                disabled={chosenId !== null}
                key={option.id}
                onClick={() => handleChoose(option.id)}
                style={
                  {
                    "--card-delay": `${index * 70}ms`,
                    "--evo-bg": option.accentBg,
                    "--evo-color": option.color,
                  } as CSSProperties
                }
                type="button"
              >
                <EvolutionPreviewStage
                  characterSrc={characterSrc}
                  option={option}
                />

                <div className={styles.cardBody}>
                  <div className={styles.cardHeadRow}>
                    <span className={styles.organicIcon}>
                      <EvolutionIcon id={option.id} />
                    </span>
                    <div className={styles.cardTitleBlock}>
                      <strong className={styles.cardName}>{option.name}</strong>
                      <span className={styles.cardTagline}>
                        {option.tagline}
                      </span>
                    </div>
                  </div>

                  <span className={styles.scalePill}>{option.scaleLabel}</span>

                  <div className={styles.perkRow}>
                    {meta.perks.map((perk) => (
                      <span
                        className={
                          perk.kind === "tradeoff"
                            ? styles.perkTradeoff
                            : styles.perkBuff
                        }
                        key={perk.label}
                      >
                        {perk.kind === "buff" ? (
                          <PerkIcon id={option.id} />
                        ) : null}
                        {perk.label}
                      </span>
                    ))}
                  </div>

                  <p className={styles.cardMech}>{option.mechanicalNote}</p>

                  <span className={styles.chooseCta}>
                    {isChosen ? "Awakening!" : `Become ${option.name}`}
                    <ArrowRight
                      aria-hidden="true"
                      className={styles.ctaArrow}
                      size={15}
                      strokeWidth={2.75}
                    />
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
