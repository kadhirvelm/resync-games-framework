import { Module } from "@nestjs/common";
import { ImageVariationAgentModule } from "src/mastra/agents/image-variation/imageVariationAgent.module";
import { ImageVariationController } from "./image-variation.controller";
import { ImageVariationService } from "./image-variation.service";

/** Nest module for generating batches of image variations from example images. */
@Module({
  controllers: [ImageVariationController],
  exports: [ImageVariationService],
  imports: [ImageVariationAgentModule],
  providers: [ImageVariationService],
})
export class ImageVariationModule {}
