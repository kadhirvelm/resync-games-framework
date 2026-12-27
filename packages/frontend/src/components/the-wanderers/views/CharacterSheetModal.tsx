/** @jsxRuntime automatic */
/** @jsxImportSource react */
"use client";

import {
  ArrowRight,
  Check,
  Droplet,
  Heart,
  Minus,
  Plus,
  RotateCcw,
  Shield,
  Snowflake,
  Sparkles,
  Swords,
  Wind,
  X,
} from "lucide-react";
import Image from "next/image";
import { type CSSProperties, useState } from "react";
import {
  getHeroIdlePreviewForEvolution,
  THE_WANDERERS_HERO_PORTRAIT_SRC,
} from "../data/heroVisualSet";
import type { AffinityPath } from "../data/regionContent";
import {
  type ActiveEvolutionTier,
  type AllocatedStats,
  EMPTY_ALLOCATED_STATS,
  getEvolutionTierSpec,
  previewStatAllocations,
  previewStatPoint,
  type StatAllocationKey,
  sumAllocatedStats,
} from "../logic/gameplayLoop";
import {
  armorDamageReductionRatio,
  MAX_ARMOR_DAMAGE_REDUCTION,
} from "../logic/wildsRun";
import styles from "../TheWanderersExperience.module.scss";
import {
  buildEvolutionStatChips,
  HeroIdleStageSprite,
} from "./EvolutionChoiceModal";
import type { WandererHudSnapshot } from "./GridPlaneCanvas";

interface CharacterSheetModalProps {
  characterSrc: string;
  hud: WandererHudSnapshot;
  itemIconUrls?: Readonly<Record<string, string>>;
  onClose: () => void;
  onConfirmStats: (allocation: AllocatedStats) => void;
}

const STAT_ROWS = [
  { color: "#f67778", field: "maxHealth", key: "health", label: "Health" },
  { color: "#65bafa", field: "maxMana", key: "mana", label: "Mana" },
  { color: "#b1a2ee", field: "defense", key: "defense", label: "Defense" },
  { color: "#ffae51", field: "attackDamage", key: "attack", label: "Attack" },
  { color: "#6ad5aa", field: "moveSpeed", key: "speed", label: "Speed" },
] as const;

/** Format fractional speed without hiding half steps. */
function statValue(value: number) {
  return Number(value.toFixed(2));
}

/**
 * Returns a plain-English description of what each core stat does, adding the
 * per-point upgrade details only when the player has unspent points to allocate.
 * Uses staged values so speed cap descriptions update live while drafting.
 * @param stat - Core stat allocation key
 * @param hud - Live HUD snapshot for current regen
 * @param canAddMore - Whether at least 1 more point can still be staged
 * @param effectiveSpeedPoints - Committed + staged speed points
 * @param effectiveMoveSpeed - Committed + staged move speed
 * @returns Short gray description shown beneath the stat name
 */
function getStatDescription(
  stat: StatAllocationKey,
  hud: WandererHudSnapshot,
  canAddMore: boolean,
  effectiveSpeedPoints: number,
  effectiveMoveSpeed: number,
): string {
  const maxDrPct = Math.round(MAX_ARMOR_DAMAGE_REDUCTION * 100);

  switch (stat) {
    case "health":
      return canAddMore
        ? "Adds 12 max HP and heals 12 right now."
        : "Maximum HP — how much damage you can take.";
    case "mana":
      return canAddMore
        ? "Adds 25 max MP, refills 25, and gives +4 MP/s regen."
        : `Fuels dodges and skills (${hud.manaRegenPerSecond} MP/s regen).`;
    case "defense":
      return canAddMore
        ? `Adds 2 defense for less damage taken (diminishes, max ${maxDrPct}%).`
        : `Reduces incoming damage (max ${maxDrPct}% reduction).`;
    case "attack":
      return canAddMore
        ? "Adds 2.5 base damage to weapons, punches, and skills."
        : "Boosts weapon, punch, and skill damage.";
    case "speed": {
      if (effectiveMoveSpeed >= 8.8) {
        return "Move speed and attack speed are both at max.";
      }
      if (!canAddMore) {
        return effectiveSpeedPoints >= 6
          ? "Increases movement speed. Attack speed is at max."
          : "Increases movement speed and lowers attack cooldowns.";
      }
      const moveGain = effectiveMoveSpeed > 7.2 ? "0.12" : "0.35";
      return effectiveSpeedPoints >= 6
        ? `Move +${moveGain} faster (max 8.8). Attack speed is at max.`
        : `Move +${moveGain} faster (max 8.8) and cut cooldowns by 5%.`;
    }
  }
}

