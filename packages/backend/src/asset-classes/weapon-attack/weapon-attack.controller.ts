import { WeaponAttackServiceDefinition } from "@resync-game-framework/api";
import { createAssetClassController } from "../shared/createAssetClassController";
import { WeaponAttackService } from "./weapon-attack.service";

/** `generate`, `cancel`, and `list` endpoints for active weapon attack art kits. */
export const WeaponAttackController = createAssetClassController(
  WeaponAttackServiceDefinition,
  WeaponAttackService,
);
