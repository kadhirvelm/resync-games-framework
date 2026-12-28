import type { EvolutionSkillPair } from "../types";
import { ember1Skills } from "./ember-1";
import { emberArchmageSkills } from "./ember-archmage";
import { emberBlitzSkills } from "./ember-blitz";
import { emberCalderaSkills } from "./ember-caldera";
import { emberCometSkills } from "./ember-comet";
import { emberHellfireSkills } from "./ember-hellfire";
import { emberInfernoSkills } from "./ember-inferno";
import { emberMeteorSkills } from "./ember-meteor";
import { emberObsidianSkills } from "./ember-obsidian";
import { emberPhoenixSkills } from "./ember-phoenix";
import { emberPyroSkills } from "./ember-pyro";
import { emberSovereignSkills } from "./ember-sovereign";
import { emberTitanSkills } from "./ember-titan";

/** All 13 Fire (`ember-*`) evolution skill pairs, one file per form for fast iteration. */
export const emberSkills = {
  "ember-1": ember1Skills,
  "ember-archmage": emberArchmageSkills,
  "ember-blitz": emberBlitzSkills,
  "ember-caldera": emberCalderaSkills,
  "ember-comet": emberCometSkills,
  "ember-hellfire": emberHellfireSkills,
  "ember-inferno": emberInfernoSkills,
  "ember-meteor": emberMeteorSkills,
  "ember-obsidian": emberObsidianSkills,
  "ember-phoenix": emberPhoenixSkills,
  "ember-pyro": emberPyroSkills,
  "ember-sovereign": emberSovereignSkills,
  "ember-titan": emberTitanSkills,
} satisfies Record<string, EvolutionSkillPair>;
