import { Module } from "@nestjs/common";
import { PrismaModule } from "src/database/prisma.module";
import { SourceAssetsModule } from "src/source-assets/sourceAssets.module";
import { WanderersContentController } from "./wanderersContent.controller";
import { WanderersContentService } from "./wanderersContent.service";

/** Wanderers content authoring lifecycle, placements, releases, and rollbacks. */
@Module({
  controllers: [WanderersContentController],
  exports: [WanderersContentService],
  imports: [PrismaModule, SourceAssetsModule],
  providers: [WanderersContentService],
})
export class WanderersContentModule {}
