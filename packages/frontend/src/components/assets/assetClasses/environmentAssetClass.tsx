"use client";

import { Trees } from "lucide-react";
import { EnvironmentPanel } from "../EnvironmentPanel";
import type { AssetClassDefinition } from "./assetClassDefinition";

function EnvironmentGallery() {
  return <EnvironmentPanel />;
}

/** Workshop definition showcasing pickups, shrines, flora, terrain, and props for The Wanderers. */
export const ENVIRONMENT_ASSET_CLASS: AssetClassDefinition = {
  cancel: () => Promise.resolve({ stopped: false }),
  category: "Environments",
  customGeneration: true,
  dialogDescription:
    "Browse shipped pickups, shrines, flora, terrain tiles, portals, and props for The Wanderers.",
  dialogTitle: "Environment & Pickups",
  form: {
    placeholder: "Drop new environment PNGs in chat to wire them in",
    promptLabel: "Notes",
    submitLabel: "Done",
  },
  Gallery: EnvironmentGallery,
  gameId: "the-wanderers",
  generate: () =>
    Promise.resolve({
      code: "BAD_REQUEST",
      message: "Drop environment drawings in chat to add new world assets.",
      statusCode: 400,
    }),
  generateButtonLabel: "View checklist",
  Icon: Trees,
  id: "environment",
  medium: "2d",
  subtitle: "inspect pickups, shrines, flora, terrain & props",
  tabLabel: "Environment",
};
