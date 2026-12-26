import {
  ASSET_MEDIUM_LABELS,
  ASSET_WORKSHOP_GAME_IDS,
  ASSET_WORKSHOP_GAME_META,
  type AssetMedium,
  type AssetWorkshopGameId,
} from "./assetClassDefinition";

/** Fields the sidebar needs in order to section and filter a generator. */
export interface GroupableAssetClass {
  category: string;
  gameId: AssetWorkshopGameId;
  medium: AssetMedium;
  subtitle: string;
  tabLabel: string;
}

/** One game section in the sidebar, with its tabs in registered order. */
export interface AssetClassGameSection<T extends GroupableAssetClass> {
  accent: string;
  classes: T[];
  gameId: AssetWorkshopGameId;
  label: string;
}

/**
 * Groups workshop tabs game by game in {@link ASSET_WORKSHOP_GAME_IDS} order,
 * preserving each tab's registered order inside its game section. Empty
 * sections are omitted.
 * @param classes - Generators to show, already filtered
 * @returns Non-empty game sections in display order
 */
export function groupAssetClassesByGame<T extends GroupableAssetClass>(
  classes: readonly T[],
): AssetClassGameSection<T>[] {
  return ASSET_WORKSHOP_GAME_IDS.flatMap((gameId) => {
    const inGame = classes.filter((assetClass) => assetClass.gameId === gameId);
    if (inGame.length === 0) {
      return [];
    }
    const meta = ASSET_WORKSHOP_GAME_META[gameId];
    return [
      {
        accent: meta.accent,
        classes: inGame,
        gameId,
        label: meta.label,
      },
    ];
  });
}

/**
 * Checks whether a tab matches the sidebar search input by label, game name,
 * category, subtitle, or medium.
 * @param query - Lowercased, trimmed search text
 * @param assetClass - Candidate generator
 * @returns Whether any searchable field contains `query`
 */
export function assetClassMatchesQuery(
  query: string,
  assetClass: GroupableAssetClass,
): boolean {
  const gameLabel = ASSET_WORKSHOP_GAME_META[assetClass.gameId].label;
  const haystack = [
    assetClass.tabLabel,
    gameLabel,
    assetClass.category,
    assetClass.subtitle,
    ASSET_MEDIUM_LABELS[assetClass.medium],
  ]
    .join(" ")
    .toLowerCase();
  return haystack.includes(query);
}

/**
 * Eyebrow above a generator's title: the game name followed by its category.
 * @param assetClass - Generator on screen
 * @returns Game and category, such as "The Wanderers · Characters"
 */
export function assetClassEyebrow(assetClass: GroupableAssetClass): string {
  const gameLabel = ASSET_WORKSHOP_GAME_META[assetClass.gameId].label;
  return `${gameLabel} · ${assetClass.category}`;
}
