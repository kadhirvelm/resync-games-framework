"use client";

import {
  ArrowRight,
  Check,
  Flame,
  Heart,
  Leaf,
  MousePointerClick,
  Snowflake,
  Sparkles,
  Swords,
  Wind,
  X,
} from "lucide-react";
import Image from "next/image";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import {
  getHeroIdlePreviewForEvolution,
  getHeroPortraitForEvolution,
  type HeroIdlePreviewSpec,
  THE_WANDERERS_HERO_PORTRAIT_SRC,
} from "../data/heroVisualSet";
import { type AffinityPath, EVOLUTION_CHOICES } from "../data/regionContent";
import {
  type ActiveEvolutionTier,
  EVOLUTION_BRANCH_FORMS,
  type EvolutionBranchFormId,
  type EvolutionPerkBadge,
  type EvolutionTierSpec,
  getEvolutionBranchOptions,
  getEvolutionTierSpec,
  isEvolutionBranchFormId,
} from "../logic/evolutions";
import sheetStyles from "../TheWanderersExperience.module.scss";
import evoStyles from "./EvolutionChoiceModal.module.scss";

interface EvolutionChoiceModalProps {
  characterSrc?: string;
  currentAffinity?: AffinityPath | null;
  currentFormId?: string | null;
  currentTier2FormId?: string | null;
  level?: number;
  nextTier?: ActiveEvolutionTier;
  onClose?: () => void;
  onSelect: (choice: AffinityPath, formId?: EvolutionBranchFormId) => void;
}

const DEFAULT_CHARACTER_SRC = THE_WANDERERS_HERO_PORTRAIT_SRC;

const ELEMENT_LABELS: Record<AffinityPath, string> = {
  ember: "Fire",
  frost: "Frost",
  verdant: "Earth",
};

const EVOLUTION_PERKS: Record<
  AffinityPath,
  readonly { kind: "buff" | "tradeoff"; label: string }[]
> = {
  ember: [
    { kind: "buff", label: "+Attack" },
    { kind: "buff", label: "Burn" },
    { kind: "tradeoff", label: "Slower" },
  ],
  frost: [
    { kind: "buff", label: "Slow" },
    { kind: "buff", label: "Shatter" },
    { kind: "buff", label: "+Speed" },
  ],
  verdant: [
    { kind: "buff", label: "Heal on Hit" },
    { kind: "buff", label: "+Max HP" },
    { kind: "buff", label: "Poison" },
  ],
};

/**
 * Renders the affinity icon for an evolution card.
 */
function EvolutionIcon({ id, size = 18 }: { id: AffinityPath; size?: number }) {
  if (id === "ember") return <Flame aria-hidden="true" size={size} />;
  if (id === "frost") return <Snowflake aria-hidden="true" size={size} />;
  return <Leaf aria-hidden="true" size={size} />;
}

/**
 * Renders the miniature stat icon for an evolution perk pill.
 */
function PerkIcon({ id }: { id: AffinityPath }) {
  if (id === "ember") return <Swords aria-hidden="true" size={11} />;
  if (id === "frost") return <Wind aria-hidden="true" size={11} />;
  return <Heart aria-hidden="true" size={11} />;
}

/**
 * Renders the previewed hero's live idle sprite strip inside the Evolution
 * modal stage, honoring `prefers-reduced-motion` by holding frame 0.
 * @param props - Display label, previewed affinity path, and idle strip spec
 * @returns Animated CSS sprite element sized proportionally to the stage
 */
