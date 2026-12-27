"use client";

import clsx from "clsx";
import { ChevronDown, ChevronRight, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Flex } from "@/lib/radix";
import styles from "./Assets.module.scss";
import type {
  AssetClassDefinition,
  AssetWorkshopGameId,
} from "./assetClasses/assetClassDefinition";
import { ASSET_CLASSES } from "./assetClasses/assetClassRegistry";
import {
  assetClassMatchesQuery,
  groupAssetClassesByGame,
} from "./assetClasses/groupAssetClasses";

/** Running and failed job counts for one asset class, shown as a sidebar badge. */
export interface AssetClassJobCounts {
  failed: number;
  running: number;
}

interface AssetClassNavProps {
  activeClassId: string;
  /** Running/failed counts keyed by class id. A class with no entry shows no badge. */
  jobCounts: Record<string, AssetClassJobCounts>;
  onSelect: (assetClassId: string) => void;
}

/**
 * Resolves the game section id for a given asset class id, falling back to the
 * first registered class.
 * @param classId - Registered asset class id
 * @returns The owning {@link AssetWorkshopGameId}
 */
function gameIdForClass(classId: string): AssetWorkshopGameId {
  const match =
    ASSET_CLASSES.find((assetClass) => assetClass.id === classId) ??
    ASSET_CLASSES[0];
  return match?.gameId ?? "shared";
}

/**
 * Sums running and failed jobs across every tab in one game section.
 * @param classes - Tabs belonging to one game
 * @param jobCounts - Per-tab job counts
 * @returns Aggregated running and failed totals
 */
function sumSectionJobs(
  classes: readonly AssetClassDefinition[],
  jobCounts: Record<string, AssetClassJobCounts>,
): AssetClassJobCounts {
  let failed = 0;
  let running = 0;
  for (const assetClass of classes) {
    const counts = jobCounts[assetClass.id];
    if (counts === undefined) {
      continue;
    }
    failed += counts.failed;
    running += counts.running;
  }
  return { failed, running };
}

/**
 * Sidebar (and mobile-dialog) navigation organized game by game.
 * Each game section collapses and expands independently; the active game starts
 * expanded and searching automatically expands every section with matches.
 * @param activeClassId - Highlighted class
 * @param jobCounts - Running/failed job counts keyed by class id, shown as status badges
 * @param onSelect - Called with the clicked class id
 */
