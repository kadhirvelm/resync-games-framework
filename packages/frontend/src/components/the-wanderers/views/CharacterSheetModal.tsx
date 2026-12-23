/** @jsxRuntime automatic */
/** @jsxImportSource react */
"use client";

import {
  ArrowRight,
  Droplet,
  Heart,
  Plus,
  Shield,
  Snowflake,
  Sparkles,
  Swords,
  Wind,
  X,
} from "lucide-react";
import Image from "next/image";
import type { CSSProperties } from "react";
import {
  getHeroIdlePreviewForEvolution,
  THE_WANDERERS_HERO_PORTRAIT_SRC,
} from "../data/heroVisualSet";
import type { AffinityPath } from "../data/regionContent";
import {
  type ActiveEvolutionTier,
  getEvolutionTierSpec,
  previewStatPoint,
  type StatAllocationKey,
} from "../logic/gameplayLoop";
import { armorDamageReductionRatio } from "../logic/wildsRun";
import styles from "../TheWanderersExperience.module.scss";
import { HeroIdleStageSprite } from "./EvolutionChoiceModal";
import type { WandererHudSnapshot } from "./GridPlaneCanvas";

interface CharacterSheetModalProps {
  characterSrc: string;
  hud: WandererHudSnapshot;
  itemIconUrls?: Readonly<Record<string, string>>;
  onAllocateStat: (stat: StatAllocationKey) => void;
  onClose: () => void;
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
  const displayScale = Math.min(1.22, Math.max(0.86, characterScale));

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
 *   with inline `+` allocation & live before→after previews.
 * @param props - Live HUD snapshot, sprite URL, stat allocation & close callbacks
 * @returns Accessible two-column character inspection dialog
 */
export function CharacterSheetModal({
  characterSrc,
  hud,
  onAllocateStat,
  onClose,
}: CharacterSheetModalProps) {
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
  const hasPoints = hud.unspentStatPoints > 0;

  const hpPct =
    hud.maxHealth > 0 ? Math.min(100, (hud.health / hud.maxHealth) * 100) : 0;
  const mpPct =
    hud.maxMana > 0 ? Math.min(100, (hud.mana / hud.maxMana) * 100) : 0;
  const xpPct =
    hud.xpToNextLevel > 0
      ? Math.min(100, (hud.xp / hud.xpToNextLevel) * 100)
      : 0;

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
            data-ready={hasPoints}
          >
            <Sparkles aria-hidden="true" size={16} />
            {hud.unspentStatPoints} pts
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
            const next = hasPoints
              ? statValue(previewStatPoint(hud, key).nextStats[field])
              : null;
            const defenseDrPct =
              key === "defense"
                ? Math.round(armorDamageReductionRatio(current) * 100)
                : null;
            return (
              <div
                className={styles.statRow}
                key={key}
                style={{ "--stat": color } as CSSProperties}
              >
                <span className={styles.statRowIcon}>
                  <CoreStatIcon stat={key} />
                </span>
                <div className={styles.statRowLabel}>
                  <strong>
                    {label}
                    {defenseDrPct !== null ? ` (${defenseDrPct}% DR)` : ""}
                  </strong>
                </div>
                <div className={styles.statRowValue}>
                  <strong key={current}>{current}</strong>
                  {next !== null && (
                    <span>
                      <ArrowRight aria-hidden="true" size={14} />
                      {next}
                    </span>
                  )}
                </div>
                {hasPoints && (
                  <button
                    aria-label={`Increase ${label} from ${current} to ${next}`}
                    className={styles.attrPlusBtn}
                    onClick={() => onAllocateStat(key)}
                    type="button"
                  >
                    <Plus size={19} strokeWidth={3} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
