import { Module } from "@nestjs/common";
import { FrameInbetweenAgentModule } from "src/mastra/agents/frame-inbetween/frameInbetweenAgent.module";
import { FrameInbetweenController } from "./frame-inbetween.controller";
import { FrameInbetweenService } from "./frame-inbetween.service";

/** Nest module for keyframe in-betweening and strip normalization. */
@Module({
  controllers: [FrameInbetweenController],
  exports: [FrameInbetweenService],
  imports: [FrameInbetweenAgentModule],
  providers: [FrameInbetweenService],
})
export class FrameInbetweenModule {}
