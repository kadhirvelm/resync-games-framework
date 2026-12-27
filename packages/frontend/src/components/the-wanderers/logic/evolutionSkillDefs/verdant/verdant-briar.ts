import { plantAtCast, plantOnArrival, poison, stun } from "../shared";
import type { EvolutionSkillPair } from "../types";

/** Earth evolution skill pair for `verdant-briar`. */
export const verdantBriarSkills = {
  ability: {
    combo:
      "Sprouts all Seeds into snarling briar traps and mini guillotines for 1.65x damage and wider snares and blades. Drops a Seed on impact and extra Seeds on kills.",
    cooldownSeconds: 4.6,
    description:
      "Crimson briars pull enemies in and stun them, then a massive venomous guillotine blade drops and leaves a Seed. Enemies below a third of their Health take over double damage, kills drop extra Seeds, and nearby enemy deaths ready your movement skill.",
    manaCost: 18,
    name: "Briar Guillotine",
    sprout: {
      anchor: "target",
      cue: "evo-seed-bloom",
      damageMultiplier: 1.65,
      note: "1.65x damage, wider snare and blade, and chain-sprouts all live Seeds into mini guillotines",
      radius: 3.8,
      radiusBonus: 0.6,
      vfx: "evo-briar-snare",
    },
    steps: [
      {
        at: "target",
        cue: "evo-bramble",
        onKill: "plant",
        strike: {
          kind: "burst",
          push: -2.2,
          radius: 4.0,
          scale: 0.45,
          status: stun(0.85),
        },
        vfx: "evo-briar-snare",
      },
      {
        at: "target",
        cue: "evo-guillotine",
        delay: 0.55,
        onKill: "plant",
        strike: {
          kind: "burst",
          radius: 3.2,
          scale: 1.75,
          status: poison(0.14),
          versus: { multiplier: 2.25, state: "wounded" },
        },
        vfx: "evo-guillotine-blade",
      },
      {
        at: "target",
        delay: 0.56,
        strike: { kind: "plant" },
      },
      {
        at: "echoes",
        cue: "evo-seed-bloom",
        strike: {
          kind: "burst",
          push: -1.4,
          radius: 3.0,
          scale: 0.4,
          status: poison(0.1),
        },
        vfx: "evo-briar-snare",
      },
      {
        at: "echoes",
        cue: "evo-guillotine",
        delay: 0.45,
        onKill: "plant",
        strike: {
          kind: "burst",
          radius: 2.4,
          scale: 1.15,
          status: poison(0.12),
          versus: { multiplier: 2.25, state: "wounded" },
        },
        vfx: "evo-guillotine-blade",
      },
    ],
  },
  movement: {
    combo: "Leaves a Seed at both ends.",
    cooldownSeconds: 2.4,
    description:
      "Slip through golden-veined briar roots and rise behind the enemy you are aiming at in a poisoning thorn burst.",
    mechanic: "shadow-step",
    name: "Briar Ambush",
    params: { behindOffset: 1.1, visualTheme: "briar" },
    range: 6,
    steps: [
      plantAtCast("evo-briar-ambush"),
      {
        at: "self",
        cue: "evo-briar-ambush",
        delay: 0.06,
        strike: {
          kind: "burst",
          radius: 1.8,
          scale: 0.6,
          status: poison(0.1),
        },
        vfx: "evo-briar-snare",
      },
      plantOnArrival(0.06),
    ],
  },
} satisfies EvolutionSkillPair;
