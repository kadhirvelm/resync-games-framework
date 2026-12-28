import { burn, plantAtCast } from "../shared";
import type { EvolutionSkillPair } from "../types";

/** Fire evolution skill pair for `ember-comet`. */
export const emberCometSkills = {
  ability: {
    combo:
      "Consumes every orbiting Wisp. Each Wisp strengthens the burning aura (+0.45 radius, +0.6s, +0.06 tick, +0.04 burn) and speed boost (+8% speed, +0.4s).",
    cooldownSeconds: 4.5,
    description:
      "Light yourself on fire for 3.2s in a burning aura that continually damages and burns nearby enemies, and gain a 2.2s speed boost. Consuming orbiting Wisps increases both.",
    manaCost: 16,
    name: "Comet Flare",
    steps: [
      {
        at: "self",
        cue: "evo-erupt",
        strike: {
          consumeEchoes: {
            durationSecondsPerEcho: 0.6,
            radiusPerEcho: 0.45,
            statusPowerPerEcho: 0.04,
            tickPerEcho: 0.06,
          },
          every: 0.4,
          follow: true,
          kind: "zone",
          radius: 2.3,
          seconds: 3.2,
          status: burn(0.14, 3),
          tick: 0.18,
          zone: "flame",
        },
        vfx: "evo-flame-aura",
      },
      {
        at: "self",
        strike: {
          consumeEchoes: {
            durationSecondsPerEcho: 0.4,
            ratioPerEcho: 0.08,
          },
          kind: "haste",
          ratio: 0.2,
          seconds: 2.2,
        },
      },
    ],
  },
  movement: {
    combo:
      "Ignites an orbiting Wisp and grants a brief speed boost as the dash ends.",
    cooldownSeconds: 2.4,
    description:
      "Blaze forward through enemies with a longer dash and gain a brief speed boost on arrival. A hit returns part of the cooldown and a kill returns all of it.",
    mechanic: "reset-dash",
    name: "Comet Dash",
    params: { distance: 6.4, radius: 0.9, visualTheme: "comet-dash" },
    range: 6.4,
    steps: [
      plantAtCast("evo-move-ember"),
      {
        at: "self",
        delay: 0,
        strike: { kind: "haste", ratio: 0.2, seconds: 1.8 },
      },
    ],
  },
} satisfies EvolutionSkillPair;
