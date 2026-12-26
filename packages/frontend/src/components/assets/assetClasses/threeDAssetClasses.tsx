import type { ThreeDAssetKind } from "@resync-game-framework/api";
import { Box, Globe2, Mountain, PersonStanding } from "lucide-react";
import { threeDAssetCaller } from "@/services/threeDService";
import { ASSET_GAME_TAGS_BY_ID, type AssetGameId } from "../assetGameTags";
import { ThreeDWorkshop } from "../threeD/ThreeDWorkshop";
import type { AssetClassDefinition } from "./assetClassDefinition";

/**
 * Builds a bound {@link ThreeDWorkshop} gallery component for one game and model kind.
 * @param mode - `"worlds"` for world packages, `"assets"` for a fixed model kind
 * @param lockedGameId - Game whose models and rosters this tab shows
 * @param initialKind - Fixed 3D asset kind when `mode === "assets"`
 * @returns Gallery component for {@link AssetClassDefinition.Gallery}
 */
function createThreeDGallery(
  mode: "assets" | "worlds",
  lockedGameId: AssetGameId,
  initialKind?: ThreeDAssetKind,
) {
  // biome-ignore lint/correctness/noComponentHookFactories: factory called once at module level per asset class
  function ThreeDGallery() {
    return (
      <ThreeDWorkshop
        initialKind={initialKind}
        lockedGameId={lockedGameId}
        mode={mode}
      />
    );
  }
  return ThreeDGallery;
}

interface CreateThreeDAssetClassesOptions {
  /** Prefix for generated tab ids (e.g. `"descent:"`). Omit for canonical `three-d-*` ids. */
  idPrefix?: string;
  /** Whether to include the 3D Worlds package planner tab. */
  includeWorlds?: boolean;
  /** Whether to prefix labels with `"3D "` (useful in games that also have 2D tabs). */
  prefixLabels?: boolean;
}

/**
 * Builds game-scoped 3D Workshop tabs (characters, props, environments, and
 * optionally worlds) so each 3D game displays only its own models and rosters.
 * @param gameId - Target game whose 3D assets are displayed
 * @param options - Optional id prefix, world tab toggle, and label prefix
 * @returns Ordered 3D {@link AssetClassDefinition} entries for that game
 */
export function createThreeDAssetClasses(
  gameId: AssetGameId,
  options: CreateThreeDAssetClassesOptions = {},
): readonly AssetClassDefinition[] {
  const {
    idPrefix = "",
    includeWorlds = false,
    prefixLabels = false,
  } = options;
  const gameLabel = ASSET_GAME_TAGS_BY_ID[gameId].label;
  const labelFor = (name: string) =>
    prefixLabels ? `3D ${name.toLowerCase()}` : name;

  const ThreeDWorldGallery = createThreeDGallery("worlds", gameId);
  const ThreeDCharacterGallery = createThreeDGallery(
    "assets",
    gameId,
    "character",
  );
  const ThreeDPropGallery = createThreeDGallery("assets", gameId, "prop");
  const ThreeDEnvironmentGallery = createThreeDGallery(
    "assets",
    gameId,
    "environment",
  );

  const worldTab: AssetClassDefinition = {
    cancel: (callers, generationId) =>
      threeDAssetCaller(callers, "prop").cancel({ generationId }),
    category: "Models",
    customGeneration: true,
    dialogDescription: `Plan a coherent 3D world package for ${gameLabel}, fill its model slots, and launch it in the playground.`,
    dialogTitle: "Plan a 3D world",
    form: {
      placeholder: "Describe a small 3D world",
      promptLabel: "Creative brief",
      submitLabel: "Plan world",
    },
    Gallery: ThreeDWorldGallery,
    gameId,
    generate: (callers, prompt, generationId) =>
      threeDAssetCaller(callers, "prop").generate({ generationId, prompt }),
    generateButtonLabel: "Plan 3D world",
    Icon: Globe2,
    id: `${idPrefix}three-d-worlds`,
    medium: "3d",
    subtitle: "Multi-model world packages",
    tabLabel: "Worlds",
  };

  const characterTab: AssetClassDefinition = {
    cancel: (callers, generationId) =>
      threeDAssetCaller(callers, "character").cancel({ generationId }),
    category: "Models",
    customGeneration: true,
    dialogDescription: `Create, import, inspect, and animate game-ready 3D characters for ${gameLabel}.`,
    dialogTitle: "Create a 3D character",
    form: {
      placeholder: "Describe a character",
      promptLabel: "Character brief",
      submitLabel: "Generate character",
    },
    Gallery: ThreeDCharacterGallery,
    gameId,
    generate: (callers, prompt, generationId) =>
      threeDAssetCaller(callers, "character").generate({
        generationId,
        prompt,
      }),
    generateButtonLabel: "Generate character",
    Icon: PersonStanding,
    id: `${idPrefix}three-d-characters`,
    medium: "3d",
    subtitle: "Rigged characters and animation clips",
    tabLabel: labelFor("Characters"),
  };

  const propTab: AssetClassDefinition = {
    cancel: (callers, generationId) =>
      threeDAssetCaller(callers, "prop").cancel({ generationId }),
    category: "Models",
    customGeneration: true,
    dialogDescription: `Create, import, inspect, and reuse 3D buildings, resources, and set dressing for ${gameLabel}.`,
    dialogTitle: "Create a 3D prop",
    form: {
      placeholder: "Describe a prop or building",
      promptLabel: "Prop brief",
      submitLabel: "Generate prop",
    },
    Gallery: ThreeDPropGallery,
    gameId,
    generate: (callers, prompt, generationId) =>
      threeDAssetCaller(callers, "prop").generate({ generationId, prompt }),
    generateButtonLabel: "Generate prop",
    Icon: Box,
    id: `${idPrefix}three-d-props`,
    medium: "3d",
    subtitle: "Buildings, objects, and set dressing",
    tabLabel: labelFor("Props"),
  };

  const environmentTab: AssetClassDefinition = {
    cancel: (callers, generationId) =>
      threeDAssetCaller(callers, "environment").cancel({ generationId }),
    category: "Models",
    customGeneration: true,
    dialogDescription: `Create, import, inspect, and reuse complete 3D environments for ${gameLabel}.`,
    dialogTitle: "Create a 3D environment",
    form: {
      placeholder: "Describe an open battle environment",
      promptLabel: "Environment brief",
      submitLabel: "Generate environment",
    },
    Gallery: ThreeDEnvironmentGallery,
    gameId,
    generate: (callers, prompt, generationId) =>
      threeDAssetCaller(callers, "environment").generate({
        generationId,
        prompt,
      }),
    generateButtonLabel: "Generate environment",
    Icon: Mountain,
    id: `${idPrefix}three-d-environments`,
    medium: "3d",
    subtitle: "Battlefields and playable spaces",
    tabLabel: labelFor("Environments"),
  };

  return includeWorlds
    ? [worldTab, characterTab, propTab, environmentTab]
    : [characterTab, propTab, environmentTab];
}

/** Descent's 3D model tabs (characters, props, and environments with Ashen Gate roster). */
export const DESCENT_THREE_D_ASSET_CLASSES = createThreeDAssetClasses(
  "descent",
  { idPrefix: "descent:", includeWorlds: false, prefixLabels: true },
);
