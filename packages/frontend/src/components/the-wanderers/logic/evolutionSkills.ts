import type { AffinityPath } from "../data/regionContent";
import { emberSkills } from "./evolutionSkillDefs/ember";
import { frostSkills } from "./evolutionSkillDefs/frost";
import {
  ECHO_LIFETIME_SECONDS,
  ECHO_NAMES,
  type EvolutionSkillPair,
  FROST_PYLON_MAX_LIFETIME_SECONDS,
} from "./evolutionSkillDefs/types";
import { verdantSkills } from "./evolutionSkillDefs/verdant";

export {
  applySproutEmpowerToStrike,
  DEFAULT_FROST_PYLON_SPEC,
  ECHO_EXPIRY_RADIUS,
  ECHO_EXPIRY_SCALE,
  ECHO_LIFETIME_SECONDS,
  ECHO_NAMES,
  EVOLUTION_CUES,
  EVOLUTION_VFX_SLOTS,
  type EvolutionAbilityChargeSpec,
  type EvolutionAbilitySkill,
  type EvolutionBluefireCurse,
  type EvolutionCue,
  type EvolutionMovementSkill,
  type EvolutionSkillPair,
  type EvolutionSproutEmpower,
  type EvolutionStatus,
  type EvolutionStep,
  type EvolutionStrike,
  type EvolutionVersus,
  type EvolutionVfxSlot,
  FROST_PYLON_MAX_LIFETIME_SECONDS,
  type FrostPylonShatterExtra,
  type FrostPylonSpec,
} from "./evolutionSkillDefs/types";

/** All 39 skill pairs, keyed by `<affinity>-1` or branching form ID. */
export const EVOLUTION_SKILLS = {
  ...emberSkills,
  ...frostSkills,
  ...verdantSkills,
} as const;

/** Key of one evolution's skill pair. */
export type EvolutionSkillKey = keyof typeof EVOLUTION_SKILLS;

/**
 * Looks up a skill pair by key.
 * @param key - Skill key, usually a form ID
 * @returns The pair, or `undefined` for an unknown key
 */
export function getEvolutionSkillPair(
  key: string | null | undefined,
): EvolutionSkillPair | undefined {
  if (!key || !Object.hasOwn(EVOLUTION_SKILLS, key)) return undefined;
  return EVOLUTION_SKILLS[key as EvolutionSkillKey];
}

const ABILITY_ID_PREFIX = "evo-class-";
const MOVEMENT_ID_PREFIX = "evo-move-";

/**
 * Finds the skill pair behind an equipped class ability or movement.
 * Saved runs hold a copy of the ability, so resolving by ID also moves old
 * saves onto the current behavior.
 * @param abilityId - Equipped ability ID
 * @returns Skill key and pair, or `undefined` for anything that is not an evolution skill
 */
export function findEvolutionSkillByAbilityId(
  abilityId: string | undefined,
): { key: EvolutionSkillKey; pair: EvolutionSkillPair } | undefined {
  if (!abilityId) return undefined;
  let key: string | undefined;
  if (abilityId.startsWith(ABILITY_ID_PREFIX))
    key = abilityId.slice(ABILITY_ID_PREFIX.length);
  else if (abilityId.startsWith(MOVEMENT_ID_PREFIX))
    key = abilityId.slice(MOVEMENT_ID_PREFIX.length);
  const pair = getEvolutionSkillPair(key);
  return pair && key ? { key: key as EvolutionSkillKey, pair } : undefined;
}

/**
 * Formats the player-facing Echo expiry note for evolution movement skills.
 * @param affinity - Skill element (`ember`, `frost`, or `verdant`)
 * @returns Short note describing when unspent Echoes burst on their own
 */
export function formatEvolutionEchoExpiryNote(affinity: AffinityPath): string {
  const lifetime =
    affinity === "frost"
      ? FROST_PYLON_MAX_LIFETIME_SECONDS
      : ECHO_LIFETIME_SECONDS;
  return `Unspent ${ECHO_NAMES[affinity].plural} burst after ${lifetime}s.`;
}

