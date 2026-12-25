import { NpcCharacterServiceDefinition } from "@resync-game-framework/api";
import { createAssetClassController } from "../shared/createAssetClassController";
import { NpcCharacterService } from "./npc-character.service";

/** `generate`, `cancel`, and `list` endpoints for NPC character kits. */
export const NpcCharacterController = createAssetClassController(
  NpcCharacterServiceDefinition,
  NpcCharacterService,
);
