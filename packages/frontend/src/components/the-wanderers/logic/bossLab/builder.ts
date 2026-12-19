import {
  ALL_ENEMY_BODY_SHAPES,
  ALL_ENEMY_INTERACTION_TRAITS,
  ALL_ENEMY_MOVEMENT_BEHAVIORS,
  ALL_ENEMY_SIGNATURE_ATTACKS,
  ENEMY_SIGNATURE_ATTACK_CATALOG,
} from "../enemyLab";
import type {
  EnemyInteractionTraitId,
  EnemyMovementBehaviorId,
  EnemySignatureAttackId,
} from "../enemyLab/types";
import type { MeleeWeaponKind } from "../meleeSkills";
import type { RangedWeaponKind } from "../rangedProjectiles";
import {
  createDefaultSandboxDraft,
  getSandboxDraftSummary,
  type MeleePresetKey,
  type RangedPresetKey,
  type SandboxAbilityFamily,
} from "../sandboxBuilder";
import {
  ALL_BOSS_COLOSSAL_SHAPES,
  ALL_BOSS_EXCLUSIVE_TRAITS,
  ALL_BOSS_PHASE_TRANSITIONS,
  ALL_BOSS_SIGNATURE_ATTACKS,
  ALL_BOSS_TIER_PROFILES,
  BOSS_SIGNATURE_ATTACK_CATALOG,
  BOSS_TIER_PROFILE_CATALOG,
  createBossDraftSlot,
  createBossEnemySignatureSlot,
  createBossSignatureSlot,
} from "./catalog";
import type {
  BossAttackSlot,
  BossBodyShape,
  BossConstructBlueprint,
  BossConstructStats,
  BossExclusiveTraitId,
  BossPhaseConfig,
  BossPhaseTransitionId,
  BossSignatureAttackId,
  BossTierProfileId,
} from "./types";

/** Cohesive tactical grouping of all 22 boss-exclusive signature attacks. */
export const BOSS_SIGNATURE_GROUPS: ReadonlyArray<{
  id: "arena" | "beams-bullets" | "mobility-tricks";
  ids: readonly BossSignatureAttackId[];
  label: string;
}> = [
  {
    id: "arena",
    ids: [
      "safe-zone-cataclysm",
      "donut-ring",
      "checkerboard-blast",
      "arena-wall-sweep",
      "fissure-lines",
      "meteor-cataclysm",
      "minefield-bombs",
      "sticky-web-barrage",
      "gravity-singularity",
      "wind-push-wave",
    ],
    label: "Arena control & floor patterns",
  },
  {
    id: "beams-bullets",
    ids: [
      "sweeping-lasers",
      "rotating-cross-laser",
      "pie-sweep",
      "sniper-lockon",
      "shockwave-rings",
      "rotating-curtain",
      "double-helix-spiral",
      "volley-orb",
    ],
    label: "Beams, cones & bullet-hell",
  },
  {
    id: "mobility-tricks",
    ids: [
      "triple-dash-chain",
      "echo-afterimage",
      "mirror-clones",
      "tethered-orb-web",
      "summon-ward-pylons",
    ],
    label: "Mobility, illusions & tethers",
  },
];

/** Cohesive tactical grouping of the 8 boss-exclusive combat rules. */
export const BOSS_RULE_GROUPS: ReadonlyArray<{
  id: "arena-counterplay" | "defense-punish";
  ids: readonly BossExclusiveTraitId[];
  label: string;
}> = [
  {
    id: "defense-punish",
    ids: [
      "posture-bar",
      "exposed-heart-cycle",
      "rotating-shield-orbs",
      "unstoppable",
    ],
    label: "Defense & punish mechanics",
  },
  {
    id: "arena-counterplay",
    ids: [
      "baitable-dash-stun",
      "spotlight-darkness",
      "arena-ring-hazards",
      "enrage-timer",
    ],
    label: "Arena & counterplay twists",
  },
];

/** Compact, agent-friendly attack specification accepted by `assembleBossFromSpec`. */
export type BossAttackSpec =
  | BossSignatureAttackId
  | EnemySignatureAttackId
  | {
      beamTwin?: boolean;
      burstMode?: "aoe-burst" | "flame-zone" | "web-zone";
      family: Extract<
        SandboxAbilityFamily,
        "aura-cast" | "beam" | "burst-zone" | "defense" | "melee" | "ranged"
      >;
      label?: string;
      meleeKeys?: readonly MeleePresetKey[];
      meleeWeapon?: MeleeWeaponKind;
      rangedKeys?: readonly RangedPresetKey[];
      rangedWeapon?: RangedWeaponKind;
    };

