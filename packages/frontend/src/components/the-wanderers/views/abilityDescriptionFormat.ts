import type { EvolutionStep } from "../logic/evolutionSkillDefs/types";
import {
  ECHO_LIFETIME_SECONDS,
  evolutionPotency,
  findEvolutionSkillByAbilityId,
} from "../logic/evolutionSkills";
import type { GameplayState } from "../logic/gameplayTypes";
import { MAX_POISON_STACKS } from "../logic/meleeSkills";

/** Semantic token categories used to highlight key mechanics in ability text. */
export type DescriptionTokenKind =
  "echo" | "number" | "plain" | "status" | "support";

/** One inline text span produced from an ability description sentence. */
export interface DescriptionToken {
  kind: DescriptionTokenKind;
  offset: number;
  text: string;
}

/** Live numeric breakdown extracted from an evolution ability's steps. */
export interface AbilityKeywordMetrics {
  barrier?: { amount: number; percent: number; seconds: number };
  burn?: { dps: number; seconds: number };
  chill?: { seconds: number };
  heal?: { amount: number; percent: number };
  poison?: { dps: number; maxStacks: number; seconds: number };
  stun?: { seconds: number };
  zone?: { dps: number; seconds: number };
}

/** Structured tooltip content shown when hovering/focusing a keyword token. */
export interface AbilityKeywordTooltip {
  detail?: string;
  summary: string;
  title: string;
}

const KEYWORD_PATTERN =
  /([+-]?\d+(?:\.\d+)?(?:x|s|m|%)|\b(?:doubles?|triples?)\b|\b(?:Seeds?|Wisps?|Cinders?|Crystals?)\b|\b(?:poisons?|poisoned|poisoning|burns?|burning|burned|chills?|chilled|freezes?|freezing|frozen|stuns?|stunned|stunning|slows?|slowed|slowing)\b|\b(?:heals?|healing|healed|barriers?)\b)/gi;

const ECHO_WORD = /^(?:seeds?|wisps?|cinders?|crystals?)$/i;
const STATUS_WORD =
  /^(?:poisons?|poisoned|poisoning|burns?|burning|burned|chills?|chilled|freezes?|freezing|frozen|stuns?|stunned|stunning|slows?|slowed|slowing)$/i;
const SUPPORT_WORD = /^(?:heals?|healing|healed|barriers?)$/i;
const NUMBER_WORD = /^(?:[+-]?\d+(?:\.\d+)?(?:x|s|m|%)|doubles?|triples?)$/i;

/**
 * Formats seconds cleanly without unnecessary trailing `.0`.
 * @param seconds - Duration in seconds
 * @returns Compact seconds label (e.g. `"4s"` or `"1.5s"`)
 */
