import { Module } from "@nestjs/common";
import { ModelModule } from "src/model/model.module";
import { MastraCoreModule } from "../../mastraCore.module";
import { GenerationAbortModule } from "../generationAbort.module";
import { ImageVariationAgent } from "./imageVariationAgent";

/** Provides {@link ImageVariationAgent} with vision planning and multi-reference image generation. */
@Module({
  exports: [ImageVariationAgent],
  imports: [ModelModule, MastraCoreModule, GenerationAbortModule],
  providers: [ImageVariationAgent],
})
export class ImageVariationAgentModule {}