/** Compact, agent-friendly phase specification. */
export interface BossPhaseSpec {
  attacks: readonly BossAttackSpec[];
  hpPercent?: number;
  movement?: EnemyMovementBehaviorId;
  pace?: number;
  title?: string;
  transition?: BossPhaseTransitionId;
}

/**
 * Concise declarative Boss Spec designed so both humans and AI agents can
 * assemble a complete, well-balanced multi-phase boss in ~15 lines of JSON.
 */
export interface BossSpec {
  bossRules?: readonly BossExclusiveTraitId[];
  color?: string;
  form: BossBodyShape;
  id?: string;
  name: string;
  phases: readonly [BossPhaseSpec, ...BossPhaseSpec[]];
  scale?: number;
  stats?: Partial<BossConstructStats>;
  subtitle?: string;
  tagline?: string;
  tier?: BossTierProfileId;
  traits?: readonly EnemyInteractionTraitId[];
}

/** Validation diagnostic produced by `validateBossConstruct`. */
export interface BossValidationDiagnostic {
  code: string;
  message: string;
  severity: "error" | "tip" | "warning";
}

/** Result of validating a `BossConstructBlueprint` against roguelike design best practices. */
export interface BossValidationReport {
  diagnostics: BossValidationDiagnostic[];
  isValid: boolean;
}

function compileAttackSpec(spec: BossAttackSpec): BossAttackSlot {
  if (typeof spec === "string") {
    if (Object.hasOwn(BOSS_SIGNATURE_ATTACK_CATALOG, spec)) {
      return createBossSignatureSlot(spec as BossSignatureAttackId);
    }
    if (Object.hasOwn(ENEMY_SIGNATURE_ATTACK_CATALOG, spec)) {
      return createBossEnemySignatureSlot(spec as EnemySignatureAttackId);
    }
    return createBossSignatureSlot("shockwave-rings");
  }
  const base = createDefaultSandboxDraft();
  const draft = {
    ...base,
    abilityFamily: spec.family,
    beamKeys: spec.beamTwin ? (["multiCone"] as const) : [],
    burstZoneMode:
      spec.burstMode === "flame-zone" || spec.burstMode === "web-zone"
        ? ("ground-zone" as const)
        : ("aoe-burst" as const),
    groundZoneKind:
      spec.burstMode === "web-zone" ? ("web" as const) : ("flame" as const),
    meleeKeys: spec.meleeKeys ? [...spec.meleeKeys] : [],
    meleeWeapon: spec.meleeWeapon ?? base.meleeWeapon,
    rangedKeys: spec.rangedKeys ? [...spec.rangedKeys] : [],
    rangedWeapon: spec.rangedWeapon ?? base.rangedWeapon,
  };
  return createBossDraftSlot(
    { ...draft, beamKeys: [...draft.beamKeys] },
    spec.label ??
      getSandboxDraftSummary({ ...draft, beamKeys: [...draft.beamKeys] }).title,
  );
}

/**
 * Compiles a concise agent-friendly `BossSpec` into a full, playable `BossConstructBlueprint`
 * with sensible defaults for HP thresholds, tempo escalation, stats, and attack slots.
 * @param spec - Concise declarative boss specification
 * @returns Ready-to-preview & ready-to-spawn `BossConstructBlueprint`
 */