/**
 * Renders the icon for one of the 5 core stats.
 */
function CoreStatIcon({ stat }: { stat: StatAllocationKey }) {
  if (stat === "health") return <Heart aria-hidden="true" size={16} />;
  if (stat === "mana") return <Droplet aria-hidden="true" size={16} />;
  if (stat === "defense") return <Shield aria-hidden="true" size={16} />;
  if (stat === "attack") return <Swords aria-hidden="true" size={16} />;
  return <Wind aria-hidden="true" size={16} />;
}

/**
 * Renders the big visual character stage on the left, grounded on a stone pad
 * with live evolution visuals (Ember horns, Frost shards, Verdant antlers).
 */
function CharacterVisualStage({
  affinityPath,
  characterScale,
  characterSrc,
  evolutionFormId,
}: {
  affinityPath: AffinityPath | null;
  characterScale: number;
  characterSrc: string;
  evolutionFormId?: string | null;
}) {
  const displayScale = Math.min(1.42, Math.max(0.86, characterScale));

  return (
    <div
      className={styles.stageFigureWrap}
      data-affinity={affinityPath ?? "none"}
    >
      {affinityPath === "frost" ? (
        <div aria-hidden="true" className={styles.stageFrostOrbit}>
          <Snowflake className={styles.orbitShardA} size={18} />
          <Snowflake className={styles.orbitShardB} size={16} />
          <Snowflake className={styles.orbitShardC} size={14} />
        </div>
      ) : null}

      <div
        className={styles.stageSprite}
        style={{ transform: `scale(${displayScale})` }}
      >
        {characterSrc === THE_WANDERERS_HERO_PORTRAIT_SRC ||
        characterSrc.includes("/the-wanderers/hero") ? (
          <HeroIdleStageSprite
            alt="Wanderer character"
            idleSpec={getHeroIdlePreviewForEvolution(
              affinityPath,
              evolutionFormId,
            )}
            key={evolutionFormId ?? affinityPath ?? "base"}
          />
        ) : (
          <Image
            alt="Wanderer character"
            height={208}
            src={characterSrc}
            unoptimized={true}
            width={208}
          />
        )}
      </div>

      <div aria-hidden="true" className={styles.stageFloorPad} />
    </div>
  );
}

/**
 * Visual-first Character Inspection Sheet:
 * - Left pane: big grounded character visual, stage/evolution badge, HP/MP/XP.
 * - Right pane: 5 direct stats in order (Health, Mana, Defense, Attack, Speed)
 *   with staged `+`/`-` allocation, Undo, and Confirm (permanently saved once confirmed).
 * @param props - Live HUD snapshot, sprite URL, confirm & close callbacks
 * @returns Accessible two-column character inspection dialog
 */
