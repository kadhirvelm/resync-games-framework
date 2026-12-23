import { Module } from "@nestjs/common";
import { MastraCoreModule } from "../../mastraCore.module";
import { GenerationAbortModule } from "../generationAbort.module";
import { WeaponAttackAgent } from "./weaponAttackAgent";

/** Provides the reusable {@link WeaponAttackAgent} for converting static weapon icons into active attack art. */
@Module({
  exports: [WeaponAttackAgent],
  imports: [MastraCoreModule, GenerationAbortModule],
  providers: [WeaponAttackAgent],
})
export class WeaponAttackAgentModule {}