export function assembleBossFromSpec(spec: BossSpec): BossConstructBlueprint {
  const tier = BOSS_TIER_PROFILE_CATALOG[spec.tier ?? "act-guardian"];
  const stats: BossConstructStats = {
    ...tier.stats,
    ...(spec.stats ?? {}),
  };

  const defaultThresholds = [100, 55, 30];
  const defaultPaces = [1.0, 1.2, 1.32];
  const defaultTitles = [
    "Phase 1 · Opening",
    "Phase 2 · Escalation",
    "Phase 3 · Finale",
  ];

  const compiledPhases = spec.phases
    .slice(0, 3)
    .map((ph, idx): BossPhaseConfig => {
      const attackSlots =
        ph.attacks.length > 0
          ? ph.attacks.slice(0, 3).map(compileAttackSpec)
          : [createBossSignatureSlot("shockwave-rings")];
      const transition: BossPhaseTransitionId =
        idx === 0 ? "roar-shockwave" : (ph.transition ?? "roar-shockwave");
      const triggerHpPercent =
        idx === 0
          ? 100
          : transition === "rebirth-bar"
            ? 15
            : Math.min(
                85,
                Math.max(15, ph.hpPercent ?? defaultThresholds[idx] ?? 40),
              );
      return {
        attackSlots,
        movementBehavior: ph.movement ?? (idx === 0 ? "chase" : "flank"),
        paceMultiplier: Math.min(
          1.5,
          Math.max(0.85, ph.pace ?? defaultPaces[idx] ?? 1.2),
        ),
        title: ph.title ?? defaultTitles[idx] ?? `Phase ${idx + 1}`,
        transition,
        triggerHpPercent,
      };
    });

  const firstPhase = compiledPhases[0] ?? {
    attackSlots: [createBossSignatureSlot("shockwave-rings")],
    movementBehavior: "chase" as const,
    paceMultiplier: 1.0,
    title: "Phase 1 · Opening",
    transition: "roar-shockwave" as const,
    triggerHpPercent: 100,
  };

  return {
    accentColor: spec.color ?? "#dc2626",
    bodyShape: spec.form,
    bossTraits: spec.bossRules ? [...new Set(spec.bossRules)] : ["unstoppable"],
    id:
      spec.id ??
      `custom-boss-${spec.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
    interactionTraits: spec.traits ? [...new Set(spec.traits)] : [],
    name: spec.name.trim() || "Unnamed Boss",
    phases: [firstPhase, ...compiledPhases.slice(1)],
    scale: Math.min(1.9, Math.max(1.1, spec.scale ?? tier.scale)),
    stats,
    subtitle: spec.subtitle ?? tier.label,
    tagline:
      spec.tagline ??
      `A ${compiledPhases.length}-phase ${tier.label.toLowerCase()} encounter.`,
  };
}

/**
 * Converts a full `BossConstructBlueprint` into a clean, minimal `BossSpec`
 * suitable for copying, sharing, or feeding into an agent workflow.
 * @param blueprint - Authored boss construct
 * @returns Compact `BossSpec` JSON object
 */
export function bossConstructToSpec(
  blueprint: BossConstructBlueprint,
): BossSpec {
  const serializeSlot = (slot: BossAttackSlot): BossAttackSpec => {
    if (slot.bossSignature) return slot.bossSignature;
    if (slot.enemySlot.signatureAttack) return slot.enemySlot.signatureAttack;
    const d = slot.enemySlot.draft;
    const fam =
      d.abilityFamily === "ranged" ||
      d.abilityFamily === "melee" ||
      d.abilityFamily === "beam" ||
      d.abilityFamily === "burst-zone" ||
      d.abilityFamily === "defense" ||
      d.abilityFamily === "aura-cast"
        ? d.abilityFamily
        : "ranged";
    return {
      ...(fam === "beam" && d.beamKeys.includes("multiCone")
        ? { beamTwin: true }
        : {}),
      ...(fam === "burst-zone"
        ? {
            burstMode:
              d.burstZoneMode === "ground-zone"
                ? d.groundZoneKind === "web"
                  ? "web-zone"
                  : "flame-zone"
                : "aoe-burst",
          }
        : {}),
      family: fam,
      label: slot.label,
      ...(fam === "melee"
        ? { meleeKeys: [...d.meleeKeys], meleeWeapon: d.meleeWeapon }
        : {}),
      ...(fam === "ranged"
        ? { rangedKeys: [...d.rangedKeys], rangedWeapon: d.rangedWeapon }
        : {}),
    };
  };

  const phases = blueprint.phases.map(
    (ph, idx): BossPhaseSpec => ({
      attacks: ph.attackSlots.map(serializeSlot),
      ...(idx > 0 && ph.transition !== "rebirth-bar"
        ? { hpPercent: ph.triggerHpPercent }
        : {}),
      movement: ph.movementBehavior,
      pace: Number(ph.paceMultiplier.toFixed(2)),
      title: ph.title,
      ...(idx > 0 ? { transition: ph.transition } : {}),
    }),
  );

  const first = phases[0] ?? { attacks: ["shockwave-rings"] };
  return {
    bossRules: [...blueprint.bossTraits],
    color: blueprint.accentColor,
    form: blueprint.bodyShape,
    name: blueprint.name,
    phases: [first, ...phases.slice(1)],
    scale: Number(blueprint.scale.toFixed(2)),
    stats: { ...blueprint.stats },
    subtitle: blueprint.subtitle,
    tagline: blueprint.tagline,
    ...(blueprint.interactionTraits.length > 0
      ? { traits: [...blueprint.interactionTraits] }
      : {}),
  };
}

/**
 * Audits a `BossConstructBlueprint` against action-roguelike boss design best practices
 * (phase ordering, dash-stun synergy, spotlight phase requirement, fair punish windows,
 * and excessive invulnerability stacking).
 * @param blueprint - Authored boss blueprint
 * @returns Validation report with errors, warnings, and coaching tips
 */
export function validateBossConstruct(
  blueprint: BossConstructBlueprint,
): BossValidationReport {
  const diagnostics: BossValidationDiagnostic[] = [];

  if (!blueprint.name.trim()) {
    diagnostics.push({
      code: "missing-name",
      message: "Give this boss a name so it reads cleanly on the Boss HP bar.",
      severity: "error",
    });
  }

  // Check phase threshold ordering
  for (let i = 1; i < blueprint.phases.length; i += 1) {
    const prev = blueprint.phases[i - 1];
    const cur = blueprint.phases[i];
    if (!prev || !cur) continue;
    if (
      i >= 2 &&
      prev.transition !== "rebirth-bar" &&
      cur.transition !== "rebirth-bar" &&
      cur.triggerHpPercent >= prev.triggerHpPercent
    ) {
      diagnostics.push({
        code: "phase-order",
        message: `Phase ${i + 1} (≤${cur.triggerHpPercent}%) should trigger at a lower HP% than Phase ${i} (≤${prev.triggerHpPercent}%).`,
        severity: "warning",
      });
    }
  }

  // Check Baitable Crash Stun has a dash to actually bait
  if (blueprint.bossTraits.includes("baitable-dash-stun")) {
    const hasDash = blueprint.phases.some(
      (p) =>
        p.movementBehavior === "lunge-dash" ||
        p.attackSlots.some((s) => s.bossSignature === "triple-dash-chain"),
    );
    if (!hasDash) {
      diagnostics.push({
        code: "dash-stun-synergy",
        message:
          "Baitable Crash Stun needs either Lunge Dash movement or Triple Blaze Dash in an attack slot.",
        severity: "warning",
      });
    }
  }

  // Check Eclipse Spotlight requires at least 2 phases
  if (
    blueprint.bossTraits.includes("spotlight-darkness") &&
    blueprint.phases.length < 2
  ) {
    diagnostics.push({
      code: "spotlight-needs-phase2",
      message:
        "Eclipse Spotlight activates in Phase 2+ — add a second phase so players experience the lights-out twist.",
      severity: "warning",
    });
  }

  // Check Exposed Heart Cycle has a fair punish window
  if (
    blueprint.bossTraits.includes("exposed-heart-cycle") &&
    blueprint.stats.recoveryWindowSeconds < 1.3
  ) {
    diagnostics.push({
      code: "short-heart-window",
      message:
        "Exposed Heart Cycle feels best with a Vulnerable window ≥ 1.5s so melee builds can reach the boss.",
      severity: "tip",
    });
  }

  // Warn against stacking Stone Shell Cycle + Ward Pylons (too much invulnerability downtime)
  const usesPylons = blueprint.phases.some(
    (p, idx) =>
      (idx > 0 && p.transition === "ward-pylons") ||
      p.attackSlots.some((s) => s.bossSignature === "summon-ward-pylons"),
  );
  if (usesPylons && blueprint.interactionTraits.includes("stone-shell-cycle")) {
    diagnostics.push({
      code: "invuln-stacking",
      message:
        "Combining Tethered Ward Pylons with Stone Shell Cycle can cause excessive immunity downtime.",
      severity: "tip",
    });
  }

  return {
    diagnostics,
    isValid: !diagnostics.some((d) => d.severity === "error"),
  };
}

/**
 * Single discovery entry point returning every valid ID an agent or script needs
 * to author a `BossSpec` without guessing option names.
 */
export function getBossLabAgentCatalog() {
  return {
    bossRules: [...ALL_BOSS_EXCLUSIVE_TRAITS],
    bossSignatures: [...ALL_BOSS_SIGNATURE_ATTACKS],
    colossalForms: [...ALL_BOSS_COLOSSAL_SHAPES],
    enemySignatures: [...ALL_ENEMY_SIGNATURE_ATTACKS],
    monsterForms: [...ALL_ENEMY_BODY_SHAPES],
    movements: [...ALL_ENEMY_MOVEMENT_BEHAVIORS],
    powerLabFamilies: [
      "ranged",
      "melee",
      "beam",
      "burst-zone",
      "defense",
      "aura-cast",
    ] as const,
    sharedTraits: [...ALL_ENEMY_INTERACTION_TRAITS],
    tiers: [...ALL_BOSS_TIER_PROFILES],
    transitions: [...ALL_BOSS_PHASE_TRANSITIONS],
  };
}
