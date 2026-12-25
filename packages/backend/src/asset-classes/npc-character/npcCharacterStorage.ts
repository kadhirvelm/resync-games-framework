import { createAssetClassStorage } from "../shared/assetClassStorage";

/** Each NPC character package is stored under `public/npc-characters/<id>/`. */
export const NPC_CHARACTER_STORAGE = createAssetClassStorage("npc-characters");
