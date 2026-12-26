import { describe, expect, test } from "bun:test";
import { resolveEvolutionAbilityDescriptionParts } from "../logic/evolutionSkills";
import { createInitialGameplayState } from "../logic/gameplayLoop";
import {
  computeEvolutionKeywordMetrics,
  resolveKeywordTooltip,
  splitDescriptionSentences,
  tokenizeAbilityText,
} from "../views/abilityDescriptionFormat";

describe("abilityDescriptionFormat", () => {
  test("splits multi-sentence ability text without breaking decimals", () => {
    expect(
      splitDescriptionSentences(
        "Sprouts all Seeds for 1.7x damage and +1.5s duration. Root kills drop fresh Seeds.",
      ),
    ).toEqual([
      "Sprouts all Seeds for 1.7x damage and +1.5s duration.",
      "Root kills drop fresh Seeds.",
    ]);
  });

  test("classifies numbers, Echo resources, statuses, and support words", () => {
    const tokens = tokenizeAbilityText(
      "Sprouts all Seeds for 2x poison damage and +1.5s healing barrier.",
    );
    expect(tokens.filter((t) => t.kind === "echo").map((t) => t.text)).toEqual([
      "Seeds",
    ]);
    expect(
      tokens.filter((t) => t.kind === "number").map((t) => t.text),
    ).toEqual(["2x", "+1.5s"]);
    expect(
      tokens.filter((t) => t.kind === "status").map((t) => t.text),
    ).toEqual(["poison"]);
    expect(
      tokens.filter((t) => t.kind === "support").map((t) => t.text),
    ).toEqual(["healing", "barrier"]);
  });

  test("resolves structured parts for evolution abilities and movements", () => {
    const ability = resolveEvolutionAbilityDescriptionParts(
      "evo-class-verdant-1",
      "fallback",
    );
    expect(ability.affinity).toBe("verdant");
    expect(ability.summary).toBe(
      "Grow a 4s bramble patch around you that poisons enemies inside.",
    );
    expect(ability.combo).toBe("Sprouts all Seeds into 3s bramble patches.");
    expect(ability.expiry).toBeUndefined();

    const movement = resolveEvolutionAbilityDescriptionParts(
      "evo-move-verdant-1",
      "fallback",
    );
    expect(movement.affinity).toBe("verdant");
    expect(movement.combo).toContain("Seed");
    expect(movement.expiry).toContain("Unspent Seeds burst after");

    const plain = resolveEvolutionAbilityDescriptionParts(
      "non-evolution-id",
      "Plain ability text.",
    );
    expect(plain).toEqual({ summary: "Plain ability text." });
  });

  test("computes live poison & patch DPS tooltips for Bramble Surge and other evolutions", () => {
    const base = createInitialGameplayState();
    const gameplay = {
      ...base,
      level: 10,
      stats: { ...base.stats, attackDamage: 40, maxHealth: 200 },
    };

    const brambleMetrics = computeEvolutionKeywordMetrics(
      "evo-class-verdant-1",
      gameplay,
    );
    expect(brambleMetrics.poison).toEqual({
      dps: 2,
      maxStacks: 5,
      seconds: 4,
    });
    expect(brambleMetrics.zone).toEqual({
      dps: 16,
      seconds: 4,
    });

    const poisonTip = resolveKeywordTooltip(
      "poisons",
      "status",
      brambleMetrics,
    );
    expect(poisonTip?.title).toBe("Poison");
    expect(poisonTip?.summary).toContain("2 dmg/sec per stack for 4s");
    expect(poisonTip?.summary).toContain("10 dmg/sec");
    expect(poisonTip?.detail).toContain("Patch deals 16 dmg/sec for 4s");

    const seedTip = resolveKeywordTooltip("Seeds", "echo", brambleMetrics);
    expect(seedTip?.title).toBe("Seeds");
    expect(seedTip?.summary).toContain("Earth Echo");

    const emberMetrics = computeEvolutionKeywordMetrics(
      "evo-class-ember-1",
      gameplay,
    );
    const burnTip = resolveKeywordTooltip("burning", "status", emberMetrics);
    expect(burnTip?.title).toBe("Burn");
    expect(burnTip?.summary).toContain("fire dmg/sec");

    const bastionMetrics = computeEvolutionKeywordMetrics(
      "evo-class-verdant-bastion",
      gameplay,
    );
    const barrierTip = resolveKeywordTooltip(
      "barrier",
      "support",
      bastionMetrics,
    );
    expect(barrierTip?.title).toBe("Barrier");
    expect(barrierTip?.summary).toContain("HP");

    const worldtreeMetrics = computeEvolutionKeywordMetrics(
      "evo-class-verdant-worldtree",
      gameplay,
    );
    const healTip = resolveKeywordTooltip("heals", "support", worldtreeMetrics);
    expect(healTip?.title).toBe("Heal");
    expect(healTip?.summary).toContain("Restores");
  });
});