export function HeroIdleStageSprite({
  alt,
  idleSpec,
}: {
  alt: string;
  idleSpec: HeroIdlePreviewSpec;
}) {
  const [frameIndex, setFrameIndex] = useState(0);
  const durationsRef = useRef(idleSpec.durationsMs);
  durationsRef.current = idleSpec.durationsMs;
  const currentFrame = frameIndex % idleSpec.frameCount;

  useEffect(() => {
    if (idleSpec.frameCount <= 1) return;
    if (
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    const delay = durationsRef.current[currentFrame] ?? 140;
    const timer = window.setTimeout(() => {
      setFrameIndex((prev) => (prev + 1) % idleSpec.frameCount);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [currentFrame, idleSpec.frameCount]);

  const height = 208;
  const scale = height / idleSpec.frameHeight;
  const width = Math.round(idleSpec.frameWidth * scale);
  const sheetWidth = Math.round(
    idleSpec.frameWidth * idleSpec.frameCount * scale,
  );
  const offsetX = Math.round(-currentFrame * idleSpec.frameWidth * scale);

  return (
    <div
      aria-label={alt}
      role="img"
      style={{
        backgroundImage: `url(${idleSpec.stripUrl})`,
        backgroundPosition: `${offsetX}px 0px`,
        backgroundRepeat: "no-repeat",
        backgroundSize: `${sheetWidth}px ${height}px`,
        height: `${height}px`,
        width: `${width}px`,
      }}
    />
  );
}

/**
 * Two-column Evolution picker aligned with the Character Sheet modal:
 * - Right pane: slim, playful evolution cards with portrait medallions,
 *   title, tagline, and punchy elemental perk chips.
 * - Left pane: live character stage preview + hoverable RMB / Space ability
 *   pills with full detail popovers and the confirm **Evolve** button below.
 * @param props - Character sprite URL, current path/tier, and selection/close callbacks
 * @returns Accessible two-column evolution picker dialog
 */
export function EvolutionChoiceModal({
  characterSrc: _characterSrc = DEFAULT_CHARACTER_SRC,
  currentAffinity = null,
  currentFormId = null,
  currentTier2FormId = null,
  level,
  nextTier = 1,
  onClose,
  onSelect,
}: EvolutionChoiceModalProps) {
  const isBranching = nextTier >= 2 && currentAffinity !== null;
  const parentTier2Spec =
    nextTier === 3 &&
    currentTier2FormId &&
    isEvolutionBranchFormId(currentTier2FormId)
      ? EVOLUTION_BRANCH_FORMS[currentTier2FormId]
      : null;
  const candidateCards: Array<{
    badgeLabel?: string;
    formId?: EvolutionBranchFormId;
    key: string;
    perks: readonly EvolutionPerkBadge[];
    spec: EvolutionTierSpec;
  }> = isBranching
    ? getEvolutionBranchOptions(
        currentAffinity,
        nextTier as 2 | 3,
        currentTier2FormId,
      ).map((branch) => ({
        badgeLabel: branch.archetypeLabel,
        formId: branch.formId,
        key: branch.formId,
        perks: branch.perks ?? EVOLUTION_PERKS[branch.affinity],
        spec: getEvolutionTierSpec(
          currentAffinity,
          nextTier,
          branch.formId,
          currentTier2FormId,
          branch.tier === 3 ? branch.formId : null,
        ),
      }))
    : EVOLUTION_CHOICES.map((option) => ({
        key: option.id,
        perks: EVOLUTION_PERKS[option.id],
        spec: getEvolutionTierSpec(option.id, nextTier),
      }));

  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const selectedCard =
    candidateCards.find((card) => card.key === selectedKey) ?? null;
  const selectedSpec = selectedCard?.spec ?? null;
  const previewAffinity = selectedSpec?.affinity ?? currentAffinity;
  const previewFormId = selectedCard?.formId ?? currentFormId;
  const previewScale = selectedSpec ? selectedSpec.characterScale : 1;
  const displayLevel = level ?? nextTier * 10;
  const isAscendingSelected =
    selectedSpec !== null && currentAffinity === selectedSpec.affinity;

  let confirmLabel = "Select an Evolution";
  if (confirming) {
    confirmLabel = "Evolving...";
  } else if (selectedSpec) {
    confirmLabel = isAscendingSelected
      ? `Ascend to ${selectedSpec.name}`
      : `Evolve · ${selectedSpec.name}`;
  }

  const handleConfirm = () => {
    if (!selectedCard || confirming) return;
    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) {
      onSelect(selectedCard.spec.affinity, selectedCard.formId);
      return;
    }
    setConfirming(true);
    timerRef.current = window.setTimeout(() => {
      onSelect(selectedCard.spec.affinity, selectedCard.formId);
    }, 200);
  };

  return (
    <div className={evoStyles.backdrop}>
      <div
        aria-labelledby="wanderers-evo-title"
        aria-modal="true"
        className={`${sheetStyles.inspectModal} ${evoStyles.evoModal}`}
        role="dialog"
      >
        {/* LEFT PANE — Live evolved character stage, hoverable abilities & Evolve CTA */}
        <aside className={sheetStyles.inspectLeft}>
          <div className={sheetStyles.inspectIdentity}>
            <span className={sheetStyles.inspectLevelPill}>
              Level {displayLevel}
            </span>
            <h2 className={sheetStyles.inspectName} id="wanderers-evo-title">
              {selectedSpec ? selectedSpec.name : "Wanderer"}
            </h2>
            {selectedSpec ? (
              <span
                className={sheetStyles.inspectPathBadge}
                style={{
                  background: selectedSpec.accentBg,
                  borderColor: selectedSpec.color,
                  color: "#263349",
                }}
              >
                {ELEMENT_LABELS[selectedSpec.affinity]}
              </span>
            ) : (
              <span className={evoStyles.chooseHint}>
                Pick a form on the right
              </span>
            )}
          </div>

          <div
            className={sheetStyles.stageFigureWrap}
            data-affinity={previewAffinity ?? "none"}
          >
            <svg
              aria-hidden="true"
              className={sheetStyles.landscape}
              preserveAspectRatio="none"
              viewBox="0 0 300 270"
            >
              <circle cx="150" cy="127" fill="#ffe29b" r="104" />
              <circle
                cx="150"
                cy="127"
                fill="none"
                r="114"
                stroke="#cf9d50"
                strokeDasharray="3 7"
              />
              <path
                d="M0 183 45 106 87 167 124 134 193 172 249 93 300 160V270H0Z"
                fill="#a3bcac"
              />
              <path
                d="M27 137 45 106 65 136 46 125 40 132ZM228 123 249 93 270 121 249 111 244 122Z"
                fill="#fff8df"
              />
              <path d="M0 157Q182 250 300 148V270H0Z" fill="#668f7f" />
              <path
                d="M0 216 23 172 13 175 32 133 50 175 41 172 64 215ZM246 210 266 166 257 169 274 128 294 167 285 166 300 195V216Z"
                fill="#35665e"
              />
              <path d="M0 200Q90 182 173 203T300 187V270H0Z" fill="#b5ca86" />
              <path d="M0 221Q110 248 300 205V270H0Z" fill="#7cab77" />
              <path
                d="M36 236l6 6 3-10m189-3 5 6 6-8M68 205l4 5 5-7"
                fill="none"
                stroke="#426851"
                strokeLinecap="round"
                strokeWidth="3"
              />
              <path
                d="M53 49l3 10 9 3-9 3-3 10-3-10-10-3 10-3ZM246 36l4 13 12 4-12 4-4 13-4-13-12-4 12-4Z"
                fill="#fffdf3"
              />
            </svg>

            <div
              className={sheetStyles.stageSprite}
              style={{ transform: `scale(${previewScale})` }}
            >
              <HeroIdleStageSprite
                alt={
                  selectedSpec
                    ? `${selectedSpec.name} idle preview`
                    : "Wanderer character idle preview"
                }
                idleSpec={getHeroIdlePreviewForEvolution(
                  previewAffinity,
                  previewFormId,
                )}
                key={previewFormId ?? previewAffinity ?? "base"}
              />
            </div>

            <div aria-hidden="true" className={sheetStyles.stageFloorPad} />
          </div>

          {/* Bottom dark bar: stat note + hoverable RMB/Space abilities + Evolve button */}
          <div className={`${sheetStyles.inspectBars} ${evoStyles.leftFooter}`}>
            {selectedSpec ? (
              <>
                <p className={evoStyles.selectedNote}>
                  {selectedSpec.mechanicalNote}
                </p>

                <div className={evoStyles.abilityRow}>
                  <button
                    className={evoStyles.abilityPill}
                    style={
                      {
                        "--pill-accent": selectedSpec.classAbility.color,
                      } as CSSProperties
                    }
                    type="button"
                  >
                    <kbd>RMB</kbd>
                    <span>{selectedSpec.classAbility.name}</span>
                    <span className={evoStyles.abilityPopover} role="tooltip">
                      <strong>{selectedSpec.classAbility.name}</strong>
                      <small>
                        Class Ability ·{" "}
                        {selectedSpec.classAbility.cooldownSeconds.toFixed(1)}s
                        CD · {selectedSpec.classAbility.manaCost} MP
                      </small>
                      <em>{selectedSpec.classAbility.description}</em>
                    </span>
                  </button>

                  {selectedSpec.movementAbility ? (
                    <button
                      className={evoStyles.abilityPill}
                      style={
                        {
                          "--pill-accent": selectedSpec.movementAbility.color,
                        } as CSSProperties
                      }
                      type="button"
                    >
                      <kbd>Space</kbd>
                      <span>{selectedSpec.movementAbility.name}</span>
                      <span className={evoStyles.abilityPopover} role="tooltip">
                        <strong>{selectedSpec.movementAbility.name}</strong>
                        <small>
                          Class Movement ·{" "}
                          {selectedSpec.movementAbility.cooldownSeconds.toFixed(
                            1,
                          )}
                          s CD · {selectedSpec.movementAbility.manaCost} MP
                        </small>
                        <em>{selectedSpec.movementAbility.description}</em>
                      </span>
                    </button>
                  ) : null}
                </div>
              </>
            ) : (
              <p className={evoStyles.emptyFooterNote}>
                <MousePointerClick aria-hidden="true" size={14} />
                Click an evolution on the right to preview it.
              </p>
            )}
          </div>
        </aside>

        {/* RIGHT PANE — Slim, playful evolution cards + bottom-right Evolve CTA */}
        <div className={`${sheetStyles.inspectRight} ${evoStyles.rightPane}`}>
          <div className={sheetStyles.inspectTopBar}>
            <h3>
              {nextTier === 1
                ? "Evolutions"
                : nextTier === 3 && parentTier2Spec
                  ? `${parentTier2Spec.name} · Apex`
                  : `${ELEMENT_LABELS[currentAffinity ?? "ember"]} · Tier ${nextTier}`}
            </h3>
            <span className={sheetStyles.ptsChip} data-ready="true">
              <Sparkles aria-hidden="true" size={15} />
              {nextTier === 3 ? "Apex Ready" : `Tier ${nextTier} Ready`}
            </span>
            {onClose ? (
              <button
                aria-label="Close evolution picker"
                className={sheetStyles.sheetClose}
                onClick={onClose}
                type="button"
              >
                <X size={18} />
              </button>
            ) : null}
          </div>

          <div className={evoStyles.cardStack}>
            {candidateCards.map((card) => {
              const { badgeLabel, formId, key, perks, spec } = card;
              const isSelected = selectedKey === key;
              const isCurrentPath =
                !isBranching && currentAffinity === spec.affinity;
              const cardPortrait = getHeroPortraitForEvolution(
                spec.affinity,
                formId,
              );

              return (
                <button
                  aria-pressed={isSelected}
                  className={evoStyles.evoCard}
                  data-selected={isSelected}
                  disabled={confirming}
                  key={key}
                  onClick={() => setSelectedKey(key)}
                  style={
                    {
                      "--evo-bg": spec.accentBg,
                      "--evo-color": spec.color,
                    } as CSSProperties
                  }
                  type="button"
                >
                  <span className={evoStyles.cardPortrait}>
                    <Image
                      alt=""
                      height={58}
                      src={cardPortrait}
                      unoptimized={true}
                      width={58}
                    />
                    <span className={evoStyles.cardElementPin}>
                      <EvolutionIcon id={spec.affinity} size={13} />
                    </span>
                  </span>

                  <div className={evoStyles.cardCopy}>
                    <div className={evoStyles.cardTitleRow}>
                      <strong className={evoStyles.cardName}>
                        {spec.name}
                      </strong>
                      {badgeLabel ? (
                        <span className={evoStyles.ascendTag}>
                          {badgeLabel}
                        </span>
                      ) : null}
                      {isCurrentPath ? (
                        <span className={evoStyles.ascendTag}>Ascend</span>
                      ) : null}
                    </div>
                    <span className={evoStyles.cardTagline}>
                      {spec.tagline}
                    </span>
                    <div className={evoStyles.perkRow}>
                      {perks.map((perk) => (
                        <span
                          className={
                            perk.kind === "tradeoff"
                              ? evoStyles.perkTradeoff
                              : evoStyles.perkBuff
                          }
                          key={perk.label}
                        >
                          {perk.kind === "buff" ? (
                            <PerkIcon id={spec.affinity} />
                          ) : null}
                          {perk.label}
                        </span>
                      ))}
                    </div>
                  </div>

                  <span
                    aria-hidden="true"
                    className={evoStyles.selectBadge}
                    data-selected={isSelected}
                  >
                    {isSelected ? <Check size={15} strokeWidth={3} /> : null}
                  </span>
                </button>
              );
            })}
          </div>

          <div className={evoStyles.rightFooter}>
            <button
              className={evoStyles.evolveBtn}
              data-ready={Boolean(selectedSpec)}
              disabled={!selectedSpec || confirming}
              onClick={handleConfirm}
              type="button"
            >
              <span>{confirmLabel}</span>
              <ArrowRight
                aria-hidden="true"
                className={evoStyles.evolveArrow}
                size={16}
                strokeWidth={2.75}
              />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
