import type { PowerRecipe } from "@resync-game-framework/api";
import type { ActiveAbilityDefinition } from "../abilities";
import { BASIC_ATTACK_RANGE, type GameplayState } from "../gameplayTypes";
import { BASE_MELEE_SKILL_SPEC, composeMeleeSpec } from "../meleeSkills";
import { compilePowerRecipe } from "../powerLab/compiler";
import {
  BASE_RANGED_ATTACK_SPEC,
  composeRangedSpec,
} from "../rangedProjectiles";
import {
  BASE_REFERENCE_ATTACK,
  computeDefenseScaledBarrier,
  computeScaledCooldownSeconds,
  computeWeaponDefenseBonus,
} from "./scaling";
import type { WeaponInstance } from "./types";

/** Single row inside a hoverable stat breakdown popover. */
export interface StatBreakdownRow {
  label: string;
  tone?: "accent" | "bonus" | "muted";
  value: string;
}

/** Complete hover breakdown for one weapon or ability stat cell. */
export interface StatBreakdown {
  note?: string;
  rows: StatBreakdownRow[];
  title: string;
  totalLabel: string;
  totalValue: string;
}

/** Normalized stat readout, trait pills, and hover breakdowns for any weapon or ability. */
export interface AbilityInspectorSummary {
  breakdowns: {
    cooldown: StatBreakdown;
    defense?: StatBreakdown;
    mana: StatBreakdown;
    primary: StatBreakdown;
    range: StatBreakdown;
  };
  cooldown: string;
  cooldownSeconds: number;
  defenseValue?: string;
  effectiveDamage?: number;
  mana: string;
  primaryLabel: string;
  primaryValue: string;
  rangeLabel: string;
  rangeValue: string;
  traits: string[];
  weaponBaseDamage?: number;
}

/** Formats signed integer deltas cleanly (e.g. `+12`, `-3`, `+0`). */
function formatSignedInt(value: number, suffix = ""): string {
  const rounded = Math.round(value);
  const sign = rounded >= 0 ? "+" : "";
  return `${sign}${rounded}${suffix}`;
}

/** Formats a world distance in human-intuitive meters (`1` unit ≈ `1m`). */
function formatDistanceStat(
  units: number,
  label: "Distance" | "Radius" | "Range" | "Reach",
): { rangeLabel: string; rangeValue: string } {
  return {
    rangeLabel: label,
    rangeValue: `${units.toFixed(1)}m`,
  };
}

/** Formats knockback distance as a simple meter readout. */
function formatRelativeKnockback(units: number): string {
  return `Knockback ${units.toFixed(1)}m`;
}

/** Builds the Speed-scaled Cooldown breakdown shared across all weapons & abilities. */
function buildCooldownBreakdown(
  baseCooldownSeconds: number,
  gameplay: Pick<GameplayState, "allocatedStats" | "stats">,
): { breakdown: StatBreakdown; effective: number; label: string } {
  const effective = computeScaledCooldownSeconds(
    baseCooldownSeconds,
    gameplay.stats,
  );
  const speedMult = gameplay.stats.attackCooldownMultiplier ?? 1;
  const reductionPct = Math.max(0, Math.round((1 - speedMult) * 100));
  const delta = Number((effective - baseCooldownSeconds).toFixed(2));
  const speedPoints = gameplay.allocatedStats?.speed ?? 0;

  return {
    breakdown: {
      note:
        speedPoints >= 5
          ? "Speed cooldown reduction is at max (-38%)"
          : "Allocating Speed reduces cooldown by 8% per point",
      rows: [
        { label: "Base cooldown", value: `${baseCooldownSeconds.toFixed(2)}s` },
        {
          label: `Character Speed (${reductionPct > 0 ? `-${reductionPct}%` : "0%"})`,
          tone: delta < 0 ? "bonus" : "muted",
          value: delta < 0 ? `${delta.toFixed(2)}s` : "+0.00s",
        },
      ],
      title: "Cooldown Breakdown",
      totalLabel: "In practice",
      totalValue: `${effective.toFixed(2)}s`,
    },
    effective,
    label: `${effective.toFixed(2)}s`,
  };
}

