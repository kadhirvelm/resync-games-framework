"use client";

import { Swords } from "lucide-react";
import { WeaponAttackPanel } from "../WeaponAttackPanel";
import type { AssetClassDefinition } from "./assetClassDefinition";
import { createAssetClassGallery } from "./createAssetClassGallery";

const WeaponAttackGallery = createAssetClassGallery({
  list: (callers) => callers.weaponAttack.list(),
  render: ({ error, isLoading, result }) => (
    <WeaponAttackPanel error={error} isLoading={isLoading} result={result} />
  ),
});

/** Workshop definition for converting one static weapon icon into active attack art. */
export const WEAPON_ATTACK_ASSET_CLASS: AssetClassDefinition = {
  cancel: (callers, generationId) =>
    callers.weaponAttack.cancel({ generationId }),
  category: "Weapons",
  customGeneration: true,
  dialogDescription:
    "Upload one weapon icon drawing to generate its horizontal held sprite, active attack frame, isolated VFX overlay, and 3-frame attack strip.",
  dialogTitle: "Generate Weapon Attack Kit",
  form: {
    placeholder: "Optional notes on style, material, or attack feel",
    promptLabel: "Notes (optional)",
    submitLabel: "Generate attack kit",
  },
  Gallery: WeaponAttackGallery,
  gameId: "the-wanderers",
  generate: () =>
    Promise.resolve({
      code: "BAD_REQUEST",
      message: "Use the Weapon attacks panel to upload a drawing.",
      statusCode: 400,
    }),
  generateButtonLabel: "+ Convert weapon",
  Icon: Swords,
  id: "weapon-attacks",
  medium: "2d",
  subtitle: "turn one weapon icon into held, attack, VFX, and strip art",
  tabLabel: "Weapon attacks",
};