/**
 * Formats the full description for an evolution class ability or movement skill,
 * combining its base description, Echo combo effect, and (for movements) the
 * automatic Echo expiry burst so tooltips and Weapon Forge match actual play.
 * @param pair - Evolution skill pair from `EVOLUTION_SKILLS`
 * @param kind - `"ability"` for the class ability or `"movement"` for Space
 * @param affinity - Skill element (`ember`, `frost`, or `verdant`)
 * @returns Full player-facing description string
 */
export function formatEvolutionSkillDescription(
  pair: EvolutionSkillPair,
  kind: "ability" | "movement",
  affinity: AffinityPath,
): string {
  if (kind === "ability") {
    return `${pair.ability.description} ${pair.ability.combo}`;
  }
  return `${pair.movement.description} ${pair.movement.combo} ${formatEvolutionEchoExpiryNote(affinity)}`;
}

/** Structured parts of an ability description for scannable card layouts. */
export interface EvolutionAbilityDescriptionParts {
  affinity?: AffinityPath;
  combo?: string;
  expiry?: string;
  summary: string;
}

/**
 * Resolves structured description parts (lead summary, Echo combo, and
 * movement Echo expiry note) for an ability ID so UI cards can render
 * scannable bullets instead of a single dense paragraph.
 * @param abilityId - Equipped ability or movement ID
 * @param fallback - Stored description for non-evolution abilities
 * @returns Structured description parts
 */
export function resolveEvolutionAbilityDescriptionParts(
  abilityId: string | undefined,
  fallback: string,
): EvolutionAbilityDescriptionParts {
  const skill = findEvolutionSkillByAbilityId(abilityId);
  if (!skill || !abilityId) {
    return { summary: fallback };
  }
  let affinity: AffinityPath = "verdant";
  if (skill.key.startsWith("ember")) affinity = "ember";
  else if (skill.key.startsWith("frost")) affinity = "frost";
  const isMovement = abilityId.startsWith(MOVEMENT_ID_PREFIX);
  if (isMovement) {
    return {
      affinity,
      combo: skill.pair.movement.combo,
      expiry: formatEvolutionEchoExpiryNote(affinity),
      summary: skill.pair.movement.description,
    };
  }
  return {
    affinity,
    combo: skill.pair.ability.combo,
    summary: skill.pair.ability.description,
  };
}

/**
 * Resolves the live description for an ability ID from `evolutionSkills.ts` so
 * existing saved runs and UI surfaces always reflect current skill behavior.
 * @param abilityId - Equipped ability or movement ID
 * @param fallback - Stored description for non-evolution abilities
 * @returns Up-to-date player-facing description
 */
export function resolveEvolutionAbilityDescription(
  abilityId: string | undefined,
  fallback: string,
): string {
  const parts = resolveEvolutionAbilityDescriptionParts(abilityId, fallback);
  if (!parts.affinity) return fallback;
  return [parts.summary, parts.combo, parts.expiry].filter(Boolean).join(" ");
}

/** First level that offers an evolution skill. */
const EVOLUTION_SKILL_BASE_LEVEL = 10;
/** Potency gained per level after that. */
const EVOLUTION_POTENCY_PER_LEVEL = 0.03;

/**
 * Damage multiplier shared by every evolution skill at a given level.
 *
 * From level 10 to 30, Attack grows about 3.5x while common enemy Health grows
 * about 5.9x. Weapons close that gap with gems and class skills have none, so
 * this does it for them. It depends only on level, never on tier, which is what
 * keeps a level 10 skill worth holding until the end of the dungeon.
 * @param level - Current character level
 * @returns `1` at level 10 and below, rising to `1.6` at level 30
 */
export function evolutionPotency(level: number): number {
  const levels = Math.min(20, Math.max(0, level - EVOLUTION_SKILL_BASE_LEVEL));
  return Number((1 + levels * EVOLUTION_POTENCY_PER_LEVEL).toFixed(3));
}