/** Builds the Mana cost breakdown shared across all weapons & abilities. */
function buildManaBreakdown(
  manaCost: number,
  gameplay: Pick<GameplayState, "stats">,
): StatBreakdown {
  return {
    rows: [
      { label: "Cast cost", value: `${manaCost} MP` },
      {
        label: "Your mana pool",
        tone: "muted",
        value: `${gameplay.stats.maxMana} MP (${gameplay.stats.manaRegenPerSecond}/s)`,
      },
    ],
    title: "Mana Cost",
    totalLabel: "Per cast",
    totalValue: `${manaCost} MP`,
  };
}

/** Builds the Weapon Defense/Guard breakdown for an equipped or inspected weapon. */
function buildWeaponDefenseBreakdown(
  weapon: Pick<WeaponInstance, "family" | "weaponKey">,
  gameplay: Pick<GameplayState, "stats">,
): { breakdown: StatBreakdown; value: string } {
  const evalDef = computeWeaponDefenseBonus(weapon, gameplay.stats);
  const scalePct = Math.round(evalDef.defenseScale * 100);
  const rows: StatBreakdownRow[] = [
    { label: "Weapon base guard", value: `+${evalDef.baseDefense} DEF` },
    {
      label: `Character Defense (${evalDef.characterDefense} DEF × ${scalePct}%)`,
      tone: evalDef.fromCharacterDefense > 0 ? "bonus" : "muted",
      value: `+${evalDef.fromCharacterDefense} DEF`,
    },
  ];
  if (weapon.weaponKey === "shield") {
    const bashBarrier = computeDefenseScaledBarrier(8, gameplay.stats, 0.6);
    rows.push({
      label: "Shield Bash barrier",
      tone: "accent",
      value: `${bashBarrier} HP on hit`,
    });
  }
  return {
    breakdown: {
      note: "Active while equipped · stacks with your character Defense",
      rows,
      title: "Defense Breakdown",
      totalLabel: "Weapon guard",
      totalValue: `+${evalDef.effectiveDefense} DEF`,
    },
    value: `+${evalDef.effectiveDefense}`,
  };
}

