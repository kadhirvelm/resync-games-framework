import { COMPENDIUM_CATALOG, COMPENDIUM_CATALOG_BY_CATEGORY } from "./catalog";
import type {
  CompendiumCatalogEntry,
  CompendiumCategory,
  CompendiumState,
} from "./types";

export type Shelf = "All" | "Recorded" | "Sighted" | "Missing";

/** Return chapter matches, keeping unknown identities out of search and known entries first. */
export function browseChapter(
  book: CompendiumState,
  category: CompendiumCategory,
  shelf: Shelf,
  group: string,
  search: string,
) {
  const query = search.trim().toLowerCase();
  const recorded: CompendiumCatalogEntry[] = [],
    seen: CompendiumCatalogEntry[] = [],
    unknown: CompendiumCatalogEntry[] = [];
  for (const entry of COMPENDIUM_CATALOG_BY_CATEGORY[category]) {
    if (
      group !== "all" &&
      entry.filterGroup !== group &&
      entry.enemy?.floorKey !== group
    )
      continue;
    const state = book.entries[entry.id]?.state;
    if (
      query &&
      (state !== "recorded" ||
        ![
          entry.name,
          entry.subtitle,
          entry.description,
          entry.evolution?.classAbilityName,
          entry.evolution?.movementName,
          entry.gem?.reactionHint,
        ]
          .join(" ")
          .toLowerCase()
          .includes(query))
    )
      continue;
    if (state === "recorded") recorded.push(entry);
    else if (state === "seen") seen.push(entry);
    else unknown.push(entry);
  }
  if (shelf === "Recorded") return recorded;
  if (shelf === "Sighted") return seen;
  if (shelf === "Missing") return [...seen, ...unknown];
  return [...recorded, ...seen, ...unknown];
}

/** Open at the latest unread page, then the latest discovery when the book is caught up. */
export function recentPages(book: CompendiumState) {
  return COMPENDIUM_CATALOG.filter((e) => book.entries[e.id]).sort((a, b) => {
    const x = book.entries[a.id],
      y = book.entries[b.id];
    return (
      Number(Boolean(y?.unviewed)) - Number(Boolean(x?.unviewed)) ||
      (y?.firstRecordedAt ?? y?.firstSeenAt ?? "").localeCompare(
        x?.firstRecordedAt ?? x?.firstSeenAt ?? "",
      )
    );
  });
}

/** List recorded gear from the corresponding socket family without revealing unknown gear. */
export function relatedGear(
  book: CompendiumState,
  entry: CompendiumCatalogEntry,
) {
  const family = entry.weapon?.family;
  const families = entry.gem?.compatibleFamilies;
  if (!family && !families) return [];
  const pool = family
    ? COMPENDIUM_CATALOG_BY_CATEGORY.gems
    : COMPENDIUM_CATALOG_BY_CATEGORY.weapons;
  return pool.filter((other) => {
    if (book.entries[other.id]?.state !== "recorded") return false;
    if (family) return other.gem?.compatibleFamilies.includes(family);
    return other.weapon && families?.includes(other.weapon.family);
  });
}