export function AssetClassNav({
  activeClassId,
  jobCounts,
  onSelect,
}: AssetClassNavProps) {
  const [query, setQuery] = useState("");
  const activeGameId = gameIdForClass(activeClassId);
  const [expandedGames, setExpandedGames] = useState<
    ReadonlySet<AssetWorkshopGameId>
  >(() => new Set([activeGameId]));

  useEffect(() => {
    setExpandedGames((previous) => {
      if (previous.has(activeGameId)) {
        return previous;
      }
      const next = new Set(previous);
      next.add(activeGameId);
      return next;
    });
  }, [activeGameId]);

  const trimmedQuery = query.trim().toLowerCase();
  const isSearching = trimmedQuery !== "";

  const filtered = useMemo(
    () =>
      isSearching
        ? ASSET_CLASSES.filter((assetClass) =>
            assetClassMatchesQuery(trimmedQuery, assetClass),
          )
        : ASSET_CLASSES,
    [isSearching, trimmedQuery],
  );
  const sections = useMemo(() => groupAssetClassesByGame(filtered), [filtered]);

  /**
   * Toggles one game's collapsible tab list.
   * @param gameId - Game section to expand or collapse
   */
  const toggleGame = (gameId: AssetWorkshopGameId) => {
    setExpandedGames((previous) => {
      const next = new Set(previous);
      if (next.has(gameId)) {
        next.delete(gameId);
      } else {
        next.add(gameId);
      }
      return next;
    });
  };

  return (
    <Flex className={styles.navPanel} direction="column">
      <div className={styles.navSearchField}>
        <Search aria-hidden="true" size={14} />
        <input
          aria-label="Find a game or generator"
          className={styles.navSearchInput}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Find a game or tab…"
          type="text"
          value={query}
        />
      </div>
      <nav aria-label="Games and generators" className={styles.navGroups}>
        {sections.length === 0 ? (
          <span className={styles.navEmpty}>
            No generators match “{query.trim()}”.
          </span>
        ) : (
          sections.map((section) => {
            const isExpanded = isSearching || expandedGames.has(section.gameId);
            const hasActiveTab = section.gameId === activeGameId;
            const sectionJobs = sumSectionJobs(section.classes, jobCounts);

            return (
              <div
                className={styles.navGameSection}
                data-expanded={isExpanded ? "true" : undefined}
                data-game={section.gameId}
                key={section.gameId}
              >
                <button
                  aria-expanded={isExpanded}
                  className={clsx(
                    styles.navGameHeader,
                    hasActiveTab && styles.navGameHeaderActive,
                  )}
                  onClick={() => toggleGame(section.gameId)}
                  type="button"
                >
                  <span
                    aria-hidden="true"
                    className={styles.navGameDot}
                    style={{ backgroundColor: section.accent }}
                  />
                  <span className={styles.navGameLabel}>{section.label}</span>
                  {!isExpanded && sectionJobs.running > 0 && (
                    <span
                      className={styles.navBadgeRunning}
                      title={`${sectionJobs.running} generating`}
                    >
                      {sectionJobs.running}
                    </span>
                  )}
                  {!isExpanded &&
                    sectionJobs.running === 0 &&
                    sectionJobs.failed > 0 && (
                      <span
                        className={styles.navBadgeFailed}
                        title={`${sectionJobs.failed} failed`}
                      >
                        {sectionJobs.failed}
                      </span>
                    )}
                  <span className={styles.navGameCount}>
                    {section.classes.length}
                  </span>
                  <span aria-hidden="true" className={styles.navGameChevron}>
                    {isExpanded ? (
                      <ChevronDown size={14} />
                    ) : (
                      <ChevronRight size={14} />
                    )}
                  </span>
                </button>
                {isExpanded && (
                  <div className={styles.navGameItems}>
                    {section.classes.map((assetClass) => (
                      <AssetClassNavItem
                        assetClass={assetClass}
                        isActive={assetClass.id === activeClassId}
                        jobCounts={jobCounts[assetClass.id]}
                        key={assetClass.id}
                        onSelect={onSelect}
                      />
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
      </nav>
    </Flex>
  );
}

interface AssetClassNavItemProps {
  assetClass: AssetClassDefinition;
  isActive: boolean;
  jobCounts?: AssetClassJobCounts;
  onSelect: (assetClassId: string) => void;
}

/**
 * One sidebar row: icon, label, and a running/failed status badge when this
 * class has jobs in flight.
 * @param assetClass - Class this row represents
 * @param isActive - Whether this class is on screen
 * @param jobCounts - This class's running/failed job counts, if any
 * @param onSelect - Called with this class's id when clicked
 */
function AssetClassNavItem({
  assetClass,
  isActive,
  jobCounts,
  onSelect,
}: AssetClassNavItemProps) {
  const { Icon } = assetClass;
  return (
    <button
      aria-current={isActive ? "page" : undefined}
      className={clsx(styles.navItem, isActive && styles.navItemActive)}
      data-category={assetClass.category}
      onClick={() => onSelect(assetClass.id)}
      type="button"
    >
      <span aria-hidden="true" className={styles.navItemIcon}>
        <Icon size={15} />
      </span>
      <span className={styles.navItemLabel}>{assetClass.tabLabel}</span>
      {jobCounts !== undefined && jobCounts.running > 0 && (
        <span
          className={styles.navBadgeRunning}
          title={`${jobCounts.running} generating`}
        >
          {jobCounts.running}
        </span>
      )}
      {jobCounts !== undefined &&
        jobCounts.running === 0 &&
        jobCounts.failed > 0 && (
          <span
            className={styles.navBadgeFailed}
            title={`${jobCounts.failed} failed`}
          >
            {jobCounts.failed}
          </span>
        )}
    </button>
  );
}