function formatSeconds(seconds: number): string {
  const rounded = Math.round(seconds * 10) / 10;
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)}s`;
}

/**
 * Classifies one matched keyword token for restrained, consistent styling.
 * @param match - Matched substring
 * @returns Semantic token kind
 */
function classifyToken(match: string): DescriptionTokenKind {
  if (ECHO_WORD.test(match)) return "echo";
  if (STATUS_WORD.test(match)) return "status";
  if (SUPPORT_WORD.test(match)) return "support";
  if (NUMBER_WORD.test(match)) return "number";
  return "plain";
}

/**
 * Splits a compact text block into trimmed standalone sentences while keeping
 * decimal numbers like `1.7x` or `+1.5s` intact.
 * @param text - Input description or combo string
 * @returns Array of trimmed sentences
 */
export function splitDescriptionSentences(text: string): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  return trimmed
    .split(/(?<=[.!?])\s+(?=[A-Z])/)
    .map((part) => part.trim())
    .filter(Boolean);
}

/**
 * Tokenizes a sentence into plain text and restrained semantic highlight spans
 * (numbers/multipliers, Echo names, statuses, and healing/barrier terms).
 * @param text - Input sentence
 * @returns Ordered list of typed inline tokens
 */
export function tokenizeAbilityText(text: string): DescriptionToken[] {
  const tokens: DescriptionToken[] = [];
  let lastIndex = 0;
  for (const match of text.matchAll(KEYWORD_PATTERN)) {
    const start = match.index ?? 0;
    const value = match[0];
    if (start > lastIndex) {
      tokens.push({
        kind: "plain",
        offset: lastIndex,
        text: text.slice(lastIndex, start),
      });
    }
    tokens.push({ kind: classifyToken(value), offset: start, text: value });
    lastIndex = start + value.length;
  }
  if (lastIndex < text.length) {
    tokens.push({
      kind: "plain",
      offset: lastIndex,
      text: text.slice(lastIndex),
    });
  }
  return tokens;
}

/**
 * Extracts live status, zone, heal, and barrier metrics from an ordered list
 * of evolution skill steps so keyword tooltips show real combat numbers.
 * @param steps - Ordered steps (main cast steps first, echo steps second)
 * @param attackDamage - Player's current derived Attack stat
 * @param maxHealth - Player's current derived Max Health stat
 * @param potency - Level-based evolution skill potency multiplier
 * @returns Populated `AbilityKeywordMetrics` object
 */
function collectStepMetrics(
  steps: readonly EvolutionStep[],
  attackDamage: number,
  maxHealth: number,
  potency: number,
): AbilityKeywordMetrics {
  const metrics: AbilityKeywordMetrics = {};

  const recordStatus = (kind: string, seconds: number, dps?: number): void => {
    if (kind === "poison" && !metrics.poison) {
      metrics.poison = {
        dps: Math.max(1, dps ?? 1),
        maxStacks: MAX_POISON_STACKS,
        seconds,
      };
    } else if (kind === "burn" && !metrics.burn) {
      metrics.burn = { dps: Math.max(1, dps ?? 1), seconds };
    } else if (kind === "chill" && !metrics.chill) {
      metrics.chill = { seconds };
    } else if (kind === "stun" && !metrics.stun) {
      metrics.stun = { seconds };
    }
  };

  for (const step of steps) {
    const { strike } = step;
    if (strike.kind === "zone") {
      if (!metrics.zone && strike.every > 0) {
        const tickDamage = Math.max(
          1,
          Math.round(attackDamage * strike.tick * potency),
        );
        metrics.zone = {
          dps: Math.max(1, Math.round(tickDamage / strike.every)),
          seconds: strike.seconds,
        };
      }
      if (strike.status) {
        const dps = Math.round(attackDamage * strike.status.power * potency);
        recordStatus(strike.status.kind, strike.status.seconds, dps);
      }
    } else if (strike.kind === "burst" || strike.kind === "zap") {
      if (strike.status) {
        const dps = Math.round(attackDamage * strike.status.power * potency);
        recordStatus(strike.status.kind, strike.status.seconds, dps);
      }
    } else if (strike.kind === "volley") {
      const volleyStatusDps = Math.max(
        1,
        Math.round(attackDamage * strike.scale * potency * 0.25),
      );
      for (const mod of strike.modifiers) {
        if (mod.kind !== "status") continue;
        recordStatus(
          mod.effect.kind,
          mod.effect.durationSeconds,
          volleyStatusDps,
        );
      }
    } else if (strike.kind === "mend" && !metrics.heal) {
      metrics.heal = {
        amount: Math.max(1, Math.round(maxHealth * strike.healthRatio)),
        percent: Math.round(strike.healthRatio * 100),
      };
    } else if (strike.kind === "ward" && !metrics.barrier) {
      metrics.barrier = {
        amount: Math.max(1, Math.round(maxHealth * strike.healthRatio)),
        percent: Math.round(strike.healthRatio * 100),
        seconds: strike.seconds,
      };
    } else if (strike.kind === "citadel" && !metrics.barrier) {
      metrics.barrier = {
        amount: Math.max(1, Math.round(maxHealth * strike.healthRatio)),
        percent: Math.round(strike.healthRatio * 100),
        seconds: strike.barrierSeconds,
      };
    } else if (strike.kind === "obelisk-form" && !metrics.barrier) {
      metrics.barrier = {
        amount: Math.max(1, Math.round(maxHealth * strike.healthRatio)),
        percent: Math.round(strike.healthRatio * 100),
        seconds: strike.shieldSeconds,
      };
    }
  }

  return metrics;
}

/**
 * Computes live keyword metrics (poison/burn DPS, zone DPS, chill/stun
 * duration, heal/barrier values) for an equipped evolution ability or movement.
 * @param abilityId - Equipped ability or movement ID
 * @param gameplay - Current gameplay state (level and derived stats)
 * @returns Live keyword metrics for tooltip rendering
 */
export function computeEvolutionKeywordMetrics(
  abilityId: string | undefined,
  gameplay: Pick<GameplayState, "level" | "stats">,
): AbilityKeywordMetrics {
  const skill = findEvolutionSkillByAbilityId(abilityId);
  if (!skill || !abilityId) return {};
  const isMovement = abilityId.startsWith("evo-move-");
  const rawSteps = isMovement
    ? skill.pair.movement.steps
    : skill.pair.ability.steps;
  const orderedSteps = [
    ...rawSteps.filter((step) => step.at !== "echoes"),
    ...rawSteps.filter((step) => step.at === "echoes"),
  ];
  return collectStepMetrics(
    orderedSteps,
    gameplay.stats.attackDamage,
    gameplay.stats.maxHealth,
    evolutionPotency(gameplay.level),
  );
}

/**
 * Resolves the explanatory tooltip for a highlighted keyword token, enriched
 * with live per-second damage or duration numbers when available.
 * @param tokenText - Highlighted word as displayed in the description
 * @param kind - Semantic token kind
 * @param metrics - Optional live ability metrics from `computeEvolutionKeywordMetrics`
 * @returns Tooltip content, or `null` when the token has no tooltip
 */
export function resolveKeywordTooltip(
  tokenText: string,
  kind: DescriptionTokenKind,
  metrics?: AbilityKeywordMetrics,
): AbilityKeywordTooltip | null {
  if (kind === "plain" || kind === "number") return null;
  const lower = tokenText.toLowerCase();

  if (lower.startsWith("poison")) {
    if (metrics?.poison) {
      const { dps, maxStacks, seconds } = metrics.poison;
      const maxDps = dps * maxStacks;
      const detail = metrics.zone
        ? `Patch deals ${metrics.zone.dps} dmg/sec for ${formatSeconds(metrics.zone.seconds)} and applies Poison. Poisoned enemies also take +20% DoT damage.`
        : `Stacks up to ${maxStacks}× and increases DoT damage taken by +20%.`;
      return {
        detail,
        summary: `Deals ${dps} dmg/sec per stack for ${formatSeconds(seconds)} (up to ${maxStacks}× = ${maxDps} dmg/sec).`,
        title: "Poison",
      };
    }
    return {
      detail: "Increases DoT damage taken by +20%.",
      summary: `Damage over time that stacks up to ${MAX_POISON_STACKS}×.`,
      title: "Poison",
    };
  }

  if (lower.startsWith("burn")) {
    if (metrics?.burn) {
      const { dps, seconds } = metrics.burn;
      const detail = metrics.zone
        ? `Zone deals ${metrics.zone.dps} dmg/sec for ${formatSeconds(metrics.zone.seconds)} and keeps Burn active.`
        : "Fire damage over time.";
      return {
        detail,
        summary: `Deals ${dps} fire dmg/sec for ${formatSeconds(seconds)}.`,
        title: "Burn",
      };
    }
    return {
      summary: "Deals continuous fire damage over time.",
      title: "Burn",
    };
  }

  if (lower.startsWith("chill") || lower.startsWith("slow")) {
    if (metrics?.chill) {
      return {
        summary: `Slows enemy movement and attack recovery for ${formatSeconds(metrics.chill.seconds)}.`,
        title: "Chill",
      };
    }
    return {
      summary: "Slows enemy movement and attack recovery.",
      title: "Chill",
    };
  }

  if (
    lower.startsWith("stun") ||
    lower.startsWith("freez") ||
    lower.startsWith("froz")
  ) {
    const title =
      lower.startsWith("freez") || lower.startsWith("froz") ? "Freeze" : "Stun";
    if (metrics?.stun) {
      return {
        detail: "Interrupts enemy wind-ups (40% duration on bosses).",
        summary: `Stops enemies from moving or attacking for ${formatSeconds(metrics.stun.seconds)}.`,
        title,
      };
    }
    return {
      detail: "Interrupts enemy wind-ups (40% duration on bosses).",
      summary: "Stops enemies from moving or attacking.",
      title,
    };
  }

  if (lower.startsWith("heal")) {
    if (metrics?.heal) {
      return {
        summary: `Restores ${metrics.heal.amount} HP (${metrics.heal.percent}% max HP).`,
        title: "Heal",
      };
    }
    return {
      summary: "Restores your Health.",
      title: "Heal",
    };
  }

  if (lower.startsWith("barrier")) {
    if (metrics?.barrier) {
      return {
        detail: "Absorbs incoming damage before your Health bar.",
        summary: `Shields for ${metrics.barrier.amount} HP (${metrics.barrier.percent}% max HP) for ${formatSeconds(metrics.barrier.seconds)}.`,
        title: "Barrier",
      };
    }
    return {
      summary: "Temporary shield that absorbs incoming damage before Health.",
      title: "Barrier",
    };
  }

  if (lower.startsWith("seed")) {
    return {
      detail: `Unspent Seeds burst automatically after ${ECHO_LIFETIME_SECONDS}s.`,
      summary:
        "Earth Echo planted by movement skills. Cast an Earth ability to sprout all live Seeds.",
      title: "Seeds",
    };
  }

  if (lower.startsWith("wisp") || lower.startsWith("cinder")) {
    return {
      detail: `Unspent Wisps burst automatically after ${ECHO_LIFETIME_SECONDS}s.`,
      summary:
        "Fire Echo orbiting you from movement skills. Cast a Fire ability to unleash all orbiting Wisps.",
      title: "Fire Wisps",
    };
  }

  if (lower.startsWith("crystal")) {
    return {
      detail: `Unspent Crystals shatter automatically after ${ECHO_LIFETIME_SECONDS}s.`,
      summary:
        "Frost Echo planted by movement skills. Cast a Frost ability to trigger all live Crystals.",
      title: "Crystals",
    };
  }

  return null;
}
