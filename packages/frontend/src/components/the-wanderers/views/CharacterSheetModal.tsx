/** @jsxRuntime automatic */
/** @jsxImportSource react */
"use client";

import {
  ArrowRight,
  Clover,
  Droplet,
  Flame,
  Gem,
  Heart,
  Leaf,
  Plus,
  Shield,
  Snowflake,
  Sparkles,
  Sun,
  Swords,
  Wind,
  X,
} from "lucide-react";
import Image from "next/image";
import { type CSSProperties, useState } from "react";
import {
  type AffinityPath,
  EVOLUTION_CHOICES,
  getCharacterVisualStage,
  REGION_ITEM_SPAWNS,
} from "../data/regionContent";
import {
  type CollectedItemDefinition,
  INK_NOVA_COOLDOWN_SECONDS,
  INK_NOVA_MANA_COST,
  previewStatPoint,
  type StatAllocationKey,
} from "../logic/gameplayLoop";
import { DEFAULT_WANDERER_CONFIG } from "../logic/wandererSimulation";
import styles from "../TheWanderersExperience.module.scss";
import type { WandererHudSnapshot } from "./GridPlaneCanvas";

interface CharacterSheetModalProps {
  characterSrc: string;
  hud: WandererHudSnapshot;
  itemIconUrls?: Readonly<Record<string, string>>;
  onAllocateStat: (stat: StatAllocationKey) => void;
  onClose: () => void;
}

/**
 * Renders a collected relic's custom `iconUrl` when safe and loaded, falling
 * back cleanly to the matching Lucide icon on missing or broken URLs.
 */
