import { describe, expect, test } from "bun:test";
import { ASSET_CLASSES } from "../assetClassRegistry";
import {
  assetClassEyebrow,
  assetClassMatchesQuery,
  groupAssetClassesByGame,
} from "../groupAssetClasses";

const wandererAnimation = {
  category: "Characters",
  gameId: "the-wanderers" as const,
  id: "character-animations",
  medium: "2d" as const,
  subtitle: "turn one drawing into idle, walk, dodge, and hit strips",
  tabLabel: "Character animations",
};

const dungeon = {
  category: "Dungeons",
  gameId: "towers-of-coreborn" as const,
  id: "dungeons",
  medium: "2d" as const,
  subtitle: "dungeon package",
  tabLabel: "Dungeons",
};

const descentAudio = {
  category: "Sound",
  gameId: "descent" as const,
  id: "descent:audio",
  medium: "both" as const,
  subtitle: "effects, ambience, and music",
  tabLabel: "Audio",
};

const sharedAudio = {
  category: "Sound",
  gameId: "shared" as const,
  id: "audio",
  medium: "both" as const,
  subtitle: "effects, ambience, and music",
  tabLabel: "Audio",
};

describe("groupAssetClassesByGame", () => {
  test("groups mixed tabs game by game in canonical order", () => {
    const sections = groupAssetClassesByGame([
      sharedAudio,
      descentAudio,
      dungeon,
      wandererAnimation,
    ]);

    expect(sections.map((section) => section.label)).toEqual([
      "The Wanderers",
      "Towers of Coreborn",
      "Descent",
      "All games",
    ]);
    expect(sections[0]?.classes.map((item) => item.id)).toEqual([
      "character-animations",
    ]);
    expect(sections[2]?.classes.map((item) => item.id)).toEqual([
      "descent:audio",
    ]);
  });

  test("omits games that have no matching tabs", () => {
    const sections = groupAssetClassesByGame([dungeon, descentAudio]);

    expect(sections.map((section) => section.gameId)).toEqual([
      "towers-of-coreborn",
      "descent",
    ]);
  });
});

describe("assetClassMatchesQuery", () => {
  test("matches game name, tab label, category, and medium", () => {
    expect(assetClassMatchesQuery("descent", descentAudio)).toBe(true);
    expect(assetClassMatchesQuery("audio", descentAudio)).toBe(true);
    expect(assetClassMatchesQuery("all games", sharedAudio)).toBe(true);
    expect(assetClassMatchesQuery("wanderers", wandererAnimation)).toBe(true);
    expect(assetClassMatchesQuery("wanderers", dungeon)).toBe(false);
  });
});

describe("assetClassEyebrow", () => {
  test("shows the owning game and category", () => {
    expect(assetClassEyebrow(wandererAnimation)).toBe(
      "The Wanderers · Characters",
    );
    expect(assetClassEyebrow(descentAudio)).toBe("Descent · Sound");
    expect(assetClassEyebrow(sharedAudio)).toBe("All games · Sound");
  });
});

describe("ASSET_CLASSES registry", () => {
  test("assigns a unique id to every tab and duplicates shared tabs per game", () => {
    const ids = ASSET_CLASSES.map((assetClass) => assetClass.id);
    expect(new Set(ids).size).toBe(ids.length);

    const sections = groupAssetClassesByGame(ASSET_CLASSES);
    expect(sections.map((section) => section.gameId)).toEqual([
      "the-wanderers",
      "towers-of-coreborn",
      "descent",
      "crossword-crypt",
      "shared",
    ]);

    const audioTabs = ASSET_CLASSES.filter(
      (assetClass) => assetClass.tabLabel === "Audio",
    );
    expect(audioTabs.map((assetClass) => assetClass.id)).toEqual([
      "the-wanderers:audio",
      "towers-of-coreborn:audio",
      "descent:audio",
      "crossword-crypt:audio",
      "audio",
    ]);
  });
});
