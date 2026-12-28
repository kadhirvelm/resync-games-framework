import { burn, plantAtCast, plantOnArrival } from "../shared";
import type { EvolutionSkillPair } from "../types";

/** Fire evolution skill pair for `ember-hellfire`. */
export const emberHellfireSkills = {
  ability: {
    combo:
      "Every orbiting Wisp instantly turns into a burning skull that follows you for 7s, shooting blue fire at nearby enemies.",
    cooldownSeconds: 4.6,
    description:
      "Curse nearby enemies with blue fire that spreads like an infection on death. After two seconds the curse ruptures anyone still burning. Enemies killed by blue fire rise as burning skulls that follow you for 7s, shooting blue fire at nearby foes.",
    manaCost: 20,
    name: "Bluefire Curse",
    steps: [
      {
        at: "cast",
        cue: "evo-curse",
        strike: {
          deathCurse: {
            archetypeId: "bluefire-skull",
            color: "#38bdf8",
            cue: "evo-curse",
            damagePerSecondRatio: 0.14,
            generations: 3,
            maxSkulls: 6,
            seconds: 5,
            skullBoltScale: 0.18,
            skullLifetimeSeconds: 7,
            spreadRadius: 5,
            vfx: "evo-bluefire",
          },
          kind: "burst",
          radius: 4.2,
          scale: 0.4,
          status: burn(0.2, 4),
        },
        vfx: "evo-bluefire",
      },
      {
        at: "echoes",
        cue: "evo-curse",
        strike: {
          archetypeId: "bluefire-skull",
          count: 1,
          kind: "summon",
          lifetimeSeconds: 7,
          maxActive: 6,
          scale: 0.18,
          status: burn(0.08, 3),
        },
        vfx: "evo-bluefire",
      },
      {
        at: "self",
        cue: "evo-curse",
        delay: 2,
        onKill: "plant",
        strike: {
          deathCurse: {
            archetypeId: "bluefire-skull",
            color: "#38bdf8",
            cue: "evo-curse",
            damagePerSecondRatio: 0.14,
            generations: 3,
            maxSkulls: 6,
            seconds: 5,
            skullBoltScale: 0.18,
            skullLifetimeSeconds: 7,
            spreadRadius: 5,
            vfx: "evo-bluefire",
          },
          kind: "burst",
          radius: 7,
          scale: 0.6,
          versus: { consume: true, multiplier: 2.6, state: "burn" },
        },
        vfx: "evo-bluefire",
      },
    ],
  },
  movement: {
    combo: "Ignites three orbiting Wisps along the way.",
    cooldownSeconds: 3,
    description:
      "Turn into a roaring bluefire wisp, surge through enemies and walls, then stay in wisp form for 2.2s—phasing through enemies and igniting everyone you touch.",
    mechanic: "transformation",
    name: "Wisp Walk",
    params: {
      contactBurnDamageRatio: 0.18,
      contactBurnSeconds: 3.5,
      dashDelaySeconds: 0.08,
      dashDistance: 4.8,
      dashDurationSeconds: 0.24,
      durationSeconds: 2.2,
      speedMultiplier: 1.55,
      transformKind: "spirit",
      visualTheme: "wisp-walk",
    },
    range: 4.8,
    steps: [plantAtCast("evo-curse"), plantOnArrival(0.5), plantOnArrival(1.1)],
  },
} satisfies EvolutionSkillPair;