export function CharacterSheetModal({
  characterSrc,
  hud,
  onClose,
  onConfirmStats,
}: CharacterSheetModalProps) {
  const [pending, setPending] = useState<AllocatedStats>(EMPTY_ALLOCATED_STATS);
  const activeTier = Math.min(
    3,
    Math.max(1, hud.evolutionTier ?? 1),
  ) as ActiveEvolutionTier;
  const evoSpec = hud.affinityPath
    ? getEvolutionTierSpec(
        hud.affinityPath,
        activeTier,
        hud.evolutionFormId,
        hud.evolutionTier2FormId,
        hud.evolutionTier3FormId,
      )
    : null;
  const pendingTotal = sumAllocatedStats(pending);
  const hasPending = pendingTotal > 0;
  const remainingPoints = Math.max(0, hud.unspentStatPoints - pendingTotal);
  const hasUnspent = hud.unspentStatPoints > 0;
  const canAddMore = remainingPoints > 0;
  const exceedsBalance = pendingTotal > hud.unspentStatPoints;
  const stagedPreview = previewStatAllocations(hud, pending);

  const handleStageAdd = (stat: StatAllocationKey) => {
    if (!canAddMore) return;
    setPending((current) => ({
      ...current,
      [stat]: current[stat] + 1,
    }));
  };

  const handleStageUndo = (stat: StatAllocationKey) => {
    setPending((current) => {
      if (current[stat] <= 0) return current;
      return {
        ...current,
        [stat]: current[stat] - 1,
      };
    });
  };

  const handleUndoAll = () => {
    setPending(EMPTY_ALLOCATED_STATS);
  };

  const handleConfirm = () => {
    if (!hasPending || exceedsBalance) return;
    onConfirmStats(pending);
    setPending(EMPTY_ALLOCATED_STATS);
  };

  const ptsChipLabel = hasPending
    ? `${remainingPoints} left · ${pendingTotal} pending`
    : `${hud.unspentStatPoints} pts`;
  let confirmHint = "Earn more points by leveling up.";
  if (hasPending) {
    confirmHint = exceedsBalance
      ? "Points changed — undo to match balance."
      : "Locked once confirmed.";
  } else if (hasUnspent) {
    confirmHint = "Stage points with + above.";
  }

  const hpPct =
    hud.maxHealth > 0 ? Math.min(100, (hud.health / hud.maxHealth) * 100) : 0;
  const mpPct =
    hud.maxMana > 0 ? Math.min(100, (hud.mana / hud.maxMana) * 100) : 0;
  const xpPct =
    hud.xpToNextLevel > 0
      ? Math.min(100, (hud.xp / hud.xpToNextLevel) * 100)
      : 0;
  const evoChips = evoSpec ? buildEvolutionStatChips(evoSpec) : [];

  return (
    <div
      aria-labelledby="wanderers-sheet-title"
      className={styles.inspectModal}
      id="journal-panel"
      role="tabpanel"
    >
      {/* LEFT PANE — Big grounded character visual & core vitals */}
      <aside className={styles.inspectLeft}>
        <div className={styles.inspectIdentity}>
          <span className={styles.inspectLevelPill}>Level {hud.level}</span>
          <h2 className={styles.inspectName} id="wanderers-sheet-title">
            {evoSpec ? evoSpec.name : "Wanderer"}
          </h2>
        </div>

        <CharacterVisualStage
          affinityPath={hud.affinityPath}
          characterScale={hud.characterScale}
          characterSrc={characterSrc}
          evolutionFormId={hud.evolutionFormId}
        />

        {evoSpec ? (
          <div
            className={styles.inspectEvoCard}
            style={
              {
                "--evo-accent": evoSpec.color,
                "--evo-bg": evoSpec.accentBg,
              } as CSSProperties
            }
          >
            <div className={styles.inspectEvoHeader}>
              <span className={styles.inspectEvoBadge}>
                Tier {["", "I", "II", "III"][evoSpec.tier]}
              </span>
              <span className={styles.inspectEvoTagline}>
                {evoSpec.tagline}
              </span>
            </div>
            <div className={styles.inspectEvoChips}>
              {evoChips.map((chip) => (
                <span className={styles.inspectEvoChip} key={chip}>
                  {chip}
                </span>
              ))}
            </div>
          </div>
        ) : null}

        <div className={styles.inspectBars}>
          <div className={styles.miniBarRow}>
            <Heart aria-hidden="true" color="#ef455f" size={16} />
            <b>HP</b>
            <div className={styles.miniTrack}>
              <div
                className={styles.miniFillHp}
                style={{ width: `${hpPct}%` }}
              />
            </div>
            <span>
              {Math.floor(hud.health)}/{hud.maxHealth}
            </span>
          </div>
          <div className={styles.miniBarRow}>
            <Droplet aria-hidden="true" color="#3989ee" size={16} />
            <b>MP</b>
            <div className={styles.miniTrack}>
              <div
                className={styles.miniFillMp}
                style={{ width: `${mpPct}%` }}
              />
            </div>
            <span>
              {Math.floor(hud.mana)}/{hud.maxMana}
            </span>
          </div>
          <div className={styles.miniBarRow}>
            <Sparkles aria-hidden="true" color="#eab308" size={16} />
            <b>XP</b>
            <div className={styles.miniTrack}>
              <div
                className={styles.miniFillXp}
                style={{ width: `${xpPct}%` }}
              />
            </div>
            <span>
              {hud.xp}/{hud.xpToNextLevel}
            </span>
          </div>
        </div>
      </aside>

      {/* RIGHT PANE — Unified 5-stat allocation list + Relics & Powers slots */}
      <div className={styles.inspectRight}>
        <div className={styles.inspectTopBar}>
          <span
            aria-live="polite"
            className={styles.ptsChip}
            data-pending={hasPending}
            data-ready={hasUnspent || hasPending}
          >
            <Sparkles aria-hidden="true" size={16} />
            {ptsChipLabel}
          </span>
          <button
            aria-label="Close character sheet"
            className={styles.sheetClose}
            onClick={onClose}
            type="button"
          >
            <X size={18} />
          </button>
        </div>
        <div className={styles.statRowList}>
          {STAT_ROWS.map(({ key, label, field, color }) => {
            const current = statValue(hud[field]);
            const stagedCount = pending[key];
            let previewNext: number | null = null;
            if (stagedCount > 0) {
              previewNext = statValue(stagedPreview.nextStats[field]);
            } else if (!hasPending && hasUnspent) {
              previewNext = statValue(
                previewStatPoint(hud, key).nextStats[field],
              );
            }
            const defenseDrPct =
              key === "defense"
                ? Math.round(armorDamageReductionRatio(current) * 100)
                : null;
            const stagedDefenseDrPct =
              key === "defense" && stagedCount > 0
                ? Math.round(
                    armorDamageReductionRatio(stagedPreview.nextStats.defense) *
                      100,
                  )
                : null;
            let labelSuffix = "";
            if (defenseDrPct !== null && stagedDefenseDrPct !== null) {
              labelSuffix = ` (${defenseDrPct}% → ${stagedDefenseDrPct}% DR)`;
            } else if (defenseDrPct !== null) {
              labelSuffix = ` (${defenseDrPct}% DR)`;
            }
            return (
              <div
                className={styles.statRow}
                data-staged={stagedCount > 0}
                key={key}
                style={{ "--stat": color } as CSSProperties}
              >
                <span className={styles.statRowIcon}>
                  <CoreStatIcon stat={key} />
                </span>
                <div className={styles.statRowLabel}>
                  <strong>
                    {label}
                    {labelSuffix}
                    {stagedCount > 0 ? (
                      <em className={styles.statStagedBadge}>+{stagedCount}</em>
                    ) : null}
                  </strong>
                  <small>
                    {getStatDescription(
                      key,
                      hud,
                      canAddMore,
                      stagedPreview.nextAllocated.speed,
                      stagedPreview.nextStats.moveSpeed,
                    )}
                  </small>
                </div>
                <div className={styles.statRowValue}>
                  <strong key={current}>{current}</strong>
                  {previewNext !== null && (
                    <span>
                      <ArrowRight aria-hidden="true" size={14} />
                      {previewNext}
                    </span>
                  )}
                </div>
                {(hasUnspent || stagedCount > 0) && (
                  <div className={styles.statRowActions}>
                    {stagedCount > 0 ? (
                      <button
                        aria-label={`Undo 1 point from ${label}`}
                        className={styles.attrUndoBtn}
                        onClick={() => handleStageUndo(key)}
                        title={`Undo 1 point from ${label}`}
                        type="button"
                      >
                        <Minus size={16} strokeWidth={3} />
                      </button>
                    ) : null}
                    <button
                      aria-label={`Stage +1 ${label}`}
                      className={styles.attrPlusBtn}
                      disabled={!canAddMore}
                      onClick={() => handleStageAdd(key)}
                      title={
                        canAddMore
                          ? `Stage +1 ${label} (confirm to save)`
                          : "No stat points left — undo or confirm"
                      }
                      type="button"
                    >
                      <Plus size={19} strokeWidth={3} />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <div
          className={styles.statConfirmBar}
          data-active={hasPending}
          role="status"
        >
          <span className={styles.statConfirmHint}>{confirmHint}</span>
          <div className={styles.statConfirmButtons}>
            <button
              className={styles.statResetBtn}
              disabled={!hasPending}
              onClick={handleUndoAll}
              type="button"
            >
              <RotateCcw aria-hidden="true" size={14} />
              Undo
            </button>
            <button
              className={styles.statConfirmBtn}
              disabled={!hasPending || exceedsBalance}
              onClick={handleConfirm}
              type="button"
            >
              <Check aria-hidden="true" size={15} strokeWidth={3} />
              {hasPending ? `Confirm (+${pendingTotal})` : "Confirm"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
