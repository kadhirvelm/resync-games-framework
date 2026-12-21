import { Module } from "@nestjs/common";
import { ConfigurationModule } from "src/configuration/configuration.module";
import { PrismaModule } from "src/database/prisma.module";
import { WanderersProgressionController } from "./wanderersProgression.controller";
import { WanderersProgressionService } from "./wanderersProgression.service";

@Module({
  controllers: [WanderersProgressionController],
  exports: [WanderersProgressionService],
  imports: [PrismaModule, ConfigurationModule],
  providers: [WanderersProgressionService],
})
export class WanderersProgressionModule {}
