import type { EnemyInstance, GameplayState } from "./gameplayLoop";
import { MARK_CATALOG } from "./marks";
import { CONFUSION_BUILDUP_THRESHOLD, MAX_POISON_STACKS } from "./meleeSkills";
import {
  type ActiveExtendedStatus,
  ELEMENTAL_REACTIONS,
  type ElementalReactionId,
  type ExtendedStatusId,
  STATUS_CATALOG,
} from "./statusReactions";

/** Semantic category for styling and grouping status badges. */
export type StatusBadgeCategory = "buff" | "debuff" | "mark";

/** Distinct vector glyph drawn for each status effect so color is never the sole cue. */
export type StatusGlyphKind =
  | "aura"
  | "barrier"
  | "bleed"
  | "blind"
  | "burn"
  | "charm"
  | "chill"
  | "confusion"
  | "control"
  | "curse"
  | "doom"
  | "fortify"
  | "freeze"
  | "gravity"
  | "invuln"
  | "linked"
  | "magnetized"
  | "mark"
  | "oiled"
  | "parry"
  | "petrified"
  | "poison"
  | "reflect"
  | "regen"
  | "root"
  | "shock"
  | "shrunken"
  | "silence"
  | "stun"
  | "suspension"
  | "swift"
  | "taunt"
  | "vulnerability"
  | "wet";

/** Normalized presentation model for one active status effect on an enemy or the player. */
export interface StatusBadge {
  /** Accent color for the glyph, border, and radial duration ring. */
  accentColor: string;
  /** High-contrast fill behind the glyph. */
  bgColor: string;
  category: StatusBadgeCategory;
  /** Short hover/tooltip description of the effect's impact. */
  description: string;
  /** Distinct non-color-dependent glyph shape. */
  glyph: StatusGlyphKind;
  id: string;
  /** Short human-readable name (e.g. `Burn`, `Chill`, `Barrier`). */
  label: string;
  /** Reference duration used to compute the radial sweep ratio (`0..1`). */
  maxSeconds: number;
  /** Higher values appear first (highest-urgency effects left-most). */
  priority: number;
  remainingSeconds: number;
  /** Optional stack count (e.g. mark stacks). */
  stacks?: number;
  /** Optional max stack cap (highlights when full). */
  maxStacks?: number;
  /** Optional compact value shown on HUD badges (e.g. `45`, `35%`). */
  valueText?: string;
}

const EXTENDED_STATUS_GLYPHS: Record<ExtendedStatusId, StatusGlyphKind> = {
  bleed: "bleed",
  blind: "blind",
  brittle: "vulnerability",
  burn: "burn",
  charm: "charm",
  chill: "chill",
  confusion: "confusion",
  corrosion: "vulnerability",
  cursed: "curse",
  doom: "doom",
  exposed: "vulnerability",
  fear: "control",
  freeze: "freeze",
  gravity: "gravity",
  infection: "poison",
  linked: "linked",
  magnetized: "magnetized",
  oiled: "oiled",
  petrified: "petrified",
  poison: "poison",
  root: "root",
  shock: "shock",
  shrunken: "shrunken",
  silence: "silence",
  stun: "stun",
  suspension: "suspension",
  taunt: "taunt",
  wet: "wet",
};

const EXTENDED_STATUS_PRIORITY: Record<ExtendedStatusId, number> = {
  bleed: 60,
  blind: 78,
  brittle: 68,
  burn: 70,
  charm: 97,
  chill: 50,
  confusion: 96,
  corrosion: 62,
  cursed: 74,
  doom: 92,
  exposed: 69,
  fear: 94,
  freeze: 102,
  gravity: 82,
  infection: 64,
  linked: 58,
  magnetized: 56,
  oiled: 54,
  petrified: 101,
  poison: 75,
  root: 84,
  shock: 72,
  shrunken: 52,
  silence: 86,
  stun: 100,
  suspension: 98,
  taunt: 88,
  wet: 48,
};

