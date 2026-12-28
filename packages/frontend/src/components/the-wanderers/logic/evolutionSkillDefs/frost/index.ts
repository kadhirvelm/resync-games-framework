import type { EvolutionSkillPair } from "../types";
import { frost1Skills } from "./frost-1";
import { frostAstralSkills } from "./frost-astral";
import { frostBastionSkills } from "./frost-bastion";
import { frostJuggernautSkills } from "./frost-juggernaut";
import { frostMirageSkills } from "./frost-mirage";
import { frostMonarchSkills } from "./frost-monarch";
import { frostOracleSkills } from "./frost-oracle";
import { frostPaladinSkills } from "./frost-paladin";
import { frostReaperSkills } from "./frost-reaper";
import { frostShadeSkills } from "./frost-shade";
import { frostTempestSkills } from "./frost-tempest";
import { frostValkyrieSkills } from "./frost-valkyrie";
import { frostWraithSkills } from "./frost-wraith";

/** All 13 Frost (`frost-*`) evolution skill pairs, one file per form for fast iteration. */
export const frostSkills = {
  "frost-1": frost1Skills,
  "frost-astral": frostAstralSkills,
  "frost-bastion": frostBastionSkills,
  "frost-juggernaut": frostJuggernautSkills,
  "frost-mirage": frostMirageSkills,
  "frost-monarch": frostMonarchSkills,
  "frost-oracle": frostOracleSkills,
  "frost-paladin": frostPaladinSkills,
  "frost-reaper": frostReaperSkills,
  "frost-shade": frostShadeSkills,
  "frost-tempest": frostTempestSkills,
  "frost-valkyrie": frostValkyrieSkills,
  "frost-wraith": frostWraithSkills,
} satisfies Record<string, EvolutionSkillPair>;
