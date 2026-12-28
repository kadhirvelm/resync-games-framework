import dynamic from "next/dynamic";
import styles from "./gameExperiences.module.scss";
import type {
  GameExperienceDefinition,
  GameExperienceId,
} from "./gameExperienceTypes";

/**
 * Loading surface shared by lazily imported game experiences.
 * @returns An accessible loading status.
 */
const ExperienceLoading = () => (
  <div aria-live="polite" className={styles.experienceLoading} role="status">
    <span className={styles.loadingMark} />
    Preparing experience…
  </div>
);

const TowerGameExperience = dynamic(
  () =>
    import("./TowerGameExperience").then(
      (module) => module.TowerGameExperience,
    ),
  { loading: ExperienceLoading },
);

const DescentGameExperience = dynamic(
  () =>
    import("./DescentGameExperience").then(
      (module) => module.DescentGameExperience,
    ),
  { loading: ExperienceLoading, ssr: false },
);

const CrosswordCryptExperience = dynamic(
  () =>
    import("../crossword-crypt/CrosswordCryptExperience").then(
      (module) => module.CrosswordCryptExperience,
    ),
  { loading: ExperienceLoading, ssr: false },
);

const TheWanderersExperience = dynamic(
  () =>
    import("../the-wanderers/TheWanderersExperience").then(
      (module) => module.TheWanderersExperience,
    ),
  { loading: ExperienceLoading, ssr: false },
);

/** Every game available from the home-route selector. */
export const gameExperienceCatalog = [
  {
    artwork: {
      accent: "#79c99e",
      glow: "#efd07b",
      image: "/towers-of-coreborn/library-card.webp",
      label:
        "A jade cultivation tower rising through mist above mountain peaks",
      monogram: "塔",
    },
    capabilities: { generatedAssets: true, localSaves: true },
    description:
      "Climb a shifting tower with a party of Coreborn in the original card-battling roguelike.",
    entry: TowerGameExperience,
    genre: "Card roguelike",
    id: "towers-of-coreborn",
    launchLabel: "Enter the tower",
    name: "Towers of Coreborn",
    players: "Solo",
    status: "Playable",
  },
  {
    artwork: {
      accent: "#e0603a",
      glow: "#f2b544",
      image: "/descent/title-ashen-gate.webp",
      label: "The Ashen Gate fortress above a lava-filled abyss",
      monogram: "獄",
    },
    capabilities: { generatedAssets: true, localSaves: true },
    description:
      "Build a Hold, cultivate its defenders, and dig layer by layer into Hell.",
    entry: DescentGameExperience,
    genre: "Base-building strategy",
    id: "descent",
    launchLabel: "Begin the descent",
    name: "Descent",
    players: "Multiplayer",
    status: "Playable",
  },
  {
    artwork: {
      accent: "#d69b42",
      glow: "#ffcf70",
      image: "/crossword-crypt/library-card.webp",
      label: "A round crossword-carved vault door lit by warm torches",
      monogram: "門",
    },
    capabilities: { generatedAssets: true, localSaves: true },
    description:
      "Escape a family crypt by speaking private clues, assembling passwords, and keeping the shared torches lit.",
    entry: CrosswordCryptExperience,
    genre: "Co-op puzzle room",
    id: "crossword-crypt",
    launchLabel: "Enter the crypt",
    name: "Crossword Crypt",
    players: "Multiplayer",
    status: "Prototype",
  },
  {
    artwork: {
      accent: "#4a78c2",
      glow: "#f5c542",
      image: "/the-wanderers/library-card.webp",
      imagePosition: "center 86%",
      label:
        "A lone white Egg Wanderer standing at a lantern-lit signpost before a mossy Ascension Tower with a glowing violet portal",
      monogram: "✎",
    },
    capabilities: { generatedAssets: true, localSaves: true },
    description:
      "Explore a sunlit sketchbook world with fluid movement, a buffered dodge, and a fog-of-war minimap.",
    entry: TheWanderersExperience,
    genre: "Drawing sandbox",
    id: "the-wanderers",
    launchLabel: "Begin wandering",
    name: "The Wanderers",
    players: "Solo",
    status: "Prototype",
  },
] as const satisfies readonly GameExperienceDefinition[];

/**
 * Games shown in the home-route library. Hidden games, such as the 3D sandbox
 * the Blueprint Workshop opens for previews, keep their paths.
 */
export const libraryGameExperiences: readonly GameExperienceDefinition[] =
  gameExperienceCatalog.filter(
    (experience: GameExperienceDefinition) => !experience.hiddenFromLibrary,
  );

/**
 * Resolves one registered game experience.
 * @param id - Stable experience identifier
 * @returns The matching catalog entry
 */
export function getGameExperience(
  id: GameExperienceId,
): GameExperienceDefinition {
  const experience = gameExperienceCatalog.find((entry) => entry.id === id);
  if (!experience) {
    throw new Error(`Unknown game experience: ${id}`);
  }
  return experience;
}