function formatExtendedStatusValueText(
  status: Pick<ActiveExtendedStatus, "id" | "magnitude" | "stacks">,
): string | undefined {
  if (
    status.id === "burn" ||
    status.id === "bleed" ||
    status.id === "poison" ||
    status.id === "infection"
  ) {
    return `${Math.max(1, Math.round(status.magnitude * Math.max(1, status.stacks)))}/s`;
  }
  if (status.id === "doom") {
    return `${Math.max(1, Math.round(status.magnitude * Math.max(1, status.stacks)))}`;
  }
  if (status.id === "corrosion") {
    return `-${Math.round(status.magnitude * Math.max(1, status.stacks))} DEF`;
  }
  if (
    status.id === "brittle" ||
    status.id === "exposed" ||
    status.id === "oiled"
  ) {
    return `+${Math.round(status.magnitude * Math.max(1, status.stacks) * 100)}%`;
  }
  if (status.id === "blind") {
    return `-${Math.round(status.magnitude * 100)}% ACC`;
  }
  if (status.id === "shrunken") {
    return `${Math.round(status.magnitude * 100)}%`;
  }
  if (status.id === "linked") {
    return `${Math.round(status.magnitude * 100)}%`;
  }
  return undefined;
}

/**
 * Builds the canonical HUD/canvas badge descriptor for any of the 28
 * `STATUS_CATALOG` entries.
 * @param id - Extended status identifier
 * @param instance - Optional live status instance values
 * @returns Normalized `StatusBadge` descriptor
 */
export function collectStatusBadgeForId(
  id: ExtendedStatusId,
  instance?: Partial<
    Pick<ActiveExtendedStatus, "magnitude" | "remainingSeconds" | "stacks">
  >,
): StatusBadge {
  const def = STATUS_CATALOG[id];
  const remaining = instance?.remainingSeconds ?? def.defaultDurationSeconds;
  const magnitude = instance?.magnitude ?? def.defaultMagnitude;
  const stacks = instance?.stacks ?? 1;
  const hasStacks = def.maxStacks > 1;

  return {
    accentColor: def.color,
    bgColor: def.bgColor,
    category: "debuff",
    description: `${def.hint}${hasStacks ? ` (${stacks}/${def.maxStacks} stacks)` : ""}`,
    glyph: EXTENDED_STATUS_GLYPHS[id],
    id,
    label: def.label,
    maxSeconds: Math.max(def.defaultDurationSeconds, remaining, 0.25),
    maxStacks: hasStacks ? def.maxStacks : undefined,
    priority: EXTENDED_STATUS_PRIORITY[id] + (hasStacks ? stacks : 0),
    remainingSeconds: Math.max(0, remaining),
    stacks: hasStacks ? stacks : undefined,
    valueText: formatExtendedStatusValueText({ id, magnitude, stacks }),
  };
}

/**
 * Collects one priority-sorted badge per active extended status (all 28
 * `STATUS_CATALOG` entries supported, including confusion buildup).
 * @param statuses - Active extended statuses on an entity
 * @returns Priority-sorted badges
 */
export function collectExtendedStatusBadges(
  statuses: readonly ActiveExtendedStatus[],
): StatusBadge[] {
  const badges: StatusBadge[] = [];

  for (const s of statuses) {
    if (
      s.id === "confusion" &&
      s.remainingSeconds <= 0 &&
      (s.buildup ?? 0) > 0
    ) {
      const pct = Math.min(
        99,
        Math.round(((s.buildup ?? 0) / CONFUSION_BUILDUP_THRESHOLD) * 100),
      );
      badges.push({
        accentColor: "#c084fc",
        bgColor: "#faf5ff",
        category: "debuff",
        description: `Confusion building up (${pct}%). Triggers Confused at 100%.`,
        glyph: "confusion",
        id: "confusion-buildup",
        label: "Dizzy",
        maxSeconds: CONFUSION_BUILDUP_THRESHOLD,
        priority: 45,
        remainingSeconds: s.buildup ?? 0,
        valueText: `${pct}%`,
      });
      continue;
    }

    if (s.remainingSeconds <= 0 || s.stacks <= 0) continue;
    badges.push(collectStatusBadgeForId(s.id, s));
  }

  badges.sort((a, b) => b.priority - a.priority);
  return badges;
}

