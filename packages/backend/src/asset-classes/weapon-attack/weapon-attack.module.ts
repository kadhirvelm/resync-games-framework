import { Module } from "@nestjs/common";
import { WeaponAttackAgentModule } from "src/mastra/agents/weapon-attack/weaponAttackAgent.module";
import { WeaponAttackController } from "./weapon-attack.controller";
import { WeaponAttackService } from "./weapon-attack.service";

/** Nest module for single-drawing weapon attack sprite & VFX generation. */
@Module({
  controllers: [WeaponAttackController],
  exports: [WeaponAttackService],
  imports: [WeaponAttackAgentModule],
  providers: [WeaponAttackService],
})
export class WeaponAttackModule {}
