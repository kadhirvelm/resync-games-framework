import { Module } from "@nestjs/common";
import { PrismaModule } from "src/database/prisma.module";
import { SourceAssetsController } from "./sourceAssets.controller";
import { SourceAssetsService } from "./sourceAssets.service";

/** Private original source asset storage and content-addressed PNG renditions. */
@Module({
  controllers: [SourceAssetsController],
  exports: [SourceAssetsService],
  imports: [PrismaModule],
  providers: [SourceAssetsService],
})
export class SourceAssetsModule {}
