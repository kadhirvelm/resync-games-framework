import { Module } from "@nestjs/common";
import { MastraCoreModule } from "../../mastraCore.module";
import { GenerationAbortModule } from "../generationAbort.module";
import { CharacterAnimationAgent } from "./characterAnimationAgent";

/** Provides {@link CharacterAnimationAgent} for single-drawing animated sprite sets. */
@Module({
  exports: [CharacterAnimationAgent],
  imports: [MastraCoreModule, GenerationAbortModule],
  providers: [CharacterAnimationAgent],
})
export class CharacterAnimationAgentModule {}
