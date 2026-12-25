import { Module } from "@nestjs/common";
import { NpcCharacterAgentModule } from "src/mastra/agents/npc-character/npcCharacterAgent.module";
import { NpcCharacterController } from "./npc-character.controller";
import { NpcCharacterService } from "./npc-character.service";

/** Nest module for converting shoulders-up NPC drawings into animated dialog + world sprite kits. */
@Module({
  controllers: [NpcCharacterController],
  exports: [NpcCharacterService],
  imports: [NpcCharacterAgentModule],
  providers: [NpcCharacterService],
})
export class NpcCharacterModule {}
