import type { EvolutionSkillPair } from "../types";
import { verdant1Skills } from "./verdant-1";
import { verdantBastionSkills } from "./verdant-bastion";
import { verdantBloomSkills } from "./verdant-bloom";
import { verdantBlossomSkills } from "./verdant-blossom";
import { verdantBriarSkills } from "./verdant-briar";
import { verdantCairnSkills } from "./verdant-cairn";
import { verdantElderSkills } from "./verdant-elder";
import { verdantMyceliumSkills } from "./verdant-mycelium";
import { verdantMythSkills } from "./verdant-myth";
import { verdantObsidianSkills } from "./verdant-obsidian";
import { verdantStagSkills } from "./verdant-stag";
import { verdantTitanSkills } from "./verdant-titan";
import { verdantWorldtreeSkills } from "./verdant-worldtree";

/** All 13 Earth (`verdant-*`) evolution skill pairs, one file per form for fast iteration. */
export const verdantSkills = {
  "verdant-1": verdant1Skills,
  "verdant-bastion": verdantBastionSkills,
  "verdant-bloom": verdantBloomSkills,
  "verdant-blossom": verdantBlossomSkills,
  "verdant-briar": verdantBriarSkills,
  "verdant-cairn": verdantCairnSkills,
  "verdant-elder": verdantElderSkills,
  "verdant-mycelium": verdantMyceliumSkills,
  "verdant-myth": verdantMythSkills,
  "verdant-obsidian": verdantObsidianSkills,
  "verdant-stag": verdantStagSkills,
  "verdant-titan": verdantTitanSkills,
  "verdant-worldtree": verdantWorldtreeSkills,
} satisfies Record<string, EvolutionSkillPair>;