const REACTION_COLORS: Record<ElementalReactionId, string> = {
  combust: "#ea580c",
  conduct: "#facc15",
  demolition: "#94a3b8",
  freeze: "#7dd3fc",
  ignite: "#f97316",
  overload: "#eab308",
  panic: "#dc2626",
  rupture: "#e11d48",
  shatter: "#38bdf8",
  singularity: "#6366f1",
  steam: "#cbd5e1",
  wildfire: "#ef4444",
};

/**
 * Builds a badge descriptor for any of the 12 elemental reactions (for HUD
 * reaction-pop cues or arena inspector overlays).
 * @param reactionId - Elemental reaction identifier
 * @param remainingSeconds - Remaining display duration
 * @returns Normalized `StatusBadge` descriptor
 */
export function collectReactionBadge(
  reactionId: ElementalReactionId,
  remainingSeconds = 0.8,
): StatusBadge {
  const def = ELEMENTAL_REACTIONS.find((r) => r.id === reactionId);
  const accentColor = REACTION_COLORS[reactionId];
  return {
    accentColor,
    bgColor: "#fffaf0",
    category: "debuff",
    description: def?.effectSummary ?? reactionId,
    glyph: "aura",
    id: `reaction-${reactionId}`,
    label: def?.label ?? reactionId,
    maxSeconds: Math.max(0.25, remainingSeconds),
    priority: 120,
    remainingSeconds: Math.max(0, remainingSeconds),
  };
}

/**
 * Collects all active status effects and marks on an enemy, reconciling legacy
 * timers with optional `extendedStatuses` so each status appears at most once.
 * Ordered by combat urgency for overhead and Boss-bar trays.
 * @param enemy - Runtime enemy instance
 * @param extendedStatuses - Optional extended Power Lab statuses on the enemy
 * @returns Priority-sorted active status badges
 */
