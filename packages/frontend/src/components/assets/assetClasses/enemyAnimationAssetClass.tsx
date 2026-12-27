"use client";

import { Bug } from "lucide-react";
import { EnemyAnimationPanel } from "../EnemyAnimationPanel";
import type { AssetClassDefinition } from "./assetClassDefinition";

function EnemyAnimationGallery() {
  return <EnemyAnimationPanel />;
}

/** Workshop definition showcasing animated enemy sprite sets for The Wanderers. */
export const ENEMY_ANIMATION_ASSET_CLASS: AssetClassDefinition = {
  cancel: () => Promise.resolve({ stopped: false }),
  category: "Characters",
  customGeneration: true,
  dialogDescription:
    "Live sprite preview for every animated enemy integrated into The Wanderers.",
  dialogTitle: "Enemy Animations",
  form: {
    placeholder: "Drop new enemy PNGs in chat or Blueprint Workshop",
    promptLabel: "Notes",
    submitLabel: "Done",
  },
  Gallery: EnemyAnimationGallery,
  gameId: "the-wanderers",
  generate: () =>
    Promise.resolve({
      code: "BAD_REQUEST",
      message: "Drop enemy drawings in chat to add new animation sets.",
      statusCode: 400,
    }),
  generateButtonLabel: "View checklist",
  Icon: Bug,
  id: "enemy-animations",
  medium: "2d",
  subtitle: "preview live enemy & boss animations by biome",
  tabLabel: "Enemy animations",
};