/** Builds the Attack-scaled Damage breakdown for a compiled `PowerRecipe` weapon or skill. */
function buildRecipeDamageBreakdown(
  recipe: PowerRecipe,
  gameplay: GameplayState,
): {
  breakdown: StatBreakdown;
  effectiveDamage: number;
  primaryValue: string;
  shotCount: number;
  weaponBaseDamage: number;
} {
  const compiled = compilePowerRecipe(recipe, gameplay);
  const referenceContext: Pick<
    GameplayState,
    "affinityPath" | "meleeModifiers" | "passives" | "rangedModifiers" | "stats"
  > = {
    affinityPath: null,
    meleeModifiers: [],
    passives: [],
    rangedModifiers: [],
    stats: {
      ...gameplay.stats,
      attackDamage: BASE_REFERENCE_ATTACK,
      frostBonusDamage: 0,
    },
  };
  const attackOnlyContext: Pick<
    GameplayState,
    "affinityPath" | "meleeModifiers" | "passives" | "rangedModifiers" | "stats"
  > = {
    ...referenceContext,
    stats: {
      ...referenceContext.stats,
      attackDamage: gameplay.stats.attackDamage,
    },
  };

  const baseCompiled = compilePowerRecipe(recipe, referenceContext);
  const attackOnlyCompiled = compilePowerRecipe(recipe, attackOnlyContext);

  const effectivePerHit = Math.max(1, Math.round(compiled.modifiedDamage));
  const weaponBasePerHit = Math.max(1, Math.round(baseCompiled.modifiedDamage));
  const attackOnlyPerHit = Math.max(
    1,
    Math.round(attackOnlyCompiled.modifiedDamage),
  );
  const attackScalingDelta = attackOnlyPerHit - weaponBasePerHit;
  const gearAndAffinityDelta = effectivePerHit - attackOnlyPerHit;
  const shotCount = Math.max(1, Math.round(compiled.shotCount || 1));
  const effectiveScale = Number(
    (attackOnlyPerHit / Math.max(1, gameplay.stats.attackDamage)).toFixed(2),
  );

  const rows: StatBreakdownRow[] = [
    {
      label: `Weapon base (${effectiveScale}×)`,
      value: `${weaponBasePerHit}`,
    },
    {
      label: `Character Attack (${gameplay.stats.attackDamage} ATK)`,
      tone: attackScalingDelta > 0 ? "bonus" : "muted",
      value: formatSignedInt(attackScalingDelta),
    },
  ];

  if (gearAndAffinityDelta !== 0) {
    rows.push({
      label:
        gameplay.affinityPath === "frost" && gameplay.stats.frostBonusDamage > 0
          ? "Affinity & gear"
          : "Gear & passives",
      tone: gearAndAffinityDelta > 0 ? "bonus" : "muted",
      value: formatSignedInt(gearAndAffinityDelta),
    });
  }

  if (shotCount > 1) {
    rows.push({
      label: `Multi-hit (×${shotCount})`,
      tone: "accent",
      value: `${effectivePerHit} ×${shotCount}`,
    });
  }

  if (compiled.critChance >= 0.08) {
    const critDmg = Math.max(
      1,
      Math.round(effectivePerHit * compiled.critMultiplier),
    );
    rows.push({
      label: `Crit (${Math.round(compiled.critChance * 100)}% · ${compiled.critMultiplier.toFixed(1)}×)`,
      tone: "muted",
      value: `${critDmg} / hit`,
    });
  }

  const totalAllHits = effectivePerHit * shotCount;
  const primaryValue =
    shotCount > 1 ? `${effectivePerHit} ×${shotCount}` : `${effectivePerHit}`;

  return {
    breakdown: {
      note: "Scales with your character Attack stat",
      rows,
      title: "Damage Breakdown",
      totalLabel: shotCount > 1 ? "In practice (all hits)" : "In practice",
      totalValue:
        shotCount > 1
          ? `${totalAllHits} dmg (${effectivePerHit} ×${shotCount})`
          : `${effectivePerHit} dmg`,
    },
    effectiveDamage: totalAllHits,
    primaryValue,
    shotCount,
    weaponBaseDamage: weaponBasePerHit * shotCount,
  };
}

/**
 * Computes human-readable combat stats, trait tags, and per-stat hover
 * breakdowns for any equipped weapon or active ability (compiled weapons,
 * Evolution class abilities, Ink Nova, or Power Lab skills).
 * @param ability - Active ability or compiled weapon ability
 * @param gameplay - Current live gameplay state
 * @param weapon - Optional backing `WeaponInstance` for weapon Defense/Guard scaling
 * @returns Full inspector summary including hover breakdowns for every stat cell
 */
