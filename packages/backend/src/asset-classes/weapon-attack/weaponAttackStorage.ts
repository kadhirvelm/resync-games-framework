import { createAssetClassStorage } from "../shared/assetClassStorage";

/** Each weapon attack kit is stored under `public/weapon-attacks/<id>/`. */
export const WEAPON_ATTACK_STORAGE = createAssetClassStorage("weapon-attacks");