function RelicSlotIcon({
  fallbackIcon: FallbackIcon,
  iconUrl,
}: {
  fallbackIcon: typeof Gem;
  iconUrl?: string;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const isSafeUrl =
    typeof iconUrl === "string" &&
    iconUrl.trim().length > 0 &&
    !iconUrl.trim().toLowerCase().startsWith("data:");
  if (!isSafeUrl || failedUrl === iconUrl) {
    return <FallbackIcon aria-hidden="true" size={22} />;
  }
  return (
    // biome-ignore lint/performance/noImgElement: dynamic runtime rendition URL from content release
    <img
      alt=""
      aria-hidden="true"
      height={26}
      onError={() => setFailedUrl(iconUrl)}
      src={iconUrl}
      style={{ borderRadius: 4, objectFit: "contain" }}
      width={26}
    />
  );
}

const STAT_ROWS = [
  { color: "#f67778", field: "maxHealth", key: "health", label: "Health" },
  { color: "#65bafa", field: "maxMana", key: "mana", label: "Mana" },
  { color: "#b1a2ee", field: "defense", key: "defense", label: "Defense" },
  { color: "#ffae51", field: "attackDamage", key: "attack", label: "Attack" },
  { color: "#6ad5aa", field: "moveSpeed", key: "speed", label: "Speed" },
] as const;

/** Describe the combat payoff of each stat, even when no points are left. */
function statHint(key: StatAllocationKey, hud: WandererHudSnapshot) {
  switch (key) {
    case "health":
      return hud.unspentStatPoints
        ? "Raise max HP and heal 25 now."
        : "How much damage you can take.";
    case "mana":
      return hud.unspentStatPoints
        ? "Gain 25 MP now and recover 4 more per second."
        : `Fuel dodges and spells. Recover ${hud.manaRegenPerSecond} MP/s.`;
    case "defense":
      return "Reduces each hit to a minimum of 2 damage.";
    case "attack":
      return "Hit harder with punches and powers.";
    case "speed":
      return hud.allocatedStats.speed >= 5
        ? "Move faster. Punch speed is at its limit."
        : "Move faster and punch more often.";
  }
}

/** Format fractional speed without hiding half steps. */
function statValue(value: number) {
  return Number(value.toFixed(2));
}

/**
 * Renders the icon glyph for a chosen evolution affinity.
 */
function EvolutionGlyph({ affinity }: { affinity: AffinityPath }) {
  if (affinity === "ember") return <Flame aria-hidden="true" size={22} />;
  if (affinity === "frost") return <Snowflake aria-hidden="true" size={22} />;
  return <Leaf aria-hidden="true" size={22} />;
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
 * Icon slot with a floating sketchbook popover anchored above it on hover/focus.
 */
function PopoverIconSlot({
  accent,
  bg,
  detail,
  icon,
  subtitle,
  title,
}: {
  accent: string;
  bg: string;
  detail: string;
  icon: React.ReactNode;
  subtitle?: string;
  title: string;
}) {
  return (
    <div className={styles.slotWrap}>
      <button
        aria-label={`${title}: ${detail}`}
        className={styles.filledIconSlot}
        style={{ background: bg, borderColor: accent, color: accent }}
        type="button"
      >
        {icon}
      </button>
      <div
        className={styles.slotPopover}
        role="tooltip"
        style={{ borderTopColor: accent }}
      >
        <strong>{title}</strong>
        <span>{detail}</span>
        {subtitle ? <p>{subtitle}</p> : null}
      </div>
    </div>
  );
}

/**
 * Renders the big visual character stage on the left, grounded on a stone pad
 * with live evolution visuals (Ember horns, Frost shards, Verdant antlers).
 */
function CharacterVisualStage({
  affinityPath,
  characterScale,
  characterSrc,
}: {
  affinityPath: AffinityPath | null;
  characterScale: number;
  characterSrc: string;
}) {
  const displayScale = Math.min(1.22, Math.max(0.86, characterScale));

  return (
    <div
      className={styles.stageFigureWrap}
      data-affinity={affinityPath ?? "none"}
    >
      <svg
        aria-hidden="true"
        className={styles.landscape}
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
      {affinityPath === "ember" ? (
        <div aria-hidden="true" className={styles.stageEmberCrown}>
          <Flame size={28} />
        </div>
      ) : null}
      {affinityPath === "frost" ? (
        <div aria-hidden="true" className={styles.stageFrostOrbit}>
          <Snowflake className={styles.orbitShardA} size={18} />
          <Snowflake className={styles.orbitShardB} size={16} />
          <Snowflake className={styles.orbitShardC} size={14} />
        </div>
      ) : null}
      {affinityPath === "verdant" ? (
        <div aria-hidden="true" className={styles.stageVerdantCrown}>
          <Leaf className={styles.antlerLeft} size={22} />
          <Leaf className={styles.antlerRight} size={22} />
        </div>
      ) : null}

      <div
        className={styles.stageSprite}
        style={{ transform: `scale(${displayScale})` }}
      >
        <Image
          alt="Wanderer character"
          height={208}
          src={characterSrc}
          unoptimized={true}
          width={208}
        />
      </div>

      <div aria-hidden="true" className={styles.stageFloorPad} />
    </div>
  );
}

/**
 * Visual-first Character Inspection Sheet:
 * - Left pane: big grounded character visual, stage/evolution badge, HP/MP/XP.
 * - Right pane: 5 direct stats in order (Health, Mana, Defense, Attack, Speed)
 *   with inline `+` allocation & live before→after previews, plus Relics & Powers
 *   icon slots with floating hover popovers.
 * @param props - Live HUD snapshot, sprite URL, stat allocation & close callbacks
 * @returns Accessible two-column character inspection dialog
 */
export function CharacterSheetModal({
  characterSrc,
  hud,
  itemIconUrls,
  onAllocateStat,
  onClose,
}: CharacterSheetModalProps) {
  const stage = getCharacterVisualStage(hud.level);
  const evoOption = EVOLUTION_CHOICES.find((e) => e.id === hud.affinityPath);
  const hasInkNova = hud.unlockedAbilities.includes("ink-nova");
  const totalItemSlots = Math.max(
    REGION_ITEM_SPAWNS.length,
    hud.collectedItems.length,
  );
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
    <div className={styles.menuBackdrop}>
      <button
        aria-label="Close character sheet"
        className={styles.menuDismiss}
        onClick={onClose}
        tabIndex={-1}
        type="button"
      />
      <div
        aria-labelledby="wanderers-sheet-title"
        aria-modal="true"
        className={styles.inspectModal}
        role="dialog"
      >
        {/* LEFT PANE — Big grounded character visual & core vitals */}
        <aside className={styles.inspectLeft}>
          <div className={styles.inspectIdentity}>
            <span className={styles.inspectLevelPill}>Level {hud.level}</span>
            <h2 className={styles.inspectName} id="wanderers-sheet-title">
              {evoOption ? evoOption.name : stage.label.split("·")[1]?.trim()}
            </h2>
            {evoOption ? (
              <span
                className={styles.inspectPathBadge}
                style={{
                  background: evoOption.accentBg,
                  borderColor: evoOption.color,
                  color: "#263349",
                }}
              >
                {evoOption.scaleLabel}
              </span>
            ) : (
              <span className={styles.inspectStageSub}>
                Stage {hud.visualStage}
              </span>
            )}
          </div>

          <CharacterVisualStage
            affinityPath={hud.affinityPath}
            characterScale={hud.characterScale}
            characterSrc={characterSrc}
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
            <h3>Stats</h3>
            <span
              aria-live="polite"
              className={styles.ptsChip}
              data-ready={hasPoints}
            >
              <Sparkles aria-hidden="true" size={16} />
              {hud.unspentStatPoints}{" "}
              {hud.unspentStatPoints === 1 ? "point" : "points"} available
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
                    <strong>{label}</strong>
                    <small>{statHint(key, hud)}</small>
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

          {/* Icon Slots: Relics + Powers with hover popovers directly over each item */}
          <div className={styles.slotColumns}>
            <section className={styles.inspectBlock}>
              <div className={styles.inspectBlockHead}>
                <span>
                  Relics {hud.collectedItems.length}/{totalItemSlots}
                </span>
              </div>
              <div className={styles.iconSlotRow}>
                {(() => {
                  const seenCounts = new Map<string, number>();
                  const slotKeys = Array.from(
                    { length: totalItemSlots },
                    (_, slotIdx) => {
                      const entry = hud.collectedItems[slotIdx] as
                        | CollectedItemDefinition
                        | undefined;
                      if (!entry) {
                        const spawn = REGION_ITEM_SPAWNS[slotIdx];
                        return {
                          item: undefined,
                          key: `empty-${spawn?.id ?? `extra-${slotIdx}`}`,
                        };
                      }
                      const count = (seenCounts.get(entry.id) ?? 0) + 1;
                      seenCounts.set(entry.id, count);
                      return {
                        item: entry,
                        key: count === 1 ? entry.id : `${entry.id}#${count}`,
                      };
                    },
                  );
                  return slotKeys.map(({ item, key }) => {
                    if (!item) {
                      return (
                        <div
                          aria-hidden="true"
                          className={styles.emptyIconSlot}
                          key={key}
                        />
                      );
                    }
                    const RelicIcon =
                      {
                        "clover-locket": Clover,
                        "iron-rebar-blade": Swords,
                        "sunstone-core": Sun,
                      }[item.id] ?? Gem;
                    const resolvedIconUrl =
                      item.iconUrl ?? itemIconUrls?.[item.id];
                    return (
                      <PopoverIconSlot
                        accent={item.color}
                        bg={`${item.color}22`}
                        detail={item.shortTag}
                        icon={
                          <RelicSlotIcon
                            fallbackIcon={RelicIcon}
                            iconUrl={resolvedIconUrl}
                          />
                        }
                        key={key}
                        subtitle={item.flavor}
                        title={item.name}
                      />
                    );
                  });
                })()}
              </div>
            </section>

            <section className={styles.inspectBlock}>
              <div className={styles.inspectBlockHead}>
                <span>Powers</span>
              </div>
              <div className={styles.iconSlotRow}>
                <PopoverIconSlot
                  accent="#3989ee"
                  bg="#e0f2fe"
                  detail={`i-frames · ${DEFAULT_WANDERER_CONFIG.dodgeManaCost} MP · ${DEFAULT_WANDERER_CONFIG.dodgeCooldownSeconds}s CD`}
                  icon={<Shield aria-hidden="true" size={21} />}
                  title="Dodge [Space]"
                />

                {hasInkNova ? (
                  <PopoverIconSlot
                    accent="#a855f7"
                    bg="#f3e8ff"
                    detail={`${hud.inkNovaDamage} DMG radial burst · ${INK_NOVA_MANA_COST} MP · ${INK_NOVA_COOLDOWN_SECONDS}s CD`}
                    icon={<Sparkles aria-hidden="true" size={21} />}
                    title="Ink Nova [1]"
                  />
                ) : (
                  <div
                    aria-hidden="true"
                    className={styles.emptyIconSlot}
                    title="Find the Ink Nova Altar"
                  />
                )}

                {evoOption ? (
                  <PopoverIconSlot
                    accent={evoOption.color}
                    bg={evoOption.accentBg}
                    detail={evoOption.mechanicalNote}
                    icon={<EvolutionGlyph affinity={evoOption.id} />}
                    title={evoOption.name}
                  />
                ) : (
                  <div
                    aria-hidden="true"
                    className={styles.emptyIconSlot}
                    title="Find the Evolution Altar"
                  />
                )}
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
