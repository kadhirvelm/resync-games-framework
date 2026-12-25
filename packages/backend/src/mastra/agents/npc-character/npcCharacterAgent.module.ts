import { Module } from "@nestjs/common";
import { MastraCoreModule } from "../../mastraCore.module";
import { GenerationAbortModule } from "../generationAbort.module";
import { NpcCharacterAgent } from "./npcCharacterAgent";

/** Provides the reusable {@link NpcCharacterAgent} for turning shoulders-up NPC drawings into animated dialog + world kits. */
@Module({
  exports: [NpcCharacterAgent],
  imports: [MastraCoreModule, GenerationAbortModule],
  providers: [NpcCharacterAgent],
})
export class NpcCharacterAgentModule {}
