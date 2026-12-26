"use client";

import { UserRound } from "lucide-react";
import { NpcCharacterPanel } from "../NpcCharacterPanel";
import type { AssetClassDefinition } from "./assetClassDefinition";
import { createAssetClassGallery } from "./createAssetClassGallery";

const NpcCharacterGallery = createAssetClassGallery({
  list: (callers) => callers.npcCharacter.list(),
  render: ({ error, isLoading, result }) => (
    <NpcCharacterPanel error={error} isLoading={isLoading} result={result} />
  ),
});

/** Workshop definition for turning one shoulders-up NPC drawing into animated dialog + world sprites. */
export const NPC_CHARACTER_ASSET_CLASS: AssetClassDefinition = {
  cancel: (callers, generationId) =>
    callers.npcCharacter.cancel({ generationId }),
  category: "Characters",
  customGeneration: true,
  dialogDescription:
    "Upload one shoulders-up NPC drawing (1024×1024 recommended) to keep it as the animated dialog portrait and generate a matching full-body animated world NPC sprite.",
  dialogTitle: "Generate NPC Character Kit",
  form: {
    placeholder: "Optional outfit, role, or world-body notes",
    promptLabel: "Notes (optional)",
    submitLabel: "Generate NPC kit",
  },
  Gallery: NpcCharacterGallery,
  gameId: "the-wanderers",
  generate: () =>
    Promise.resolve({
      code: "BAD_REQUEST",
      message: "Use the NPC characters panel to upload a drawing.",
      statusCode: 400,
    }),
  generateButtonLabel: "+ Convert NPC",
  Icon: UserRound,
  id: "npc-characters",
  medium: "2d",
  subtitle:
    "turn a shoulders-up NPC profile into animated dialog + world sprites",
  tabLabel: "NPC characters",
};