export function collectEnemyStatusBadges(
  enemy: EnemyInstance,
  extendedStatuses?: readonly ActiveExtendedStatus[],
): StatusBadge[] {
  const badges: StatusBadge[] = [];
  const emittedIds = new Set<string>();

  if (enemy.stunRemainingSeconds > 0) {
    emittedIds.add("stun");
    badges.push({
      accentColor: "#eab308",
      bgColor: "#fefce8",
      category: "debuff",
      description: "Stunned: unable to move or attack.",
      glyph: "stun",
      id: "stun",
      label: "Stun",
      maxSeconds: 2.5,
      priority: 100,
      remainingSeconds: enemy.stunRemainingSeconds,
    });
  }

  if (enemy.confusionRemainingSeconds > 0) {
    emittedIds.add("confusion");
    badges.push({
      accentColor: "#a855f7",
      bgColor: "#faf5ff",
      category: "debuff",
      description: "Confused: wandering erratically and unable to aim.",
      glyph: "confusion",
      id: "confusion",
      label: "Confused",
      maxSeconds: 3.5,
      priority: 96,
      remainingSeconds: enemy.confusionRemainingSeconds,
    });
  } else if (enemy.confusionBuildup > 0) {
    const pct = Math.min(
      99,
      Math.round((enemy.confusionBuildup / CONFUSION_BUILDUP_THRESHOLD) * 100),
    );
    emittedIds.add("confusion-buildup");
    badges.push({
      accentColor: "#c084fc",
      bgColor: "#faf5ff",
      category: "debuff",
      description: `Confusion building up (${pct}%). Triggers Confused at 100%.`,
      glyph: "confusion",
      id: "confusion-buildup",
      label: "Dizzy",
      maxSeconds: CONFUSION_BUILDUP_THRESHOLD,
      priority: 45,
      remainingSeconds: enemy.confusionBuildup,
      valueText: `${pct}%`,
    });
  }

  for (const mark of enemy.marks) {
    if (mark.remainingSeconds <= 0 || mark.stacks <= 0) continue;
    const meta = MARK_CATALOG[mark.kind];
    badges.push({
      accentColor: meta.accentColor,
      bgColor: meta.bgColor,
      category: "mark",
      description: `${meta.description} (${mark.stacks}/${mark.maxStacks} stacks)`,
      glyph: "mark",
      id: `mark-${mark.kind}`,
      label: meta.label,
      maxSeconds: meta.defaultDurationSeconds,
      maxStacks: mark.maxStacks,
      priority: 85 + mark.stacks,
      remainingSeconds: mark.remainingSeconds,
      stacks: mark.stacks,
    });
  }

  if (enemy.poisonRemainingSeconds > 0 && enemy.poisonStacks > 0) {
    emittedIds.add("poison");
    const totalDps = Math.max(
      1,
      Math.round(enemy.poisonDamagePerSecond * enemy.poisonStacks),
    );
    badges.push({
      accentColor: "#16a34a",
      bgColor: "#f0fdf4",
      category: "debuff",
      description: `Poisoned (${enemy.poisonStacks}/${MAX_POISON_STACKS} stacks): ${totalDps} damage/sec and +20% DoT damage taken.`,
      glyph: "poison",
      id: "poison",
      label: "Poison",
      maxSeconds: 4,
      maxStacks: MAX_POISON_STACKS,
      priority: 75 + enemy.poisonStacks,
      remainingSeconds: enemy.poisonRemainingSeconds,
      stacks: enemy.poisonStacks,
      valueText: `${totalDps}/s`,
    });
  }

  if (enemy.burnRemainingSeconds > 0) {
    emittedIds.add("burn");
    badges.push({
      accentColor: "#f97316",
      bgColor: "#fff7ed",
      category: "debuff",
      description: `Burning for ${Math.max(1, Math.round(enemy.burnDamagePerSecond))} damage/sec.`,
      glyph: "burn",
      id: "burn",
      label: "Burn",
      maxSeconds: 4,
      priority: 70,
      remainingSeconds: enemy.burnRemainingSeconds,
      valueText: `${Math.max(1, Math.round(enemy.burnDamagePerSecond))}/s`,
    });
  }

  if (enemy.bleedRemainingSeconds > 0) {
    emittedIds.add("bleed");
    badges.push({
      accentColor: "#dc2626",
      bgColor: "#fef2f2",
      category: "debuff",
      description: `Bleeding for ${Math.max(1, Math.round(enemy.bleedDamagePerSecond))} damage/sec.`,
      glyph: "bleed",
      id: "bleed",
      label: "Bleed",
      maxSeconds: 4,
      priority: 60,
      remainingSeconds: enemy.bleedRemainingSeconds,
      valueText: `${Math.max(1, Math.round(enemy.bleedDamagePerSecond))}/s`,
    });
  }

  if (enemy.chillRemainingSeconds > 0) {
    emittedIds.add("chill");
    badges.push({
      accentColor: "#0284c7",
      bgColor: "#f0f9ff",
      category: "debuff",
      description: "Chilled: movement and attack recovery slowed.",
      glyph: "chill",
      id: "chill",
      label: "Chill",
      maxSeconds: 4,
      priority: 50,
      remainingSeconds: enemy.chillRemainingSeconds,
    });
  }

  if (extendedStatuses && extendedStatuses.length > 0) {
    for (const badge of collectExtendedStatusBadges(extendedStatuses)) {
      if (emittedIds.has(badge.id)) {
        // Reconcile without duplication: keep the stronger timer/stack representation
        const idx = badges.findIndex((b) => b.id === badge.id);
        const existing = badges[idx];
        if (existing) {
          badges[idx] = {
            ...existing,
            maxStacks: badge.maxStacks ?? existing.maxStacks,
            remainingSeconds: Math.max(
              existing.remainingSeconds,
              badge.remainingSeconds,
            ),
            stacks:
              badge.stacks !== undefined
                ? Math.max(existing.stacks ?? 0, badge.stacks)
                : existing.stacks,
          };
        }
        continue;
      }
      emittedIds.add(badge.id);
      badges.push(badge);
    }
  }

  badges.sort((a, b) => b.priority - a.priority);
  return badges;
}