export function computeAbilityStatBreakdowns(
  ability: ActiveAbilityDefinition,
  gameplay: GameplayState,
  weapon?: Pick<WeaponInstance, "family" | "weaponKey">,
): AbilityInspectorSummary {
  const cd = buildCooldownBreakdown(ability.cooldownSeconds, gameplay);
  const mana = `${ability.manaCost} MP`;
  const manaBreakdown = buildManaBreakdown(ability.manaCost, gameplay);
  const defenseInfo = weapon
    ? buildWeaponDefenseBreakdown(weapon, gameplay)
    : undefined;
  const traits: string[] = [];

  if (ability.powerRecipe) {
    const compiled = compilePowerRecipe(ability.powerRecipe, gameplay);
    const reach = compiled.effectiveRange;
    const delivery = ability.powerRecipe.delivery;
    if (compiled.critChance >= 0.08) {
      traits.push(
        `${Math.round(compiled.critChance * 100)}% Crit (${compiled.critMultiplier.toFixed(1)}×)`,
      );
    }
    const dist = formatDistanceStat(
      reach,
      delivery === "movement" ? "Distance" : "Reach",
    );
    const rangeBreakdown: StatBreakdown = {
      rows: [
        {
          label: `Effective ${dist.rangeLabel.toLowerCase()}`,
          value: dist.rangeValue,
        },
        ...(compiled.shotCount > 1
          ? [{ label: "Hits per cast", value: `×${compiled.shotCount}` }]
          : []),
      ],
      title: dist.rangeLabel,
      totalLabel: dist.rangeLabel,
      totalValue: dist.rangeValue,
    };

    if (delivery === "movement") {
      const moveNode = ability.powerRecipe.nodes.find((node) =>
        node.featureId.startsWith("movement:"),
      );
      const rawMaxHold = moveNode?.params?.maxHoldDurationSeconds;
      const maxHoldSeconds =
        typeof rawMaxHold === "number" && rawMaxHold > 0
          ? rawMaxHold
          : undefined;
      if (maxHoldSeconds !== undefined) {
        traits.push(`Max hold ${maxHoldSeconds}s`);
      }
      return {
        breakdowns: {
          cooldown: cd.breakdown,
          defense: defenseInfo?.breakdown,
          mana: manaBreakdown,
          primary: {
            rows: [
              { label: "Type", value: "Mobility skill" },
              ...(maxHoldSeconds !== undefined
                ? [
                    {
                      label: "Max hold duration",
                      value: `${maxHoldSeconds}s`,
                    },
                  ]
                : []),
            ],
            title: "Power",
            totalLabel: "Role",
            totalValue: "Mobility",
          },
          range: rangeBreakdown,
        },
        cooldown: cd.label,
        cooldownSeconds: cd.effective,
        defenseValue: defenseInfo?.value,
        mana,
        primaryLabel: "Power",
        primaryValue: "Mobility",
        rangeLabel: dist.rangeLabel,
        rangeValue: dist.rangeValue,
        traits,
      };
    }

    const dmg = buildRecipeDamageBreakdown(ability.powerRecipe, gameplay);
    return {
      breakdowns: {
        cooldown: cd.breakdown,
        defense: defenseInfo?.breakdown,
        mana: manaBreakdown,
        primary: dmg.breakdown,
        range: rangeBreakdown,
      },
      cooldown: cd.label,
      cooldownSeconds: cd.effective,
      defenseValue: defenseInfo?.value,
      effectiveDamage: dmg.effectiveDamage,
      mana,
      primaryLabel: "Damage",
      primaryValue: dmg.primaryValue,
      rangeLabel: dist.rangeLabel,
      rangeValue: dist.rangeValue,
      traits,
      weaponBaseDamage: dmg.weaponBaseDamage,
    };
  }

  const eff = ability.effect;
  switch (eff.kind) {
    case "aoe-burst": {
      const baseAtRef = Math.max(
        1,
        Math.round(BASE_REFERENCE_ATTACK * eff.damageScale),
      );
      const fromAttack = Math.round(
        (gameplay.stats.attackDamage - BASE_REFERENCE_ATTACK) * eff.damageScale,
      );
      const fromHp = Math.round(gameplay.stats.maxHealth * (eff.hpScale ?? 0));
      const dmg = Math.max(1, baseAtRef + fromAttack + fromHp);
      if (eff.statusEffect) {
        traits.push(
          `${eff.statusEffect.kind} (${eff.statusEffect.magnitude}/s · ${eff.statusEffect.durationSeconds}s)`,
        );
      }
      if (eff.knockbackDist) {
        traits.push(formatRelativeKnockback(eff.knockbackDist));
      }
      const dist = formatDistanceStat(eff.radius, "Radius");
      const rows: StatBreakdownRow[] = [
        {
          label: `Skill base (${eff.damageScale.toFixed(2)}×)`,
          value: `${baseAtRef}`,
        },
        {
          label: `Character Attack (${gameplay.stats.attackDamage} ATK)`,
          tone: fromAttack > 0 ? "bonus" : "muted",
          value: formatSignedInt(fromAttack),
        },
      ];
      if (fromHp > 0) {
        rows.push({
          label: `Max HP scaling (${Math.round((eff.hpScale ?? 0) * 100)}%)`,
          tone: "bonus",
          value: `+${fromHp}`,
        });
      }
      return {
        breakdowns: {
          cooldown: cd.breakdown,
          defense: defenseInfo?.breakdown,
          mana: manaBreakdown,
          primary: {
            rows,
            title: "Damage Breakdown",
            totalLabel: "In practice",
            totalValue: `${dmg} dmg`,
          },
          range: {
            rows: [{ label: "Burst radius", value: dist.rangeValue }],
            title: "Radius",
            totalLabel: "Radius",
            totalValue: dist.rangeValue,
          },
        },
        cooldown: cd.label,
        cooldownSeconds: cd.effective,
        defenseValue: defenseInfo?.value,
        effectiveDamage: dmg,
        mana,
        primaryLabel: "Damage",
        primaryValue: `${dmg}`,
        ...dist,
        traits,
        weaponBaseDamage: baseAtRef,
      };
    }
    case "ground-zone": {
      traits.push(`Lasts ${eff.durationSeconds.toFixed(1)}s`);
      traits.push(`Ticks every ${eff.tickIntervalSeconds}s`);
      if (eff.statusEffect) {
        traits.push(
          `Applies ${eff.statusEffect.kind} (${eff.statusEffect.magnitude}/s)`,
        );
      }
      const dist = formatDistanceStat(eff.radius, "Radius");
      return {
        breakdowns: {
          cooldown: cd.breakdown,
          defense: defenseInfo?.breakdown,
          mana: manaBreakdown,
          primary: {
            rows: [
              { label: "Per tick", value: `${eff.damagePerTick} dmg` },
              {
                label: "Duration",
                value: `${eff.durationSeconds.toFixed(1)}s`,
              },
            ],
            title: "Zone Damage",
            totalLabel: "Per tick",
            totalValue: `${eff.damagePerTick}/tick`,
          },
          range: {
            rows: [{ label: "Zone radius", value: dist.rangeValue }],
            title: "Radius",
            totalLabel: "Radius",
            totalValue: dist.rangeValue,
          },
        },
        cooldown: cd.label,
        cooldownSeconds: cd.effective,
        defenseValue: defenseInfo?.value,
        effectiveDamage: eff.damagePerTick,
        mana,
        primaryLabel: "Damage",
        primaryValue: `${eff.damagePerTick}/tick`,
        ...dist,
        traits,
        weaponBaseDamage: eff.damagePerTick,
      };
    }
    case "ranged-cast": {
      const refSpec = composeRangedSpec(
        { ...BASE_RANGED_ATTACK_SPEC, damage: BASE_REFERENCE_ATTACK },
        eff.modifiers,
      );
      const spec = composeRangedSpec(
        { ...BASE_RANGED_ATTACK_SPEC, damage: gameplay.stats.attackDamage },
        [...gameplay.rangedModifiers, ...eff.modifiers],
      );
      const baseShot = Math.max(1, Math.round(refSpec.damage));
      const perShot = Math.max(1, Math.round(spec.damage));
      const delta = perShot - baseShot;
      const count = spec.multiShot.count;
      if (count > 1) traits.push(`${count}-shot ${spec.multiShot.pattern}`);
      if (spec.pierceCount > 0) traits.push(`Pierce +${spec.pierceCount}`);
      for (const st of spec.statusEffects ?? []) {
        traits.push(`Applies ${st.kind}`);
      }
      const dist = formatDistanceStat(spec.maxRange, "Range");
      return {
        breakdowns: {
          cooldown: cd.breakdown,
          defense: defenseInfo?.breakdown,
          mana: manaBreakdown,
          primary: {
            rows: [
              { label: "Skill base", value: `${baseShot}` },
              {
                label: `Character Attack (${gameplay.stats.attackDamage} ATK)`,
                tone: delta > 0 ? "bonus" : "muted",
                value: formatSignedInt(delta),
              },
              ...(count > 1
                ? [
                    {
                      label: `Projectiles (×${count})`,
                      tone: "accent" as const,
                      value: `${perShot} ×${count}`,
                    },
                  ]
                : []),
            ],
            title: "Damage Breakdown",
            totalLabel: count > 1 ? "In practice (all hits)" : "In practice",
            totalValue: `${perShot * count} dmg`,
          },
          range: {
            rows: [{ label: "Max range", value: dist.rangeValue }],
            title: "Range",
            totalLabel: "Range",
            totalValue: dist.rangeValue,
          },
        },
        cooldown: cd.label,
        cooldownSeconds: cd.effective,
        defenseValue: defenseInfo?.value,
        effectiveDamage: perShot * count,
        mana,
        primaryLabel: "Damage",
        primaryValue: count > 1 ? `${perShot} ×${count}` : `${perShot}`,
        ...dist,
        traits,
        weaponBaseDamage: baseShot * count,
      };
    }
    case "melee-cast": {
      const refSpec = composeMeleeSpec(BASE_MELEE_SKILL_SPEC, eff.modifiers);
      const spec = composeMeleeSpec(BASE_MELEE_SKILL_SPEC, [
        ...gameplay.meleeModifiers,
        ...eff.modifiers,
      ]);
      const baseDmg = Math.max(
        1,
        Math.round(
          BASE_REFERENCE_ATTACK * refSpec.damageMultiplier +
            refSpec.flatDamageBonus,
        ),
      );
      const dmg = Math.max(
        1,
        Math.round(
          gameplay.stats.attackDamage * spec.damageMultiplier +
            spec.flatDamageBonus,
        ),
      );
      const delta = dmg - baseDmg;
      const count = spec.multiStrike.count;
      const reach = BASIC_ATTACK_RANGE * spec.rangeMultiplier;
      for (const st of spec.statusEffects) {
        traits.push(`Applies ${st.kind}`);
      }
      const dist = formatDistanceStat(reach, "Reach");
      return {
        breakdowns: {
          cooldown: cd.breakdown,
          defense: defenseInfo?.breakdown,
          mana: manaBreakdown,
          primary: {
            rows: [
              {
                label: `Weapon base (${spec.damageMultiplier.toFixed(2)}×)`,
                value: `${baseDmg}`,
              },
              {
                label: `Character Attack (${gameplay.stats.attackDamage} ATK)`,
                tone: delta > 0 ? "bonus" : "muted",
                value: formatSignedInt(delta),
              },
            ],
            title: "Damage Breakdown",
            totalLabel: count > 1 ? "In practice (all hits)" : "In practice",
            totalValue: `${dmg * count} dmg`,
          },
          range: {
            rows: [{ label: "Strike reach", value: dist.rangeValue }],
            title: "Reach",
            totalLabel: "Reach",
            totalValue: dist.rangeValue,
          },
        },
        cooldown: cd.label,
        cooldownSeconds: cd.effective,
        defenseValue: defenseInfo?.value,
        effectiveDamage: dmg * count,
        mana,
        primaryLabel: "Damage",
        primaryValue: count > 1 ? `${dmg} ×${count}` : `${dmg}`,
        ...dist,
        traits,
        weaponBaseDamage: baseDmg * count,
      };
    }
    case "lightning-zap": {
      const baseDmg = Math.max(
        1,
        Math.round(BASE_REFERENCE_ATTACK * eff.damageScale),
      );
      const dmg = Math.max(
        1,
        Math.round(gameplay.stats.attackDamage * eff.damageScale),
      );
      const delta = dmg - baseDmg;
      traits.push(`Up to ${eff.maxTargets} targets`);
      const dist = formatDistanceStat(eff.radius, "Radius");
      return {
        breakdowns: {
          cooldown: cd.breakdown,
          defense: defenseInfo?.breakdown,
          mana: manaBreakdown,
          primary: {
            rows: [
              {
                label: `Skill base (${eff.damageScale.toFixed(2)}×)`,
                value: `${baseDmg}`,
              },
              {
                label: `Character Attack (${gameplay.stats.attackDamage} ATK)`,
                tone: delta > 0 ? "bonus" : "muted",
                value: formatSignedInt(delta),
              },
            ],
            title: "Damage Breakdown",
            totalLabel: "In practice",
            totalValue: `${dmg} dmg`,
          },
          range: {
            rows: [{ label: "Zap radius", value: dist.rangeValue }],
            title: "Radius",
            totalLabel: "Radius",
            totalValue: dist.rangeValue,
          },
        },
        cooldown: cd.label,
        cooldownSeconds: cd.effective,
        defenseValue: defenseInfo?.value,
        effectiveDamage: dmg,
        mana,
        primaryLabel: "Damage",
        primaryValue: `${dmg}`,
        ...dist,
        traits,
        weaponBaseDamage: baseDmg,
      };
    }
    case "barrier": {
      const scaledAmount = computeDefenseScaledBarrier(
        eff.amount,
        gameplay.stats,
      );
      const defBonus = scaledAmount - eff.amount;
      if (eff.thornsDamage) traits.push(`Thorns ${eff.thornsDamage}`);
      return {
        breakdowns: {
          cooldown: cd.breakdown,
          defense: defenseInfo?.breakdown,
          mana: manaBreakdown,
          primary: {
            rows: [
              { label: "Base barrier", value: `${eff.amount} HP` },
              {
                label: `Character Defense (${gameplay.stats.defense} DEF × 120%)`,
                tone: defBonus > 0 ? "bonus" : "muted",
                value: `+${defBonus} HP`,
              },
            ],
            title: "Shield Breakdown",
            totalLabel: "In practice",
            totalValue: `${scaledAmount} HP`,
          },
          range: {
            rows: [
              {
                label: "Duration",
                value: `${eff.durationSeconds.toFixed(1)}s`,
              },
            ],
            title: "Duration",
            totalLabel: "Duration",
            totalValue: `${eff.durationSeconds.toFixed(1)}s`,
          },
        },
        cooldown: cd.label,
        cooldownSeconds: cd.effective,
        defenseValue: defenseInfo?.value,
        mana,
        primaryLabel: "Shield",
        primaryValue: `${scaledAmount} HP`,
        rangeLabel: "Duration",
        rangeValue: `${eff.durationSeconds.toFixed(1)}s`,
        traits,
      };
    }
    case "heal": {
      const fromHp = Math.round(
        gameplay.stats.maxHealth * (eff.percentMaxHp ?? 0),
      );
      const amt = Math.round(eff.flatAmount + fromHp);
      return {
        breakdowns: {
          cooldown: cd.breakdown,
          defense: defenseInfo?.breakdown,
          mana: manaBreakdown,
          primary: {
            rows: [
              { label: "Base heal", value: `+${eff.flatAmount} HP` },
              {
                label: "Max HP scaling",
                tone: fromHp > 0 ? "bonus" : "muted",
                value: `+${fromHp} HP`,
              },
            ],
            title: "Heal Breakdown",
            totalLabel: "In practice",
            totalValue: `+${amt} HP`,
          },
          range: {
            rows: [
              {
                label: "Regen duration",
                value: `${(eff.regenDurationSeconds ?? 0).toFixed(1)}s`,
              },
            ],
            title: "Duration",
            totalLabel: "Duration",
            totalValue: `${(eff.regenDurationSeconds ?? 0).toFixed(1)}s`,
          },
        },
        cooldown: cd.label,
        cooldownSeconds: cd.effective,
        defenseValue: defenseInfo?.value,
        mana,
        primaryLabel: "Heal",
        primaryValue: `+${amt} HP`,
        rangeLabel: "Duration",
        rangeValue: `${(eff.regenDurationSeconds ?? 0).toFixed(1)}s`,
        traits,
      };
    }
    default: {
      const dist = formatDistanceStat(BASIC_ATTACK_RANGE, "Reach");
      return {
        breakdowns: {
          cooldown: cd.breakdown,
          defense: defenseInfo?.breakdown,
          mana: manaBreakdown,
          primary: {
            rows: [
              {
                label: "Character Attack",
                value: `${gameplay.stats.attackDamage}`,
              },
            ],
            title: "Damage Breakdown",
            totalLabel: "In practice",
            totalValue: `${gameplay.stats.attackDamage} dmg`,
          },
          range: {
            rows: [{ label: "Reach", value: dist.rangeValue }],
            title: "Reach",
            totalLabel: "Reach",
            totalValue: dist.rangeValue,
          },
        },
        cooldown: cd.label,
        cooldownSeconds: cd.effective,
        defenseValue: defenseInfo?.value,
        effectiveDamage: gameplay.stats.attackDamage,
        mana,
        primaryLabel: "Damage",
        primaryValue: `${gameplay.stats.attackDamage}`,
        ...dist,
        traits,
        weaponBaseDamage: BASE_REFERENCE_ATTACK,
      };
    }
  }
}
