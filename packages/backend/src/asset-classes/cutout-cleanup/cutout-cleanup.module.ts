import { Module } from "@nestjs/common";
import { CutoutCleanupController } from "./cutout-cleanup.controller";
import { CutoutCleanupService } from "./cutout-cleanup.service";

/** Nest module for deterministic enclosed white-pocket and halo cutout cleanup. */
@Module({
  controllers: [CutoutCleanupController],
  exports: [CutoutCleanupService],
  providers: [CutoutCleanupService],
})
export class CutoutCleanupModule {}