/**
 * Collects all active beneficial defensive states and auras currently active on
 * the player, ordered by tactical urgency for the HUD status tray.
 * @param gameplay - Current gameplay simulation state
 * @returns Priority-sorted active player status badges
 */
export function collectPlayerStatusBadges(
  gameplay: GameplayState,
): StatusBadge[] {
  const badges: StatusBadge[] = [];
  const { playerBarrier, playerDefenseState } = gameplay;

  if ((playerDefenseState.slowRemainingSeconds ?? 0) > 0) {
    const pct = Math.round((playerDefenseState.slowRatio ?? 0.5) * 100);
    badges.push({
      accentColor: "#64748b",
      bgColor: "#f1f5f9",
      category: "debuff",
      description: `Sticky web/slow: -${pct}% movement speed.`,
      glyph: "chill",
      id: "web-slow",
      label: `Webbed (-${pct}%)`,
      maxSeconds: 2.5,
      priority: 105,
      remainingSeconds: playerDefenseState.slowRemainingSeconds ?? 0,
    });
  }

  if ((playerDefenseState.invulnRemainingSeconds ?? 0) > 0) {
    badges.push({
      accentColor: "#ca8a04",
      bgColor: "#fefce8",
      category: "buff",
      description: "Immune to incoming damage.",
      glyph: "invuln",
      id: "crystal-aegis",
      label: "Immune",
      maxSeconds: 2.5,
      priority: 110,
      remainingSeconds: playerDefenseState.invulnRemainingSeconds ?? 0,
    });
  }

  if (
    (playerDefenseState.directionalShieldRemainingSeconds ?? 0) > 0 &&
    (playerDefenseState.directionalShieldHp ?? 0) > 0
  ) {
    const hp = Math.ceil(playerDefenseState.directionalShieldHp ?? 0);
    badges.push({
      accentColor: "#0284c7",
      bgColor: "#f0f9ff",
      category: "buff",
      description: `Moving front shield blocking ${hp} damage and shots.`,
      glyph: "barrier",
      id: "directional-shield",
      label: "Front Shield",
      maxSeconds: 5,
      priority: 99,
      remainingSeconds:
        playerDefenseState.directionalShieldRemainingSeconds ?? 0,
      valueText: `${hp}`,
    });
  }

  if (
    (playerDefenseState.orbitShieldRemainingSeconds ?? 0) > 0 &&
    (playerDefenseState.orbitShieldCount ?? 0) > 0
  ) {
    const count = Math.floor(playerDefenseState.orbitShieldCount ?? 0);
    badges.push({
      accentColor: "#d97706",
      bgColor: "#fffbeb",
      category: "buff",
      description: `${count} spinning shield plate${count === 1 ? "" : "s"} blocking incoming shots.`,
      glyph: "parry",
      id: "orbiting-shields",
      label: "Spin Shields",
      maxSeconds: 7,
      priority: 97,
      remainingSeconds: playerDefenseState.orbitShieldRemainingSeconds ?? 0,
      valueText: `×${count}`,
    });
  }

  if ((playerDefenseState.deathWardRemainingSeconds ?? 0) > 0) {
    badges.push({
      accentColor: "#9333ea",
      bgColor: "#faf5ff",
      category: "buff",
      description: "Last Stand: the next lethal hit restores 30% Max HP.",
      glyph: "barrier",
      id: "death-ward",
      label: "Last Stand",
      maxSeconds: 8,
      priority: 98,
      remainingSeconds: playerDefenseState.deathWardRemainingSeconds ?? 0,
    });
  }

  if ((playerDefenseState.frostArmorRemainingSeconds ?? 0) > 0) {
    badges.push({
      accentColor: "#0284c7",
      bgColor: "#f0f9ff",
      category: "buff",
      description: "Ice Shield: chills attackers who hit you.",
      glyph: "chill",
      id: "frost-armor",
      label: "Ice Shield",
      maxSeconds: 5,
      priority: 85,
      remainingSeconds: playerDefenseState.frostArmorRemainingSeconds ?? 0,
    });
  }

  if (
    (playerDefenseState.manaShieldRemainingSeconds ?? 0) > 0 &&
    (playerDefenseState.manaShieldRatio ?? 0) > 0
  ) {
    const pct = Math.round((playerDefenseState.manaShieldRatio ?? 0.5) * 100);
    badges.push({
      accentColor: "#2563eb",
      bgColor: "#eff6ff",
      category: "buff",
      description: `Mana Shield: sends ${pct}% of damage to Mana.`,
      glyph: "barrier",
      id: "mana-shield",
      label: "Mana Shield",
      maxSeconds: 5,
      priority: 82,
      remainingSeconds: playerDefenseState.manaShieldRemainingSeconds ?? 0,
      valueText: `${pct}%`,
    });
  }

  if (
    (playerDefenseState.evasionRemainingSeconds ?? 0) > 0 &&
    (playerDefenseState.evasionBonusRatio ?? 0) > 0
  ) {
    const pct = Math.round((playerDefenseState.evasionBonusRatio ?? 0.5) * 100);
    badges.push({
      accentColor: "#0d9488",
      bgColor: "#f0fdfa",
      category: "buff",
      description: `Dodge Veil: +${pct}% dodge chance, refunds MP on dodge.`,
      glyph: "aura",
      id: "evasion-veil",
      label: "Dodge Veil",
      maxSeconds: 4,
      priority: 76,
      remainingSeconds: playerDefenseState.evasionRemainingSeconds ?? 0,
      valueText: `+${pct}%`,
    });
  }

  if (
    (playerDefenseState.tempMaxHealthRemainingSeconds ?? 0) > 0 &&
    (playerDefenseState.tempMaxHealthBonus ?? 0) > 0
  ) {
    const bonusHp = Math.round(playerDefenseState.tempMaxHealthBonus ?? 0);
    badges.push({
      accentColor: "#dc2626",
      bgColor: "#fef2f2",
      category: "buff",
      description: `Temporarily increases Max Health by +${bonusHp}.`,
      glyph: "regen",
      id: "temp-max-hp",
      label: "Max HP",
      maxSeconds: 8,
      priority: 74,
      remainingSeconds: playerDefenseState.tempMaxHealthRemainingSeconds ?? 0,
      valueText: `+${bonusHp}`,
    });
  }

  if (
    (playerDefenseState.tempMoveSpeedRemainingSeconds ?? 0) > 0 &&
    (playerDefenseState.tempMoveSpeedRatio ?? 0) > 0
  ) {
    const pct = Math.round((playerDefenseState.tempMoveSpeedRatio ?? 0) * 100);
    const remaining = playerDefenseState.tempMoveSpeedRemainingSeconds ?? 0;
    const maxSeconds = Math.max(
      playerDefenseState.tempMoveSpeedMaxSeconds ?? 0,
      remaining,
    );
    badges.push({
      accentColor: "#0ea5e9",
      bgColor: "#e0f2fe",
      category: "buff",
      description: `Increases maximum movement speed by +${pct}%.`,
      glyph: "swift",
      id: "temp-move-speed",
      label: "Swift",
      maxSeconds,
      priority: 73,
      remainingSeconds: remaining,
      valueText: `+${pct}%`,
    });
  }

  if (
    (playerDefenseState.tempAttackSpeedRemainingSeconds ?? 0) > 0 &&
    (playerDefenseState.tempAttackSpeedRatio ?? 0) > 0
  ) {
    const pct = Math.round(
      (playerDefenseState.tempAttackSpeedRatio ?? 0) * 100,
    );
    badges.push({
      accentColor: "#d97706",
      bgColor: "#fffbeb",
      category: "buff",
      description: `Increases attack speed by +${pct}%.`,
      glyph: "shock",
      id: "temp-attack-speed",
      label: "Atk Spd",
      maxSeconds: 6,
      priority: 71,
      remainingSeconds: playerDefenseState.tempAttackSpeedRemainingSeconds ?? 0,
      valueText: `+${pct}%`,
    });
  }

  if (
    (playerDefenseState.tempAttackRemainingSeconds ?? 0) > 0 &&
    (playerDefenseState.tempAttackBonusRatio ?? 0) > 0
  ) {
    const pct = Math.round(
      (playerDefenseState.tempAttackBonusRatio ?? 0) * 100,
    );
    badges.push({
      accentColor: "#b91c1c",
      bgColor: "#fef2f2",
      category: "buff",
      description: `Increases Attack damage by +${pct}%.`,
      glyph: "burn",
      id: "temp-attack",
      label: "ATK Up",
      maxSeconds: 6,
      priority: 69,
      remainingSeconds: playerDefenseState.tempAttackRemainingSeconds ?? 0,
      valueText: `+${pct}%`,
    });
  }

  if (
    (playerDefenseState.tempDefenseRemainingSeconds ?? 0) > 0 &&
    (playerDefenseState.tempDefenseBonus ?? 0) > 0
  ) {
    const bonusDef = Math.round(playerDefenseState.tempDefenseBonus ?? 0);
    badges.push({
      accentColor: "#57534e",
      bgColor: "#f5f5f4",
      category: "buff",
      description: `Temporarily increases Defense by +${bonusDef}.`,
      glyph: "fortify",
      id: "temp-defense",
      label: "DEF Up",
      maxSeconds: 6,
      priority: 68,
      remainingSeconds: playerDefenseState.tempDefenseRemainingSeconds ?? 0,
      valueText: `+${bonusDef}`,
    });
  }

  if ((playerDefenseState.ailmentImmuneRemainingSeconds ?? 0) > 0) {
    badges.push({
      accentColor: "#059669",
      bgColor: "#ecfdf5",
      category: "buff",
      description: "Purified: immune to negative ailments.",
      glyph: "regen",
      id: "ailment-immune",
      label: "Purified",
      maxSeconds: 3,
      priority: 72,
      remainingSeconds: playerDefenseState.ailmentImmuneRemainingSeconds ?? 0,
    });
  }

  if (playerBarrier.amount > 0 && playerBarrier.remainingSeconds > 0) {
    const shieldHp = Math.ceil(playerBarrier.amount);
    const thornsNote =
      playerBarrier.thornsDamage > 0
        ? ` Reflects ${Math.round(playerBarrier.thornsDamage)} thorns.`
        : "";
    badges.push({
      accentColor: "#16a34a",
      bgColor: "#f0fdf4",
      category: "buff",
      description: `Absorbs ${shieldHp} incoming damage.${thornsNote}`,
      glyph: "barrier",
      id: "barrier",
      label: "Barrier",
      maxSeconds: 2.5,
      priority: 100,
      remainingSeconds: playerBarrier.remainingSeconds,
      valueText: `${shieldHp}`,
    });
  }

  if (playerDefenseState.parryRemainingSeconds > 0) {
    badges.push({
      accentColor: "#d97706",
      bgColor: "#fffbeb",
      category: "buff",
      description:
        "Parry stance: negates the next hit and launches a counter-strike.",
      glyph: "parry",
      id: "parry",
      label: "Parry",
      maxSeconds: 2,
      priority: 95,
      remainingSeconds: playerDefenseState.parryRemainingSeconds,
    });
  }

  if (playerDefenseState.reflectRemainingSeconds > 0) {
    badges.push({
      accentColor: "#7c3aed",
      bgColor: "#f5f3ff",
      category: "buff",
      description: "Reflect Ward: bounces enemy projectiles and melee damage.",
      glyph: "reflect",
      id: "reflect",
      label: "Reflect",
      maxSeconds: 5,
      priority: 90,
      remainingSeconds: playerDefenseState.reflectRemainingSeconds,
    });
  }

  if (
    playerDefenseState.fortifyRemainingSeconds > 0 &&
    playerDefenseState.fortifyDamageReduction > 0
  ) {
    const pct = Math.round(playerDefenseState.fortifyDamageReduction * 100);
    badges.push({
      accentColor: "#b45309",
      bgColor: "#fef3c7",
      category: "buff",
      description: `Fortified: reduces incoming damage by ${pct}%.`,
      glyph: "fortify",
      id: "fortify",
      label: "Fortify",
      maxSeconds: 6,
      priority: 80,
      remainingSeconds: playerDefenseState.fortifyRemainingSeconds,
      valueText: `-${pct}%`,
    });
  }

  if (
    playerDefenseState.regenRemainingSeconds > 0 &&
    playerDefenseState.regenPerSecond > 0
  ) {
    const hps = Math.max(1, Math.round(playerDefenseState.regenPerSecond));
    badges.push({
      accentColor: "#059669",
      bgColor: "#ecfdf5",
      category: "buff",
      description: `Regenerating +${hps} HP per second.`,
      glyph: "regen",
      id: "regen",
      label: "Regen",
      maxSeconds: 6,
      priority: 70,
      remainingSeconds: playerDefenseState.regenRemainingSeconds,
      valueText: `+${hps}/s`,
    });
  }

  for (const aura of gameplay.activeAuras) {
    if (aura.remainingSeconds <= 0) continue;
    const isPermanent = !Number.isFinite(aura.durationSeconds);
    badges.push({
      accentColor: aura.color,
      bgColor: "#fffaf0",
      category: "buff",
      description: `${aura.name} aura active around you.`,
      glyph: "aura",
      id: `aura-${aura.definitionId}`,
      label: aura.name,
      maxSeconds: isPermanent ? 1 : Math.max(1, aura.durationSeconds),
      priority: 55,
      remainingSeconds: isPermanent ? 1 : aura.remainingSeconds,
      valueText: isPermanent ? "ON" : undefined,
    });
  }

  if (gameplay.playerInvulnSeconds > 0.15) {
    badges.push({
      accentColor: "#2563eb",
      bgColor: "#eff6ff",
      category: "buff",
      description: "Briefly invulnerable to incoming hits.",
      glyph: "invuln",
      id: "invuln",
      label: "Invuln",
      maxSeconds: 1,
      priority: 40,
      remainingSeconds: gameplay.playerInvulnSeconds,
    });
  }

  badges.sort((a, b) => b.priority - a.priority);
  return badges;
}

/**
 * Computes a clamped `[0, 1]` remaining-duration fraction for radial sweeps.
 * @param badge - Status badge with remaining and reference max duration
 * @returns Normalized progress fraction in `[0, 1]`
 */
export function statusDurationRatio(badge: StatusBadge): number {
  if (badge.maxSeconds <= 0) return 1;
  return Math.min(1, Math.max(0, badge.remainingSeconds / badge.maxSeconds));
}

/**
 * Formats a compact quantized signature so HUD updates only fire when status
 * badges change meaningfully (every ~0.2s or on stack/value change).
 * @param badges - Active status badges
 * @returns Stable comparison string
 */
export function formatStatusSignature(badges: readonly StatusBadge[]): string {
  return badges
    .map(
      (b) =>
        `${b.id}:${b.stacks ?? ""}:${b.valueText ?? ""}:${Math.round(b.remainingSeconds * 5)}`,
    )
    .join(",");
}
