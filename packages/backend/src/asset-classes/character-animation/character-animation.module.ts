import { Module } from "@nestjs/common";
import { CharacterAnimationAgentModule } from "src/mastra/agents/character-animation/characterAnimationAgent.module";
import { CharacterAnimationController } from "./character-animation.controller";
import { CharacterAnimationService } from "./character-animation.service";

/** Nest module for single-drawing animated character generation and strip assembly. */
@Module({
  controllers: [CharacterAnimationController],
  exports: [CharacterAnimationService],
  imports: [CharacterAnimationAgentModule],
  providers: [CharacterAnimationService],
})
export class CharacterAnimationModule {}
