import { Module } from "@nestjs/common";
import { ModelModule } from "src/model/model.module";
import { MastraCoreModule } from "../../mastraCore.module";
import { GenerationAbortModule } from "../generationAbort.module";
import { FrameInbetweenAgent } from "./frameInbetweenAgent";

/** Provides {@link FrameInbetweenAgent} with vision planning and multi-reference image generation. */
@Module({
  exports: [FrameInbetweenAgent],
  imports: [ModelModule, MastraCoreModule, GenerationAbortModule],
  providers: [FrameInbetweenAgent],
})
export class FrameInbetweenAgentModule {}
