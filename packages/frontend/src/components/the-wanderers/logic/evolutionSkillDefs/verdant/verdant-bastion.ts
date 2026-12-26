import { plantAtCast, stun } from "../shared";
import type { EvolutionSkillPair } from "../types";

/** Earth evolution skill pair for `verdant-bastion`. */
export const verdantBastionSkills = {
  ability: {
    combo:
      "Sprouts every live Seed into a 4s mini-citadel (half duration) blocking enemy shots. Main cast gains 1.6x damage, 1.5x barrier, and +2s duration. Pulse kills drop fresh Seeds.",
    cooldownSeconds: 9,
    description:
      "Drop 6 colossal tectonic obelisks that link into an 8s ward blocking incoming enemy shots while enemies can still rush in. Your 2.5s barrier stays refreshed inside and on crossing the wall.",
    manaCost: 22,
    name: "Rune Citadel",
    sprout: {
      anchor: "cast",
      cue: "evo-seed-bloom",
      damageMultiplier: 1.6,
      durationBonusSeconds: 2,
      note: "1.6x damage, 1.5x barrier, +2s citadel duration, and chain-sprouts all live Seeds",
      radius: 3.5,
      sproutAllSeeds: true,
      supportMultiplier: 1.5,
      vfx: "evo-obelisk",
    },
    steps: [
      {
        at: "cast",
        cue: "evo-quake",
        strike: {
          barrierSeconds: 2.5,
          healthRatio: 0.12,
          kind: "citadel",
          pillarCount: 6,
          push: 1.4,
          radius: 3.2,
          scale: 1.15,
          seconds: 8,
        },
        vfx: "evo-obelisk",
      },
      {
        at: "cast",
        cue: "evo-quake",
        delay: 0.65,
        onKill: "plant",
        repeat: { count: 5, every: 1.2 },
        strike: { kind: "burst", radius: 4, scale: 0.6 },
        vfx: "evo-stone",
      },
      {
        at: "echoes",
        cue: "evo-obelisk",
        delay: 0.2,
        strike: {
          barrierSeconds: 2.5,
          healthRatio: 0.12,
          kind: "citadel",
          pillarCount: 6,
          push: 1.1,
          radius: 1.45,
          scale: 0.65,
          seconds: 4,
        },
        vfx: "evo-obelisk",
      },
    ],
  },
  movement: {
    combo: "Leaves a Seed under the obelisk.",
    cooldownSeconds: 3.4,
    description:
      "Tunnel ahead and burst out as an invulnerable obelisk for 0.5s, stunning enemies. When it shatters, return with a heavy 4s shield.",
    mechanic: "burrow",
    name: "Obelisk Drop",
    params: {
      distance: 4.2,
      durationSeconds: 0.45,
      eruptDamageRatio: 0.6,
      eruptKnockbackDist: 1.6,
      eruptRadius: 2.2,
      passDamageRatio: 0.3,
      passRadius: 1.1,
      visualTheme: "obelisk",
    },
    range: 4.2,
    steps: [
      plantAtCast("evo-move-verdant"),
      {
        at: "cast",
        cue: "evo-obelisk",
        delay: 0.45,
        strike: { kind: "burst", radius: 2, scale: 0.55, status: stun(0.6) },
        vfx: "evo-obelisk",
      },
      {
        at: "self",
        cue: "evo-obelisk",
        delay: 0.45,
        strike: {
          healthRatio: 0.22,
          kind: "obelisk-form",
          seconds: 0.5,
          shieldSeconds: 4,
        },
      },
    ],
  },
} satisfies EvolutionSkillPair;
