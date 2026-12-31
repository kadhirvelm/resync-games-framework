"use client";

import {
  ArrowLeft,
  BookOpen,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Crown,
  Gem,
  GitFork,
  Search,
  Skull,
  Sparkles,
  Star,
  Swords,
  X,
} from "lucide-react";
import Image from "next/image";
import {
  type CSSProperties,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { getHeroIdlePreviewForEvolution } from "../data/heroVisualSet";
import { getEvolutionOrbVisualPath } from "../data/pickupVisualSet";
import {
  COMPENDIUM_CATALOG_BY_CATEGORY,
  COMPENDIUM_CATALOG_BY_ID,
  type CompendiumCatalogEntry,
  type CompendiumCategory,
  type CompendiumDiscoveryState,
  type CompendiumEntryProgress,
  type CompendiumState,
  getCompendiumEntryState,
  summarizeCompendiumProgress,
} from "../logic/compendium";
import {
  browseChapter,
  recentPages,
  relatedGear,
  type Shelf,
} from "../logic/compendium/browse";
import { evolutionRoute, gemLabel } from "../logic/compendium/evolutionTree";
import styles from "./CompendiumModal.module.scss";
import { HeroIdleStageSprite } from "./EvolutionChoiceModal";
import { EvolutionGemTree } from "./EvolutionGemTree";
import { FacetedGemIcon } from "./WeaponForgeModal";

/** Props for the Storybook Wanderer's Compendium field-guide view. */
export interface CompendiumModalProps {
  /** Persisted Compendium state for the active save slot. */
  compendium: CompendiumState;
  /** Callback to return to the Escape/Pause menu. */
  onBack: () => void;
  /** Callback to close the entire Escape menu and resume gameplay. */
  onClose: () => void;
  /** Callback invoked when the player clicks `"Mark all read"`. */
  onMarkAllViewed: (category?: CompendiumCategory) => void;
  /** Callback invoked when the player selects an unviewed entry to clear its `"NEW"` badge. */
  onMarkViewed: (entryId: string) => void;
}

interface CategoryTabMeta {
  Icon: typeof Swords;
  id: CompendiumCategory;
  label: string;
}

const CATEGORY_TABS: readonly CategoryTabMeta[] = [
  { Icon: Swords, id: "weapons", label: "Weapons" },
  { Icon: Gem, id: "gems", label: "Gems" },
  { Icon: Sparkles, id: "evolutions", label: "Evolutions" },
  { Icon: Skull, id: "enemies", label: "Enemies" },
  { Icon: Crown, id: "relics", label: "Relics" },
];

interface FilterOption {
  id: string;
  label: string;
}

const CATEGORY_FILTERS: Record<CompendiumCategory, readonly FilterOption[]> = {
  enemies: [
    { id: "all", label: "All" },
    { id: "floor-1", label: "Floor 1" },
    { id: "floor-2", label: "Floor 2" },
    { id: "floor-3", label: "Floor 3" },
    { id: "floor-4", label: "Floor 4" },
    { id: "boss", label: "Bosses" },
  ],
  evolutions: [
    { id: "all", label: "All" },
    { id: "ember", label: "Ember" },
    { id: "frost", label: "Frost" },
    { id: "verdant", label: "Earth" },
  ],
  gems: [
    { id: "all", label: "All" },
    { id: "melee", label: "Melee" },
    { id: "ranged", label: "Ranged" },
    { id: "beam", label: "Beam" },
    { id: "universal", label: "Universal" },
  ],
  relics: [
    { id: "all", label: "All" },
    { id: "rare", label: "Rare" },
    { id: "relic", label: "Relic" },
  ],
  weapons: [
    { id: "all", label: "All" },
    { id: "melee", label: "Melee" },
    { id: "ranged", label: "Ranged" },
    { id: "beam", label: "Beam" },
  ],
};

const CHAPTERS = {
  enemies: { paper: "#ffc7ba", scene: "tower" },
  evolutions: { paper: "#e0ccff", scene: "character" },
  gems: { paper: "#bceafa", scene: "boosts" },
  relics: { paper: "#ffe789", scene: "pack" },
  weapons: { paper: "#ffd6a3", scene: "weapon" },
};

/** Number pages within a chapter, even after sorting and filtering. */
function pageNumber(entry: CompendiumCatalogEntry) {
  return String(
    COMPENDIUM_CATALOG_BY_CATEGORY[entry.category].indexOf(entry) + 1,
  ).padStart(2, "0");
}

/**
 * Renders the visual centerpiece or tile icon according to discovery state:
 * - `"unseen"`: `?` mystery emblem
 * - `"seen"`: flat dark-ink silhouette
 * - `"recorded"`: full hand-drawn art / faceted gem crystal
 */
function EntryArtwork({
  entry,
  size,
  state,
}: {
  entry: CompendiumCatalogEntry;
  size: "stage" | "tile";
  state: CompendiumDiscoveryState;
}) {
  if (state === "unseen") {
    return (
      <span
        aria-hidden="true"
        className={size === "stage" ? styles.mysteryGlyph : styles.tileMystery}
      >
        ?
      </span>
    );
  }

  const isSilhouette = state === "seen";

  if (entry.evolution && size === "stage" && !isSilhouette)
    return (
      <HeroIdleStageSprite
        alt={entry.name}
        idleSpec={getHeroIdlePreviewForEvolution(
          entry.evolution.affinity,
          entry.evolution.formId,
        )}
      />
    );
  const dim = size === "stage" ? 132 : 54;
  if (entry.gem)
    return (
      <span className={isSilhouette ? styles.stageArtSilhouette : undefined}>
        <FacetedGemIcon
          color={entry.accentColor}
          cut={entry.gem.cut}
          size={dim}
        />
      </span>
    );
  if (entry.imageUrl)
    return (
      <Image
        alt=""
        className={`${size === "stage" ? styles.stageArt : styles.tileArt} ${isSilhouette ? styles.stageArtSilhouette : ""}`}
        draggable={false}
        height={dim}
        src={entry.imageUrl}
        unoptimized={true}
        width={dim}
      />
    );
  const FallbackIcon = entry.enemy?.enemyTier === "boss" ? Crown : Skull;
  return (
    <FallbackIcon
      aria-hidden="true"
      color={isSilhouette ? "#263349" : entry.accentColor}
      opacity={isSilhouette ? 0.8 : 1}
      size={size === "stage" ? 56 : 28}
      strokeWidth={2.2}
    />
  );
}

/** Check whether the veteran note has opened. */
function isEntryMastered(
  entry: CompendiumCatalogEntry,
  progress: CompendiumEntryProgress | undefined,
): boolean {
  if (!entry.enemy || progress?.state !== "recorded") return false;
  return progress.count >= entry.enemy.masteryThreshold;
}

/** Keep the exact route visible even for an unclaimed gem. */
function GemRoute({
  book,
  entry,
  jump,
}: {
  book: CompendiumState;
  entry: CompendiumCatalogEntry;
  jump: (id: string) => void;
}) {
  const route = evolutionRoute(entry);
  return (
    <div className={styles.route}>
      {route.map((node, i) => {
        const form = node.evolution;
        if (!form) return null;
        return (
          <button
            aria-current={entry === node ? "step" : undefined}
            key={node.id}
            onClick={() => jump(node.id)}
            type="button"
          >
            {i > 0 && <ChevronRight size={14} />}
            {book.entries[node.id] ? (
              <Image
                alt=""
                height={36}
                src={getEvolutionOrbVisualPath(form.affinity, form.formId)}
                unoptimized={true}
                width={36}
              />
            ) : (
              <b>?</b>
            )}
            <small>Lv. {form.unlockLevel}</small>
            {gemLabel(book, node)}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Left-page detail inspector showing non-spoiler clues for unseen entries,
 * flat silhouettes for encountered entries, and rich stats/lineage/mastery
 * field notes for recorded entries.
 */
function CompendiumInspector({
  compendium,
  entry,
  onJumpToEntry,
}: {
  compendium: CompendiumState;
  entry: CompendiumCatalogEntry | null;
  onJumpToEntry: (entryId: string) => void;
}) {
  const related = entry ? relatedGear(compendium, entry) : [];
  const progress = entry ? compendium.entries[entry.id] : undefined;
  const state: CompendiumDiscoveryState = entry
    ? getCompendiumEntryState(compendium, entry.id)
    : "unseen";
  const mastered = entry ? isEntryMastered(entry, progress) : false;

  const labels = {
    recorded: "Recorded",
    seen: "Sighted",
    unseen: "Undiscovered",
  };
  const tones = {
    recorded: styles.stateRecorded,
    seen: styles.stateSeen,
    unseen: styles.stateUnseen,
  };
  const stateLabel = mastered ? "Mastered" : labels[state];
  const statePillClass = mastered ? styles.stateMastered : tones[state];
  const categoryLabel = entry
    ? (CATEGORY_TABS.find((t) => t.id === entry.category)?.label ?? "Entry")
    : "Compendium";

  const stageStyle = {
    "--entry-bg": state === "recorded" ? entry?.accentBg : "#fff0bc",
    "--scene": `url(/the-wanderers/ui/${CHAPTERS[entry?.category ?? "weapons"].scene}-stage-bg.webp)`,
  } as CSSProperties;

  return (
    <aside className={styles.leftPane}>
      <div className={styles.leftScroll} key={entry?.id}>
        {entry ? (
          <>
            <div className={styles.eyebrowRow}>
              <span className={styles.eyebrowPill}>
                {categoryLabel} · No. {pageNumber(entry)}
              </span>
              <span className={`${styles.statePill} ${statePillClass}`}>
                {mastered ? <Star aria-hidden="true" size={11} /> : null}
                {stateLabel}
              </span>
            </div>

            <h2 className={styles.inspectorTitle}>
              {state === "recorded"
                ? entry.name
                : `Mystery No. ${pageNumber(entry)}`}
            </h2>
            <p className={styles.inspectorSubtitle}>
              {state === "recorded"
                ? entry.subtitle
                : state === "seen" && "One step from a full entry"}
            </p>

            <div className={styles.stageFrame} style={stageStyle}>
              <span aria-hidden="true" className={styles.stageRing}>
                ✦
              </span>
              <EntryArtwork entry={entry} size="stage" state={state} />
            </div>

            {entry.evolution && (
              <GemRoute book={compendium} entry={entry} jump={onJumpToEntry} />
            )}
            <div className={styles.detailCard}>
              {state === "unseen" ? (
                <p className={styles.description}>{entry.mysteryHint}</p>
              ) : null}

              {state === "seen" ? (
                <>
                  <p className={styles.description}>{entry.seenHint}</p>
                </>
              ) : null}

              {state === "recorded" ? (
                <>
                  <p className={styles.description}>{entry.description}</p>

                  {entry.weapon ? (
                    <div className={styles.chipRow}>
                      <span
                        className={`${styles.statChip} ${styles.statChipAccent}`}
                      >
                        {entry.weapon.familyLabel}
                      </span>
                      <span className={styles.statChip}>
                        CD {entry.weapon.baseCooldown.toFixed(2)}s
                      </span>
                      <span className={styles.statChip}>
                        Mana {entry.weapon.baseManaCost}
                      </span>
                    </div>
                  ) : null}

                  {entry.gem ? (
                    <>
                      <div className={styles.chipRow}>
                        <span
                          className={`${styles.statChip} ${styles.statChipAccent}`}
                        >
                          Cut: {entry.gem.cut}
                        </span>
                        {entry.gem.compatibleFamilies.map((fam) => (
                          <span className={styles.statChip} key={fam}>
                            {fam}
                          </span>
                        ))}
                      </div>
                      {entry.gem.reactionHint ? (
                        <p className={styles.flavorQuote}>
                          {entry.gem.reactionHint}
                        </p>
                      ) : null}
                    </>
                  ) : null}

                  {entry.evolution ? (
                    <>
                      {entry.evolution.statSummary.length > 0 ? (
                        <div className={styles.chipRow}>
                          {entry.evolution.statSummary.map((chip) => (
                            <span
                              className={`${styles.statChip} ${styles.statChipAccent}`}
                              key={chip}
                            >
                              {chip}
                            </span>
                          ))}
                        </div>
                      ) : null}

                      <div className={styles.skillBox}>
                        <div className={styles.skillHeader}>
                          {entry.evolution.classAbilityIconUrl ? (
                            <Image
                              alt=""
                              className={styles.skillIcon}
                              height={24}
                              src={entry.evolution.classAbilityIconUrl}
                              unoptimized={true}
                              width={24}
                            />
                          ) : null}
                          <span className={styles.skillName}>
                            Ability: {entry.evolution.classAbilityName}
                          </span>
                        </div>
                        <p className={styles.skillDesc}>
                          {entry.evolution.classAbilityDescription}
                        </p>
                      </div>

                      {entry.evolution.movementName ? (
                        <div className={styles.skillBox}>
                          <span className={styles.skillName}>
                            Movement: {entry.evolution.movementName}
                          </span>
                          <p className={styles.skillDesc}>
                            {entry.evolution.movementDescription}
                          </p>
                        </div>
                      ) : null}
                    </>
                  ) : null}

                  {entry.enemy ? (
                    <div className={styles.masteryBox}>
                      <div className={styles.masteryHeader}>
                        <span>Field Study Mastery</span>
                        <span>
                          {Math.min(
                            progress?.count ?? 0,
                            entry.enemy.masteryThreshold,
                          )}{" "}
                          / {entry.enemy.masteryThreshold} defeated
                        </span>
                      </div>
                      <div className={styles.progressTrack}>
                        <div
                          className={styles.progressFill}
                          style={{
                            width: `${Math.min(
                              100,
                              Math.round(
                                ((progress?.count ?? 0) /
                                  entry.enemy.masteryThreshold) *
                                  100,
                              ),
                            )}%`,
                          }}
                        />
                      </div>
                      {mastered ? (
                        <p className={styles.veteranNote}>
                          {entry.enemy.veteranNote}
                        </p>
                      ) : null}
                    </div>
                  ) : null}

                  {entry.relic ? (
                    <>
                      <div className={styles.chipRow}>
                        {entry.relic.attackBonus !== 0 ? (
                          <span
                            className={`${styles.statChip} ${styles.statChipAccent}`}
                          >
                            +{entry.relic.attackBonus} Attack
                          </span>
                        ) : null}
                        {entry.relic.maxHealthBonus !== 0 ? (
                          <span className={styles.statChip}>
                            +{entry.relic.maxHealthBonus} Max HP
                          </span>
                        ) : null}
                        {entry.relic.moveSpeedBonus !== 0 ? (
                          <span className={styles.statChip}>
                            +{Math.round(entry.relic.moveSpeedBonus * 100)}%
                            Speed
                          </span>
                        ) : null}
                      </div>
                      {entry.relic.flavor ? (
                        <p className={styles.flavorQuote}>
                          “{entry.relic.flavor}”
                        </p>
                      ) : null}
                    </>
                  ) : null}

                  {related.length > 0 && (
                    <>
                      <h4 className={styles.sectionLabel}>
                        {entry.weapon
                          ? "Gems for this family"
                          : "Matching weapon families"}{" "}
                        · {related.length}
                      </h4>
                      <div className={styles.lineageRow}>
                        {related.map((item) => (
                          <button
                            className={styles.lineageNodeBtn}
                            key={item.id}
                            onClick={() => onJumpToEntry(item.id)}
                            type="button"
                          >
                            {item.name}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                  <div className={styles.tallyRow}>
                    {progress?.firstRecordedAt && (
                      <span>
                        Recorded{" "}
                        {new Date(progress.firstRecordedAt).toLocaleDateString(
                          undefined,
                          { day: "numeric", month: "short", year: "numeric" },
                        )}
                      </span>
                    )}
                    {entry.enemy && <span>{progress?.count} defeated</span>}
                    {entry.evolution && <span>Evolved ×{progress?.count}</span>}
                  </div>
                </>
              ) : null}
            </div>
          </>
        ) : (
          <p className={styles.emptyState}>
            Choose another chapter or clear your filters.
          </p>
        )}
      </div>
    </aside>
  );
}

/**
 * Storybook two-page Wanderer's Compendium embedded inside the Escape Menu.
 * Displays Weapons, Gems, Evolutions (with 3 → 9 → 27 lineage chains),
 * Enemies & Bosses (with progressive mastery), and Relics across 3 discovery
 * states (`unseen` `?`, `seen` flat silhouette, `recorded` full field guide).
 * @param props - Compendium state and callbacks
 * @returns Two-column Storybook Compendium panel
 */
export function CompendiumModal({
  compendium,
  onBack,
  onClose,
  onMarkAllViewed,
  onMarkViewed,
}: CompendiumModalProps) {
  const recent = useMemo(() => recentPages(compendium), [compendium]);
  const [category, setCategory] = useState<CompendiumCategory>(
    recent[0]?.category ?? "weapons",
  );
  const [selected, setSelected] = useState<string | undefined>(recent[0]?.id);
  const [treeMode, setTreeMode] = useState(true);
  const [group, setGroup] = useState("all");
  const [shelf, setShelf] = useState<Shelf>("All");
  const [query, setQuery] = useState("");
  const summary = useMemo(
    () => summarizeCompendiumProgress(compendium),
    [compendium],
  );
  const matches = useMemo(
    () => browseChapter(compendium, category, shelf, group, query),
    [category, compendium, group, query, shelf],
  );
  const index = Math.max(
    0,
    matches.findIndex((e) => e.id === selected),
  );
  const current = matches[index];
  const grid = useRef<HTMLDivElement>(null);
  useEffect(() => {
    grid.current
      ?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')
      ?.focus({ preventScroll: true });
  }, []);
  const nextNew = recent.find(
    (e) => e.id !== current?.id && compendium.entries[e.id]?.unviewed,
  );
  const unread = current && compendium.entries[current.id]?.unviewed;
  useEffect(() => {
    if (!current || (category === "evolutions" && treeMode)) return;
    grid.current
      ?.querySelector('[aria-pressed="true"]')
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [current, treeMode, category]);
  useEffect(() => {
    if (current && unread) onMarkViewed(current.id);
  }, [current, onMarkViewed, unread]);

  /** Open a chapter or follow a link without leaving a stale filter active. */
  function openChapter(id: CompendiumCategory, page?: string) {
    setCategory(id);
    setTreeMode(true);
    setShelf("All");
    setGroup("all");
    setQuery("");
    setSelected(page ?? recent.find((e) => e.category === id)?.id);
  }
  /** Move focus and the inspector together across a responsive grid. */
  function step(delta: number) {
    const target = Math.max(0, Math.min(matches.length - 1, index + delta));
    const page = matches[target];
    if (!page) return;
    setSelected(page.id);
    grid.current
      ?.querySelectorAll("button")
      [target]?.focus({ preventScroll: true });
  }
  const chapter = summary.byCategory[category];
  return (
    <div
      className={styles.shell}
      style={{ "--paper": CHAPTERS[category].paper } as CSSProperties}
    >
      <header className={styles.topBar}>
        <button
          aria-label="Back to game menu"
          className={styles.backBtn}
          onClick={onBack}
          type="button"
        >
          <ArrowLeft size={18} />
          <span>Menu</span>
        </button>
        <h2 className={styles.heading} id="wanderers-menu-title">
          <BookOpen size={23} />
          Compendium
        </h2>
        <div className={styles.total}>
          <span>
            {summary.recorded} / {summary.total} recorded
          </span>
          <progress
            aria-label="Collection progress"
            max={summary.total}
            value={summary.recorded}
          />
        </div>
        <button
          aria-label="Resume game"
          className={styles.closeBtn}
          onClick={onClose}
          type="button"
        >
          <X size={19} />
        </button>
      </header>
      <CompendiumInspector
        compendium={compendium}
        entry={current ?? null}
        onJumpToEntry={(id) => {
          const target = COMPENDIUM_CATALOG_BY_ID[id];
          if (target) openChapter(target.category, id);
        }}
      />
      <section aria-label="Compendium index" className={styles.rightPane}>
        <nav aria-label="Chapters" className={styles.categoryRow}>
          {CATEGORY_TABS.map(({ id, label, Icon }) => {
            const count = summary.byCategory[id];
            return (
              <button
                aria-pressed={category === id}
                className={styles.categoryTab}
                key={id}
                onClick={() => openChapter(id)}
                style={{ "--tab": CHAPTERS[id].paper } as CSSProperties}
                type="button"
              >
                <Icon size={21} strokeWidth={2.4} />
                {label}
                <span>
                  {count.recorded}/{count.total}
                </span>
                {count.unviewed > 0 && (
                  <b className={styles.tabNewDot}>{count.unviewed}</b>
                )}
              </button>
            );
          })}
        </nav>
        {category === "evolutions" && treeMode && current ? (
          <EvolutionGemTree
            book={compendium}
            select={setSelected}
            selected={current}
            showList={() => setTreeMode(false)}
          />
        ) : (
          <>
            <div className={styles.tools}>
              <div className={styles.filterRow}>
                {(["All", "Recorded", "Sighted", "Missing"] as const).map(
                  (name) => (
                    <button
                      aria-pressed={shelf === name}
                      className={styles.filterPill}
                      key={name}
                      onClick={() => {
                        setShelf(name);
                        setQuery("");
                        setSelected(undefined);
                      }}
                      type="button"
                    >
                      {name}
                    </button>
                  ),
                )}
                <select
                  aria-label="Filter chapter"
                  onChange={(e) => {
                    setGroup(e.target.value);
                    setSelected(undefined);
                  }}
                  value={group}
                >
                  {CATEGORY_FILTERS[category].map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.id === "all" ? `All ${category}` : opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className={styles.filterRow}>
                <label className={styles.searchWrap}>
                  <Search size={16} />
                  <input
                    aria-label="Search recorded entries"
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setSelected(undefined);
                      setShelf(e.target.value ? "Recorded" : "All");
                    }}
                    placeholder="Search recorded entries"
                    type="search"
                    value={query}
                  />
                </label>
                {(category === "gems" || category === "evolutions") && (
                  <button
                    className={styles.nextNew}
                    onClick={() =>
                      openChapter(
                        "evolutions",
                        current?.evolution ? current.id : undefined,
                      )
                    }
                    type="button"
                  >
                    <GitFork size={15} />
                    Gem trees
                  </button>
                )}
                {nextNew && (
                  <button
                    className={styles.nextNew}
                    onClick={() => openChapter(nextNew.category, nextNew.id)}
                    type="button"
                  >
                    <Sparkles size={14} />
                    Next new
                  </button>
                )}
                {summary.unviewed > 0 && (
                  <button
                    aria-label="Mark all entries read"
                    className={styles.read}
                    onClick={() => onMarkAllViewed()}
                    title="Mark all entries read"
                    type="button"
                  >
                    <CheckCheck size={18} />
                  </button>
                )}
              </div>
            </div>
            <div className={styles.gridScroll}>
              {!current && (
                <div className={styles.emptyState}>
                  <BookOpen size={34} />
                  <p>
                    {query
                      ? "No recorded entries match your search."
                      : "No pages in this view yet."}
                  </p>
                  <button
                    className={styles.filterPill}
                    onClick={() => openChapter(category)}
                    type="button"
                  >
                    Show all {category}
                  </button>
                </div>
              )}
              <div className={styles.tileGrid} ref={grid}>
                {matches.map((entry, i) => {
                  const state = getCompendiumEntryState(compendium, entry.id),
                    progress = compendium.entries[entry.id];
                  const name =
                    state === "recorded"
                      ? entry.name
                      : `No. ${pageNumber(entry)}`;
                  const mastered = isEntryMastered(entry, progress);
                  return (
                    <button
                      aria-label={`${name}, ${state}${mastered ? ", mastered" : ""}${progress?.unviewed ? ", new" : ""}`}
                      aria-pressed={i === index}
                      className={styles.tile}
                      data-state={state}
                      key={entry.id}
                      onClick={() => setSelected(entry.id)}
                      onKeyDown={(e) => {
                        if (!grid.current) return;
                        const columns = getComputedStyle(
                          grid.current,
                        ).gridTemplateColumns.split(" ").length;
                        const steps: Record<string, number> = {
                          ArrowDown: columns,
                          ArrowLeft: -1,
                          ArrowRight: 1,
                          ArrowUp: -columns,
                          End: matches.length,
                          Home: -index,
                        };
                        const delta = steps[e.key];
                        if (delta === undefined) return;
                        e.preventDefault();
                        e.stopPropagation();
                        step(delta);
                      }}
                      style={
                        {
                          "--tile-bg":
                            state === "recorded"
                              ? entry.accentBg
                              : "var(--paper)",
                        } as CSSProperties
                      }
                      tabIndex={i === index ? 0 : -1}
                      type="button"
                    >
                      {mastered && (
                        <span className={styles.tileMasterPip}>★</span>
                      )}
                      {progress?.unviewed && (
                        <span className={styles.tileNewPip}>New</span>
                      )}
                      <span className={styles.tileMedallion}>
                        <EntryArtwork entry={entry} size="tile" state={state} />
                      </span>
                      <span className={styles.tileName}>{name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <footer className={styles.browseBar}>
              <span>
                {chapter.seen} sighted ·{" "}
                {chapter.total - chapter.recorded - chapter.seen} unseen
              </span>
              <button
                aria-label="Previous entry"
                disabled={index === 0}
                onClick={() => step(-1)}
                type="button"
              >
                <ChevronLeft size={17} />
              </button>
              <b>
                {current ? index + 1 : 0} / {matches.length}
              </b>
              <button
                aria-label="Next entry"
                disabled={index + 1 >= matches.length}
                onClick={() => step(1)}
                type="button"
              >
                <ChevronRight size={17} />
              </button>
            </footer>
          </>
        )}
      </section>
    </div>
  );
}
