import type { EnemyArchetype, ItemDefinition } from "../data/regionContent";
import type {
  AbilityEffect,
  ActiveAbilityDefinition,
  GroundHazardKind,
  PassiveTriggerId,
} from "./abilities";
import { PASSIVE_TRIGGER_CATALOG } from "./abilities";
import { AURA_CATALOG, type AuraCatalogId, type AuraModifier } from "./auras";
import {
  ALL_BEAM_PRESET_KEYS,
  BEAM_PRESET_LABELS,
  type BeamPresetKey,
} from "./beamSkills";
import {
  type ComboWeaponConfig,
  createDefaultComboWeaponConfig,
  describeComboWeaponConfig,
} from "./comboWeapons";
import {
  COMPANION_RELATION_CATALOG,
  type CompanionRelationKind,
} from "./companionRelations";
import {
  COMPANION_ARCHETYPES,
  COMPANION_MODIFIER_PRESETS,
  type CompanionArchetypeId,
  type CompanionModifier,
  PACK_FORMATION_CATALOG,
  type PackFormation,
} from "./companions";
import { COOLDOWN_LOOP_CATALOG, type CooldownLoopId } from "./cooldownLoops";
import type { GameplayState, ItemPickupEffects } from "./gameplayLoop";
import type { EnemyMarkKind } from "./marks";
import {
  type ExtendedMeleeBehaviorKind,
  MELEE_BEHAVIOR_CATALOG,
} from "./meleeBehaviors";
import {
  MELEE_MODIFIER_PRESETS,
  MELEE_WEAPON_CATALOG,
  MELEE_WEAPON_ORDER,
  type MeleeModifier,
  type MeleeStatusEffectId,
  type MeleeWeaponKind,
} from "./meleeSkills";
import {
  MOVEMENT_MECHANIC_CATALOG,
  type MovementMechanicKind,
} from "./movementMechanics";
import { PASSIVE_CATALOG, type PassiveCatalogId } from "./passives";
import { draftToPowerRecipe, powerRecipeToDraft } from "./powerLab/compiler";
import { createDefaultPowerRegistry } from "./powerLab/registry";
import {
  applyPrerequisiteFix,
  buildRegistrySearchEntries,
  checkNodeCompatibility,
  computeEffectiveStatBreakdown,
  FEATURE_SEARCH_SYNONYMS,
  getCappedMeleeStatByGear,
  getCappedRangedStatByGear,
  isAutoFixSafe,
  revalidateDraftAgainstLoadout,
  validateEffectivePowerRecipe,
  validateForEntryPath,
} from "./powerLab/validation";
import {
  type ExtendedProjectileBehaviorKind,
  PROJECTILE_BEHAVIOR_CATALOG,
} from "./projectileBehaviors";
import {
  type ProjectileModifier,
  RANGED_MODIFIER_PRESETS,
  RANGED_WEAPON_CATALOG,
  RANGED_WEAPON_ORDER,
  type RangedWeaponKind,
} from "./rangedProjectiles";
import {
  RESOURCE_MECHANIC_CATALOG,
  type ResourceMechanicKind,
} from "./resourceMechanics";
import {
  type ComboFieldElement,
  SPATIAL_ENTITY_CATALOG,
  type SpatialEntityKind,
} from "./spatialFields";
import {
  type ExtendedStatusCategory,
  type ExtendedStatusId,
  STATUS_CATALOG,
} from "./statusReactions";

export {
  applyPrerequisiteFix,
  checkNodeCompatibility,
  computeEffectiveStatBreakdown,
  isAutoFixSafe,
  revalidateDraftAgainstLoadout,
  validateEffectivePowerRecipe,
  validateForEntryPath,
};

/** Top-level category in the sandbox summoner tree. */
export type SandboxRootKind =
  "ability" | "aura" | "companion" | "enemy" | "item";

/** Branch inside `ability`. */
export type SandboxAbilityFamily =
  | "aura-cast"
  | "beam"
  | "burst-zone"
  | "combo-weapon"
  | "companion-skill"
  | "construct"
  | "defense"
  | "melee"
  | "movement"
  | "ranged";

/** Sub-mode inside `burst-zone` abilities. */
export type BurstZoneMode =
  | "aoe-burst"
  | "apply-mark"
  | "detonate-marks"
  | "ground-zone"
  | "lightning-zap";

/** Sub-mode inside `defense` abilities. */
export type DefenseMode =
  | "attack-haste"
  | "barrier"
  | "berserk"
  | "cleanse"
  | "death-ward"
  | "denial-wave"
  | "directional-shield"
  | "evasion-veil"
  | "fortify"
  | "frost-armor"
  | "haste"
  | "heal"
  | "heroic-tonic"
  | "invulnerability"
  | "iron-skin"
  | "mana-shield"
  | "orbiting-shields"
  | "parry-stance"
  | "reflect-ward"
  | "temp-max-hp";

/** Sub-mode inside `companion-skill` abilities. */
export type CompanionSkillMode =
  "buff" | "command" | "fuse" | "possess" | "rally" | "sacrifice" | "summon";

/** Canonical ranged preset keys pulled directly from `RANGED_MODIFIER_PRESETS`. */
export type RangedPresetKey = keyof typeof RANGED_MODIFIER_PRESETS;

/** Canonical melee preset keys pulled directly from `MELEE_MODIFIER_PRESETS`. */
export type MeleePresetKey = keyof typeof MELEE_MODIFIER_PRESETS;

/** Canonical companion modifier preset keys. */
export type CompanionModPresetKey = keyof typeof COMPANION_MODIFIER_PRESETS;

/** Complete composable draft representing any thing the admin wants to summon/equip. */
export interface SandboxDraft {
  abilityCooldown: number;
  abilityCountOverride: number | null;
  abilityFamily: SandboxAbilityFamily;
  abilityManaCost: number;
  abilityMaxCharges: number;
  abilityRangeOverride: number | null;
  areaImpactStatuses: ExtendedStatusId[];
  auraDurationMult: number;
  auraExtraStatus: MeleeStatusEffectId | null;
  auraId: AuraCatalogId;
  auraPotencyMult: number;
  auraSizeMult: number;
  auraTickSpeedMult: number;
  beamImpactStatuses: ExtendedStatusId[];
  beamKeys: BeamPresetKey[];
  beamWidth: number;
  burstRadius: number;
  burstZoneMode: BurstZoneMode;
  comboWeapon: ComboWeaponConfig;
  companionArchetypeId: CompanionArchetypeId;
  summonId: CompanionArchetypeId;
  companionBuffKind: "frenzy" | "haste" | "shield" | null;
  companionModKeys: CompanionModPresetKey[];
  companionRangedKeys: RangedPresetKey[];
  companionRelationKeys: CompanionRelationKind[];
  companionSkillMode: CompanionSkillMode;
  companionStatuses: MeleeStatusEffectId[];
  packFormation: PackFormation;
  constructEntityKeys: SpatialEntityKind[];
  constructFieldElement: ComboFieldElement | null;
  defenseMode: DefenseMode;
  enemyAlpha: boolean;
  enemyCount: 1 | 3 | 5;
  enemyKind: EnemyArchetype["kind"];
  groundZoneKind: GroundHazardKind;
  itemAttackBonus: number;
  itemAuraIds: AuraCatalogId[];
  itemCompanionModKeys: CompanionModPresetKey[];
  itemCooldownLoopIds: CooldownLoopId[];
  itemHpBonus: number;
  itemMeleeKeys: MeleePresetKey[];
  itemPassiveIds: PassiveCatalogId[];
  itemRangedKeys: RangedPresetKey[];
  itemRarity: "rare" | "relic";
  itemSpeedBonus: number;
  itemTriggerIds: PassiveTriggerId[];
  markKind: EnemyMarkKind;
  meleeBehaviorKeys: ExtendedMeleeBehaviorKind[];
  meleeImpactStatuses: ExtendedStatusId[];
  meleeKeys: MeleePresetKey[];
  meleeWeapon: MeleeWeaponKind;
  movementMechanicKeys: MovementMechanicKind[];
  projectileBehaviorKeys: ExtendedProjectileBehaviorKind[];
  rangedImpactStatuses: ExtendedStatusId[];
  rangedKeys: RangedPresetKey[];
  rangedWeapon: RangedWeaponKind;
  resourceKeys: ResourceMechanicKind[];
  root: SandboxRootKind;
  sharedStatus: MeleeStatusEffectId | null;
  zoneStatus: MeleeStatusEffectId | null;
}

/** One searchable shortcut jumping directly to a branch in the summoner tree. */
export interface SandboxSearchEntry {
  category?: string;
  description: string;
  family?: SandboxAbilityFamily;
  featureId?: string;
  keywords: string;
  label: string;
  patch?: Partial<SandboxDraft>;
  root: SandboxRootKind;
  synonyms?: string;
}

/** Human-readable preview summary shown in the sticky summon bar. */
export interface SandboxPreviewSummary {
  color: string;
  tags: string[];
  title: string;
}

/** Default starting draft using basic safe defaults so users can summon in 1 click. */
export function createDefaultSandboxDraft(): SandboxDraft {
  return {
    abilityCooldown: 2.0,
    abilityCountOverride: null,
    abilityFamily: "ranged",
    abilityManaCost: 15,
    abilityMaxCharges: 1,
    abilityRangeOverride: null,
    areaImpactStatuses: [],
    auraDurationMult: 1,
    auraExtraStatus: null,
    auraId: "frost-veil-aura",
    auraPotencyMult: 1,
    auraSizeMult: 1,
    auraTickSpeedMult: 1,
    beamImpactStatuses: [],
    beamKeys: [],
    beamWidth: 0.7,
    burstRadius: 3.0,
    burstZoneMode: "aoe-burst",
    comboWeapon: createDefaultComboWeaponConfig(),
    companionArchetypeId: "meadow-pup",
    companionBuffKind: null,
    companionModKeys: [],
    companionRangedKeys: [],
    companionRelationKeys: [],
    companionSkillMode: "summon",
    companionStatuses: [],
    constructEntityKeys: ["turret"],
    constructFieldElement: null,
    defenseMode: "barrier",
    enemyAlpha: false,
    enemyCount: 1,
    enemyKind: "slime",
    groundZoneKind: "flame",
    itemAttackBonus: 6,
    itemAuraIds: [],
    itemCompanionModKeys: [],
    itemCooldownLoopIds: [],
    itemHpBonus: 20,
    itemMeleeKeys: [],
    itemPassiveIds: [],
    itemRangedKeys: [],
    itemRarity: "relic",
    itemSpeedBonus: 0,
    itemTriggerIds: [],
    markKind: "ink-mark",
    meleeBehaviorKeys: [],
    meleeImpactStatuses: [],
    meleeKeys: [],
    meleeWeapon: "punch",
    movementMechanicKeys: ["blink"],
    packFormation: "flank",
    projectileBehaviorKeys: [],
    rangedImpactStatuses: [],
    rangedKeys: [],
    rangedWeapon: "arcane-bolt",
    resourceKeys: [],
    root: "ability",
    sharedStatus: null,
    summonId: "meadow-pup",
    zoneStatus: null,
  };
}

/** Returns all extended status IDs belonging to a functional category, sorted by label. */
export function getStatusIdsByCategory(
  category: ExtendedStatusCategory,
): ExtendedStatusId[] {
  return (Object.keys(STATUS_CATALOG) as ExtendedStatusId[])
    .filter((id) => STATUS_CATALOG[id].category === category)
    .sort((a, b) =>
      STATUS_CATALOG[a].label.localeCompare(STATUS_CATALOG[b].label),
    );
}

/** Ordered catalog keys exposed directly in the Build tab. */
export const ALL_PROJECTILE_BEHAVIOR_KEYS = Object.keys(
  PROJECTILE_BEHAVIOR_CATALOG,
) as ExtendedProjectileBehaviorKind[];
export const ALL_MELEE_BEHAVIOR_KEYS = Object.keys(
  MELEE_BEHAVIOR_CATALOG,
) as ExtendedMeleeBehaviorKind[];
export const ALL_MOVEMENT_MECHANIC_KEYS = Object.keys(
  MOVEMENT_MECHANIC_CATALOG,
) as MovementMechanicKind[];
export const ALL_SPATIAL_ENTITY_KEYS = Object.keys(
  SPATIAL_ENTITY_CATALOG,
) as SpatialEntityKind[];
export const ALL_RESOURCE_MECHANIC_KEYS = Object.keys(
  RESOURCE_MECHANIC_CATALOG,
) as ResourceMechanicKind[];
export const ALL_COMPANION_RELATION_KEYS = Object.keys(
  COMPANION_RELATION_CATALOG,
) as CompanionRelationKind[];
export const ALL_COMBO_FIELD_ELEMENTS: readonly ComboFieldElement[] = [
  "fire",
  "frost",
  "lightning",
  "poison",
  "healing",
  "shadow",
  "gravity",
];

/** Toggles an item inside an array without mutating the original array. */
export function toggleDraftKey<T extends string>(
  list: readonly T[],
  key: T,
): T[] {
  return list.includes(key)
    ? list.filter((entry) => entry !== key)
    : [...list, key];
}

/** Friendly display metadata for ranged projectile modifiers. */
export const RANGED_PRESET_LABELS: Record<
  RangedPresetKey,
  { hint: string; label: string }
> = {
  boomerang: { hint: "Flies out & returns", label: "Boomerang" },
  chainLightning: { hint: "Bounces between foes", label: "Chain" },
  coneTriple: { hint: "3-shot fan cone", label: "Cone ×3" },
  farRange: { hint: "+55% travel distance", label: "Far Range" },
  fastBolt: { hint: "+45% flight speed", label: "Fast Bolt" },
  homing: { hint: "Steers toward enemies", label: "Homing" },
  orbitGuard: { hint: "Orbits around player", label: "Orbit" },
  pierceTwo: { hint: "Pierces +2 targets", label: "Pierce +2" },
  recallBlade: { hint: "Recast pulls back", label: "Recall" },
  ringBurst: { hint: "6-shot 360° ring", label: "Ring ×6" },
  splitShards: { hint: "Splits on hit", label: "Split" },
  staggeredBurst: { hint: "Sequential 3-shot", label: "Burst ×3" },
};

/** Friendly display metadata for close-up melee modifiers. */
export const MELEE_PRESET_LABELS: Record<
  MeleePresetKey,
  { hint: string; label: string }
> = {
  bleedEdge: { hint: "Bleed DoT on hit", label: "Bleed" },
  critEdge: { hint: "+25% crit, +40% mult", label: "Crit Edge" },
  crossSlash: { hint: "Double X-slash", label: "Cross ×2" },
  daggerFlurry: { hint: "Rapid 3-hit flurry", label: "Flurry ×3" },
  fastSwings: { hint: "+35% swing speed", label: "Fast Swings" },
  greatswordPower: { hint: "+45% dmg & +4 flat", label: "Heavy Power" },
  heavyKnockback: { hint: "+85% knockback", label: "Knockback" },
  ringWhirlwind: { hint: "360° spin cleave", label: "Whirlwind" },
  stunSlam: { hint: "Stuns & cancels", label: "Stun" },
  wideCleave: { hint: "+45% reach & arc", label: "Wide Cleave" },
};

/** Friendly display metadata for companion modifier presets. */
export const COMPANION_MOD_LABELS: Record<
  CompanionModPresetKey,
  { hint: string; label: string }
> = {
  extraCompanionSlot: { hint: "+1 max companion", label: "+1 Slot" },
  packFury: { hint: "+35% attack speed", label: "Pack Fury" },
  packPower: { hint: "+30% dmg & +4 flat", label: "Pack Power" },
  rangedMultiShot: { hint: "Ranged fire cone ×3", label: "Cone ×3" },
  venomFangs: { hint: "Bleed DoT on hits", label: "Venom Fangs" },
};

/** Builds a quick `MeleeStatusApplication` payload from a status kind. */
export function buildStatusPayload(kind: MeleeStatusEffectId): {
  durationSeconds: number;
  kind: MeleeStatusEffectId;
  magnitude: number;
} {
  if (kind === "burn") return { durationSeconds: 2.5, kind, magnitude: 6 };
  if (kind === "chill") return { durationSeconds: 2.5, kind, magnitude: 0.45 };
  if (kind === "bleed") return { durationSeconds: 3.0, kind, magnitude: 6 };
  if (kind === "poison") return { durationSeconds: 4.0, kind, magnitude: 4 };
  if (kind === "confusion")
    return { durationSeconds: 3.5, kind, magnitude: 35 };
  return { durationSeconds: 0.9, kind: "stun", magnitude: 1 };
}

/** Builds a searchable index covering every root branch and attribute preset. */
export function buildSandboxSearchIndex(): SandboxSearchEntry[] {
  const entries: SandboxSearchEntry[] = [
    {
      description: "Throw bolts with homing, pierce, boomerang, orbit, etc.",
      family: "ranged",
      keywords: "ability active ranged projectile bolt throw magicraft",
      label: "Active Ability · Ranged",
      root: "ability",
    },
    {
      description:
        "Close-up strikes with flurry, cleave, crit, stun, knockback.",
      family: "melee",
      keywords: "ability active melee close-up slash sword sephiria",
      label: "Active Ability · Close-Up (Melee)",
      root: "ability",
    },
    {
      description:
        "Chain a random or custom series of melee and ranged weapons with paired movement.",
      family: "combo-weapon",
      keywords:
        "ability combo weapon chaos random series chain mix whip throwing cards sequence",
      label: "Active Ability · Combo Weapon (Chaos)",
      root: "ability",
    },
    {
      description: "AoE bursts, lightning zaps, flame/web/poison zones, marks.",
      family: "burst-zone",
      keywords:
        "ability aoe burst slam lightning zap hazard zone web flame poison mark detonate",
      label: "Active Ability · Burst / Zone / Zap / Mark",
      root: "ability",
    },
    {
      description: "Piercing rays and beams with optional impact statuses.",
      family: "beam",
      keywords: "ability active beam ray laser line pierce",
      label: "Active Ability · Beam",
      root: "ability",
    },
    {
      description: "Blinks, leaps, grapples, rewinds, phase, dash trails.",
      family: "movement",
      keywords:
        "ability active movement dash blink leap grapple rewind phase dodge",
      label: "Active Ability · Movement",
      root: "ability",
    },
    {
      description:
        "Turrets, totems, wells, portals, walls, and spatial fields.",
      family: "construct",
      keywords:
        "ability active construct turret totem trap wall portal gravity black hole spatial",
      label: "Active Ability · Constructs",
      root: "ability",
    },
    {
      description: "Barriers, heals, fortify DR, reflect ward, parry stance.",
      family: "defense",
      keywords:
        "ability defense barrier shield heal regen fortify reflect parry",
      label: "Active Ability · Defense & Sustain",
      root: "ability",
    },
    {
      description:
        "Drop a custom item pedestal with passives, triggers, or mods.",
      keywords: "item relic drop pedestal passive trigger stat loot",
      label: "Item / Relic Builder",
      root: "item",
    },
    {
      description: "Summon a melee or ranged companion with buffs & statuses.",
      keywords: "companion pet summon pup beetle owl wisp melee ranged",
      label: "Companion Summoner",
      root: "companion",
    },
    {
      description:
        "Activate a player-centered aura with size/speed/potency mods.",
      keywords: "aura ring frost ember sanctuary pack venom",
      label: "Aura Activator",
      root: "aura",
    },
    {
      description: "Spawn Slimes, Sprites, Alpha variants, or Boss Golem.",
      keywords: "enemy spawn slime sprite alpha boss golem target dummy",
      label: "Enemy Target Spawner",
      root: "enemy",
    },
  ];

  for (const [key, meta] of Object.entries(RANGED_PRESET_LABELS) as Array<
    [RangedPresetKey, { hint: string; label: string }]
  >) {
    entries.push({
      category: "preset",
      description: meta.hint,
      family: "ranged",
      featureId: `ranged-preset:${key}`,
      keywords: `ranged projectile ${key} ${meta.label} ${meta.hint}`,
      label: `Ranged · ${meta.label}`,
      patch: { rangedKeys: [key] },
      root: "ability",
    });
  }

  for (const weaponKind of RANGED_WEAPON_ORDER) {
    const weapon = RANGED_WEAPON_CATALOG[weaponKind];
    const firearmKeywords =
      weapon.weaponClass === "firearm" ? " gun guns firearm bullet" : "";
    entries.push({
      category: "weapon",
      description: weapon.description,
      family: "ranged",
      featureId: `ranged-weapon:${weapon.id}`,
      keywords: `ranged weapon projectile${firearmKeywords} ${weapon.id} ${weapon.label} ${weapon.hint} ${weapon.description}`,
      label: `Ranged Weapon · ${weapon.label}`,
      patch: { rangedWeapon: weaponKind },
      root: "ability",
    });
  }

  for (const weaponKind of MELEE_WEAPON_ORDER) {
    const weapon = MELEE_WEAPON_CATALOG[weaponKind];
    entries.push({
      category: "weapon",
      description: weapon.description,
      family: "melee",
      featureId: `melee-weapon:${weapon.id}`,
      keywords: `melee weapon close-up ${weapon.id} ${weapon.label} ${weapon.hint} ${weapon.description}`,
      label: `Melee Weapon · ${weapon.label}`,
      patch: { meleeWeapon: weaponKind },
      root: "ability",
    });
  }

  for (const [key, meta] of Object.entries(MELEE_PRESET_LABELS) as Array<
    [MeleePresetKey, { hint: string; label: string }]
  >) {
    entries.push({
      category: "preset",
      description: meta.hint,
      family: "melee",
      featureId: `melee-preset:${key}`,
      keywords: `melee close-up ${key} ${meta.label} ${meta.hint}`,
      label: `Melee · ${meta.label}`,
      patch: { meleeKeys: [key] },
      root: "ability",
    });
  }

  for (const bKey of ALL_BEAM_PRESET_KEYS) {
    const meta = BEAM_PRESET_LABELS[bKey];
    entries.push({
      category: "preset",
      description: meta.hint,
      family: "beam",
      featureId: `beam-preset:${bKey}`,
      keywords: `beam ray laser exae aura ${bKey} ${meta.label} ${meta.hint}`,
      label: `Beam · ${meta.label}`,
      patch: { beamKeys: [bKey] },
      root: "ability",
    });
  }

  for (const bKey of ALL_PROJECTILE_BEHAVIOR_KEYS) {
    const meta = PROJECTILE_BEHAVIOR_CATALOG[bKey];
    entries.push({
      category: "behavior",
      description: meta.hint,
      family: "ranged",
      featureId: `proj-behavior:${bKey}`,
      keywords: `ranged projectile behavior ${bKey} ${meta.category} ${meta.label} ${meta.hint}`,
      label: `Projectile Behavior · ${meta.label}`,
      patch: { projectileBehaviorKeys: [bKey] },
      root: "ability",
    });
  }

  for (const bKey of ALL_MELEE_BEHAVIOR_KEYS) {
    const meta = MELEE_BEHAVIOR_CATALOG[bKey];
    entries.push({
      category: "behavior",
      description: meta.hint,
      family: "melee",
      featureId: `melee-behavior:${bKey}`,
      keywords: `melee behavior ${bKey} ${meta.category} ${meta.label} ${meta.hint}`,
      label: `Melee Behavior · ${meta.label}`,
      patch: { meleeBehaviorKeys: [bKey] },
      root: "ability",
    });
  }

  for (const mKey of ALL_MOVEMENT_MECHANIC_KEYS) {
    const meta = MOVEMENT_MECHANIC_CATALOG[mKey];
    entries.push({
      category: "movement",
      description: meta.hint,
      family: "movement",
      featureId: `movement:${mKey}`,
      keywords: `movement dash ${mKey} ${meta.label} ${meta.hint}`,
      label: `Movement · ${meta.label}`,
      patch: { movementMechanicKeys: [mKey] },
      root: "ability",
    });
  }

  for (const sKey of ALL_SPATIAL_ENTITY_KEYS) {
    const meta = SPATIAL_ENTITY_CATALOG[sKey];
    entries.push({
      category: "spatial",
      description: meta.hint,
      family: "construct",
      featureId: `spatial:${sKey}`,
      keywords: `construct spatial entity ${sKey} ${meta.label} ${meta.hint}`,
      label: `Construct · ${meta.label}`,
      patch: { constructEntityKeys: [sKey] },
      root: "ability",
    });
  }

  for (const rKey of ALL_RESOURCE_MECHANIC_KEYS) {
    const meta = RESOURCE_MECHANIC_CATALOG[rKey];
    entries.push({
      category: "resource",
      description: meta.hint,
      family: "ranged",
      featureId: `resource:${rKey}`,
      keywords: `resource cost risk reward ${rKey} ${meta.label} ${meta.hint}`,
      label: `Resource · ${meta.label}`,
      patch: { resourceKeys: [rKey] },
      root: "ability",
    });
  }

  for (const cKey of ALL_COMPANION_RELATION_KEYS) {
    const meta = COMPANION_RELATION_CATALOG[cKey];
    entries.push({
      category: "companion",
      description: meta.hint,
      family: "companion-skill",
      featureId: `companion-relation:${cKey}`,
      keywords: `companion relation pack ally ${cKey} ${meta.label} ${meta.hint}`,
      label: `Companion Relation · ${meta.label}`,
      patch: { companionRelationKeys: [cKey] },
      root: "ability",
    });
  }

  for (const stKey of Object.keys(STATUS_CATALOG) as ExtendedStatusId[]) {
    const meta = STATUS_CATALOG[stKey];
    entries.push({
      category: "status",
      description: meta.hint,
      family: "ranged",
      featureId: `status:${stKey}`,
      keywords: `ranged impact status reaction ${meta.category} ${stKey} ${meta.label} ${meta.hint}`,
      label: `Impact Status · ${meta.label}`,
      patch: { rangedImpactStatuses: [stKey] },
      root: "ability",
    });
  }

  for (const passive of Object.values(PASSIVE_CATALOG)) {
    entries.push({
      category: "passive",
      description: passive.description,
      featureId: `passive:${passive.id}`,
      keywords: `item passive ${passive.id} ${passive.name} ${passive.description}`,
      label: `Item Passive · ${passive.name}`,
      patch: { itemPassiveIds: [passive.id as PassiveCatalogId] },
      root: "item",
    });
  }

  for (const trig of Object.values(PASSIVE_TRIGGER_CATALOG)) {
    entries.push({
      category: "trigger",
      description: trig.description,
      featureId: `legacy-trigger:${trig.id}`,
      keywords: `item trigger proc ${trig.trigger} ${trig.name} ${trig.description}`,
      label: `Item Trigger · ${trig.name}`,
      patch: { itemTriggerIds: [trig.id as PassiveTriggerId] },
      root: "item",
    });
  }

  for (const loop of Object.values(COOLDOWN_LOOP_CATALOG)) {
    entries.push({
      category: "cooldown-loop",
      description: loop.description,
      featureId: `cooldown-loop:${loop.id}`,
      keywords: `item cooldown refund loop ${loop.name} ${loop.description}`,
      label: `Item Cooldown Loop · ${loop.name}`,
      patch: { itemCooldownLoopIds: [loop.id as CooldownLoopId] },
      root: "item",
    });
  }

  for (const aura of Object.values(AURA_CATALOG)) {
    entries.push({
      category: "aura",
      description: aura.description,
      featureId: `aura:${aura.id}`,
      keywords: `aura ${aura.kind} ${aura.name} ${aura.description}`,
      label: `Aura · ${aura.name}`,
      patch: { auraId: aura.id as AuraCatalogId },
      root: "aura",
    });
  }

  for (const [fKey, fMeta] of Object.entries(PACK_FORMATION_CATALOG) as [
    PackFormation,
    { hint: string; label: string },
  ][]) {
    entries.push({
      category: "companion",
      description: fMeta.hint,
      family: "companion-skill",
      keywords: `pack companion formation ${fKey} ${fMeta.label} ${fMeta.hint}`,
      label: `Formation: ${fMeta.label}`,
      patch: { packFormation: fKey },
      root: "ability",
    });
  }

  const packSkillEntries: Array<{
    desc: string;
    keywords: string;
    label: string;
    mode: CompanionSkillMode;
  }> = [
    {
      desc: "Mark a target in aim direction and rally pack to focus-fire with haste.",
      keywords: "pack command focus mark target order hunter",
      label: "Pack Command",
      mode: "command",
    },
    {
      desc: "Recall all allies to formation, healing, cleansing stun, shielding & pulsing a wave.",
      keywords: "pack rally recall heal cleanse shield wildfrost",
      label: "Rally & Recall",
      mode: "rally",
    },
    {
      desc: "Detonate your weakest or temporary companion for an AoE burst and recovery.",
      keywords: "pack sacrifice detonate burst explode heal",
      label: "Sacrifice Burst",
      mode: "sacrifice",
    },
    {
      desc: "Merge 2+ living companions into an Alpha Fused Giant combining stats & bonds.",
      keywords: "pack fuse fusion merge giant alpha",
      label: "Fuse Pack",
      mode: "fuse",
    },
    {
      desc: "Charm a nearby enemy in aim direction to fight alongside your pack.",
      keywords: "pack possess charm mind control enemy",
      label: "Possess Foe",
      mode: "possess",
    },
  ];
  for (const ps of packSkillEntries) {
    entries.push({
      category: "companion",
      description: ps.desc,
      family: "companion-skill",
      keywords: ps.keywords,
      label: ps.label,
      patch: { companionSkillMode: ps.mode },
      root: "ability",
    });
  }

  for (const comp of Object.values(COMPANION_ARCHETYPES)) {
    entries.push({
      category: "companion",
      description: `${comp.combatRole} · ${comp.attackStyle}`,
      featureId: `companion-archetype:${comp.id}`,
      keywords: `companion ${comp.combatRole} ${comp.name} ${comp.attackStyle}`,
      label: `Companion · ${comp.name}`,
      patch: { companionArchetypeId: comp.id as CompanionArchetypeId },
      root: "companion",
    });
  }

  const existingFeatureIds = new Set<string>();
  for (const entry of entries) {
    if (entry.featureId) {
      existingFeatureIds.add(entry.featureId);
      const extraSynonyms = FEATURE_SEARCH_SYNONYMS[entry.featureId];
      if (extraSynonyms && !entry.synonyms) {
        entry.synonyms = extraSynonyms;
      }
    }
  }
  const registry = createDefaultPowerRegistry();
  entries.push(...buildRegistrySearchEntries(registry, existingFeatureIds));

  for (const defenseMode of [
    "heal",
    "barrier",
    "fortify",
    "reflect-ward",
    "parry-stance",
    "cleanse",
    "invulnerability",
    "frost-armor",
    "denial-wave",
    "death-ward",
    "evasion-veil",
    "mana-shield",
    "temp-max-hp",
    "haste",
    "attack-haste",
    "berserk",
    "iron-skin",
    "heroic-tonic",
    "directional-shield",
    "orbiting-shields",
  ] as const) {
    const ability = buildCustomAbilityFromDraft(
      { ...createDefaultSandboxDraft(), abilityFamily: "defense", defenseMode },
      "search",
    );
    entries.unshift({
      description: ability.description,
      family: "defense",
      keywords: defenseMode,
      label: ability.name.replace("Custom ", "Defense · "),
      patch: { defenseMode },
      root: "ability",
    });
  }
  for (const burstZoneMode of [
    "aoe-burst",
    "apply-mark",
    "detonate-marks",
    "lightning-zap",
    "ground-zone",
  ] as const) {
    for (const groundZoneKind of ["flame", "web", "poison"] as const) {
      if (burstZoneMode !== "ground-zone" && groundZoneKind !== "flame")
        continue;
      const ability = buildCustomAbilityFromDraft(
        {
          ...createDefaultSandboxDraft(),
          abilityFamily: "burst-zone",
          burstZoneMode,
          groundZoneKind,
        },
        "search",
      );
      entries.unshift({
        description: ability.description,
        family: "burst-zone",
        keywords: burstZoneMode,
        label: ability.name.replace("Custom ", "Area · "),
        patch: { burstZoneMode, groundZoneKind },
        root: "ability",
      });
    }
  }
  return entries;
}

/** Filters the search index by a case-insensitive query string across labels,
 * descriptions, keywords, canonical feature IDs, categories, and synonyms. */
export function searchSandboxEntries(
  entries: readonly SandboxSearchEntry[],
  query: string,
): SandboxSearchEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const terms = q.split(/\s+/);
  const scored: { entry: SandboxSearchEntry; score: number }[] = [];
  for (const entry of entries) {
    const label = entry.label.toLowerCase();
    const hay =
      `${label} ${entry.description} ${entry.keywords} ${entry.featureId ?? ""} ${entry.category ?? ""} ${entry.synonyms ?? ""}`.toLowerCase();
    if (!terms.every((term) => hay.includes(term))) continue;
    const labelWords = label.split(/[^a-z0-9]+/).filter(Boolean);
    let score = 0;
    if (label === q) score += 100;
    else if (labelWords.includes(q)) score += 60;
    else if (terms.every((t) => labelWords.includes(t))) score += 40;
    else if (label.includes(q)) score += 20;
    scored.push({ entry, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, 10).map((s) => s.entry);
}

/**
 * Compiles the current `SandboxDraft` into a playable `ActiveAbilityDefinition`
 * using safe default visuals so any combination can be equipped & tested instantly.
 */
export function buildCustomAbilityFromDraft(
  draft: SandboxDraft,
  idSuffix: string,
): ActiveAbilityDefinition {
  const status =
    draft.abilityFamily === "burst-zone"
      ? draft.zoneStatus
      : draft.sharedStatus;
  const statusEffect = status ? buildStatusPayload(status) : undefined;

  let effect: AbilityEffect;
  let name = "Custom Ability";
  let color = "#3b82f6";
  let description = "Sandbox custom ability.";

  if (draft.abilityFamily === "ranged") {
    const rangedWeaponKey = draft.rangedWeapon ?? "arcane-bolt";
    const rangedWeapon = RANGED_WEAPON_CATALOG[rangedWeaponKey];
    const modifiers: ProjectileModifier[] = [
      ...(rangedWeaponKey !== "arcane-bolt"
        ? [{ kind: "weapon" as const, weaponKind: rangedWeaponKey }]
        : []),
      ...draft.rangedKeys.map((k) => RANGED_MODIFIER_PRESETS[k]),
    ];
    const labels = [
      ...draft.rangedKeys.map((k) => RANGED_PRESET_LABELS[k].label),
      ...(draft.projectileBehaviorKeys ?? []).map(
        (b) => PROJECTILE_BEHAVIOR_CATALOG[b].label,
      ),
      ...(draft.rangedImpactStatuses ?? []).map((s) => STATUS_CATALOG[s].label),
    ];
    const baseLabel =
      rangedWeaponKey === "arcane-bolt" ? "Bolt" : rangedWeapon.label;
    name =
      labels.length > 0
        ? `${baseLabel} (${labels.slice(0, 3).join("+")})`
        : rangedWeaponKey === "arcane-bolt"
          ? "Basic Bolt"
          : rangedWeapon.label;
    color = (draft.rangedImpactStatuses ?? []).includes("shock")
      ? "#38bdf8"
      : rangedWeapon.color;
    description =
      labels.length > 0
        ? `${rangedWeapon.description} Modifiers: ${labels.join(", ")}.`
        : rangedWeaponKey === "arcane-bolt"
          ? "Throws a basic ranged bolt."
          : rangedWeapon.description;
    effect = { kind: "ranged-cast", modifiers };
  } else if (draft.abilityFamily === "melee") {
    const weapon = MELEE_WEAPON_CATALOG[draft.meleeWeapon];
    const modifiers: MeleeModifier[] = [
      { kind: "weapon", weaponKind: draft.meleeWeapon },
      ...draft.meleeKeys.map((k) => MELEE_MODIFIER_PRESETS[k]),
    ];
    if (statusEffect) {
      modifiers.push({ effect: statusEffect, kind: "status" });
    }
    const labels = [
      ...draft.meleeKeys.map((k) => MELEE_PRESET_LABELS[k].label),
      ...(draft.meleeBehaviorKeys ?? []).map(
        (b) => MELEE_BEHAVIOR_CATALOG[b].label,
      ),
      ...(draft.meleeImpactStatuses ?? []).map((s) => STATUS_CATALOG[s].label),
    ];
    if (draft.sharedStatus) labels.push(draft.sharedStatus);
    name =
      labels.length > 0
        ? `${weapon.label} (${labels.slice(0, 3).join("+")})`
        : weapon.label;
    color = weapon.color;
    description =
      labels.length > 0
        ? `${weapon.description} Modifiers: ${labels.join(", ")}.`
        : weapon.description;
    effect = { kind: "melee-cast", modifiers };
  } else if (draft.abilityFamily === "combo-weapon") {
    const combo = draft.comboWeapon ?? createDefaultComboWeaponConfig();
    name =
      combo.mode === "chaos"
        ? `Chaos Combo ×${combo.stepCount}`
        : `Combo Chain ×${combo.steps.length}`;
    color = combo.mode === "chaos" ? "#ec4899" : "#f59e0b";
    description = describeComboWeaponConfig(combo);
    effect = { kind: "melee-cast", modifiers: [] };
  } else if (draft.abilityFamily === "beam") {
    const range = draft.abilityRangeOverride ?? 7.5;
    const beamLabels = (draft.beamKeys ?? []).map(
      (k) => BEAM_PRESET_LABELS[k].label,
    );
    const statusLabels = (draft.beamImpactStatuses ?? []).map(
      (s) => STATUS_CATALOG[s].label,
    );
    const allLabels = [...beamLabels, ...statusLabels];
    name =
      allLabels.length > 0
        ? `Beam (${allLabels.slice(0, 3).join("+")})`
        : "Arc Beam";
    color = "#38bdf8";
    description =
      allLabels.length > 0
        ? `Piercing ${range.toFixed(1)}u beam with: ${allLabels.join(", ")}.`
        : `Piercing ${range.toFixed(1)}u beam (${draft.beamWidth.toFixed(1)}u wide).`;
    effect = { kind: "ranged-cast", modifiers: [] };
  } else if (draft.abilityFamily === "movement") {
    const keys =
      draft.movementMechanicKeys.length > 0
        ? draft.movementMechanicKeys
        : (["blink"] as MovementMechanicKind[]);
    const labels = keys.map((k) => MOVEMENT_MECHANIC_CATALOG[k].label);
    name =
      labels.length > 0 ? `Move (${labels.slice(0, 3).join("+")})` : "Blink";
    color = MOVEMENT_MECHANIC_CATALOG[keys[0] ?? "blink"].color;
    description = `Movement cast with: ${labels.join(", ")}.`;
    effect = { kind: "ranged-cast", modifiers: [] };
  } else if (draft.abilityFamily === "construct") {
    const keys = draft.constructEntityKeys;
    const labels = keys.map((k) => SPATIAL_ENTITY_CATALOG[k].label);
    const first = keys[0];
    name =
      labels.length > 0
        ? `Construct (${labels.slice(0, 3).join("+")})`
        : "Construct";
    color = first ? SPATIAL_ENTITY_CATALOG[first].color : "#0284c7";
    const elementTag =
      keys.includes("elemental-field") && draft.constructFieldElement
        ? ` (${draft.constructFieldElement})`
        : "";
    description =
      labels.length > 0
        ? `Places ${labels.join(", ")}${elementTag}.`
        : "Pick at least one construct entity.";
    effect = { kind: "ranged-cast", modifiers: [] };
  } else if (draft.abilityFamily === "burst-zone") {
    if (draft.burstZoneMode === "lightning-zap") {
      name = "Custom Storm Zap";
      color = "#38bdf8";
      description = `Zaps up to 3 foes within ${Math.max(3, draft.burstRadius)}u.`;
      effect = {
        color,
        damageScale: 1.45,
        kind: "lightning-zap",
        maxTargets: 3,
        radius: Math.max(3, draft.burstRadius),
        statusEffect,
      };
    } else if (draft.burstZoneMode === "ground-zone") {
      const zoneColor =
        draft.groundZoneKind === "web"
          ? "#cbd5e1"
          : draft.groundZoneKind === "poison"
            ? "#84cc16"
            : "#f97316";
      name = `Custom ${draft.groundZoneKind} Zone`;
      color = zoneColor;
      description = `Drops a ${draft.groundZoneKind} zone for 4s.`;
      effect = {
        color: zoneColor,
        damagePerTick: 7,
        durationSeconds: 4,
        kind: "ground-zone",
        radius: draft.burstRadius,
        statusEffect:
          statusEffect ??
          (draft.groundZoneKind === "web"
            ? buildStatusPayload("chill")
            : buildStatusPayload("burn")),
        tickIntervalSeconds: 0.5,
        zoneKind: draft.groundZoneKind,
      };
    } else if (draft.burstZoneMode === "apply-mark") {
      name = `Apply ${draft.markKind}`;
      color = "#a855f7";
      description = `Marks enemies within ${draft.burstRadius}u.`;
      effect = {
        color,
        damageScale: 0.5,
        kind: "apply-mark",
        mark: {
          damageScalePerStack: 0.65,
          durationSeconds: 6,
          kind: draft.markKind,
          maxStacks: 5,
        },
        radius: draft.burstRadius,
      };
    } else if (draft.burstZoneMode === "detonate-marks") {
      name = "Detonate Marks";
      color = "#ef4444";
      description = `Detonates active marks within ${draft.burstRadius}u.`;
      effect = {
        bonusDamageScale: 0.6,
        color,
        healPerConsumedStack: 4,
        kind: "detonate-marks",
        radius: draft.burstRadius,
      };
    } else {
      name = "Custom AoE Burst";
      color = "#f97316";
      description = `Radial burst (${draft.burstRadius}u) with knockback.`;
      effect = {
        color,
        damageScale: 1.5,
        hpScale: 0.1,
        kind: "aoe-burst",
        knockbackDist: 1.4,
        radius: draft.burstRadius,
        statusEffect,
      };
    }
  } else if (draft.abilityFamily === "defense") {
    if (draft.defenseMode === "heal") {
      name = "Custom Heal";
      color = "#22c55e";
      description = "Restores HP + brief regen over time.";
      effect = {
        flatAmount: 25,
        kind: "heal",
        percentMaxHp: 0.2,
        regenDurationSeconds: 4,
        regenPerSecond: 6,
      };
    } else if (draft.defenseMode === "fortify") {
      name = "Custom Fortify";
      color = "#64748b";
      description = "45% damage reduction + 20 barrier for 4s.";
      effect = {
        barrierAmount: 20,
        damageReductionRatio: 0.45,
        durationSeconds: 4,
        kind: "fortify",
      };
    } else if (draft.defenseMode === "reflect-ward") {
      name = "Custom Reflect";
      color = "#38bdf8";
      description = "Reflects projectiles & melee hits for 3s.";
      effect = {
        damageMultiplier: 1.5,
        durationSeconds: 3,
        kind: "reflect-ward",
      };
    } else if (draft.defenseMode === "parry-stance") {
      name = "Custom Parry";
      color = "#facc15";
      description = "Negates next hit, counters & refunds mana.";
      effect = {
        counterDamageScale: 2.0,
        durationSeconds: 1.0,
        kind: "parry-stance",
        manaRefund: 25,
      };
    } else if (draft.defenseMode === "cleanse") {
      name = "Cleanse";
      color = "#6ee7b7";
      description = "Clears debuffs, grants 3s immunity, and restores 16 HP.";
      effect = {
        ailmentImmuneDurationSeconds: 3.0,
        healAmount: 16,
        kind: "cleanse",
      };
    } else if (draft.defenseMode === "invulnerability") {
      name = "Invulnerable";
      color = "#facc15";
      description = "Blocks all incoming damage for 1.8s.";
      effect = {
        durationSeconds: 1.8,
        kind: "invulnerability",
      };
    } else if (draft.defenseMode === "frost-armor") {
      name = "Ice Shield";
      color = "#7dd3fc";
      description =
        "35% less damage + 25 shield for 5s; chills nearby & attacking foes.";
      effect = {
        barrierAmount: 25,
        chillDurationSeconds: 3.0,
        damageReductionRatio: 0.35,
        durationSeconds: 5.0,
        kind: "frost-armor",
        pulseRadius: 2.8,
      };
    } else if (draft.defenseMode === "denial-wave") {
      name = "Pushback Wave";
      color = "#06b6d4";
      description = "Pushes enemies back, clears enemy shots, +15 shield.";
      effect = {
        barrierAmount: 15,
        kind: "denial-wave",
        knockbackDist: 2.6,
        radius: 4.0,
      };
    } else if (draft.defenseMode === "death-ward") {
      name = "Last Stand";
      color = "#c084fc";
      description = "Prevents next lethal hit for 8s, restoring 30% Max HP.";
      effect = {
        durationSeconds: 8.0,
        healRatio: 0.3,
        kind: "death-ward",
      };
    } else if (draft.defenseMode === "evasion-veil") {
      name = "Dodge Veil";
      color = "#14b8a6";
      description = "+50% dodge chance for 4s; refunds +8 MP per dodge.";
      effect = {
        durationSeconds: 4.0,
        evasionBonusRatio: 0.5,
        kind: "evasion-veil",
        manaRefundOnEvade: 8,
      };
    } else if (draft.defenseMode === "mana-shield") {
      name = "Mana Shield";
      color = "#3b82f6";
      description = "Sends 50% of incoming damage to Mana for 5s.";
      effect = {
        durationSeconds: 5.0,
        kind: "mana-shield",
        redirectRatio: 0.5,
      };
    } else if (draft.defenseMode === "temp-max-hp") {
      name = "Max Health Up";
      color = "#ef4444";
      description = "Temp +40 Max HP (+35%) for 8s and heals by the bonus.";
      effect = {
        durationSeconds: 8.0,
        kind: "stat-buff",
        label: "Max Health Up",
        maxHealthFlat: 40,
        maxHealthRatio: 0.35,
      };
    } else if (draft.defenseMode === "haste") {
      name = "Move Speed Up";
      color = "#0ea5e9";
      description = "+50% max movement speed for 6s.";
      effect = {
        durationSeconds: 6.0,
        kind: "stat-buff",
        label: "Move Speed Up",
        moveSpeedRatio: 0.5,
      };
    } else if (draft.defenseMode === "attack-haste") {
      name = "Attack Speed Up";
      color = "#f59e0b";
      description = "+50% attack speed for 6s.";
      effect = {
        attackSpeedRatio: 0.5,
        durationSeconds: 6.0,
        kind: "stat-buff",
        label: "Attack Speed Up",
      };
    } else if (draft.defenseMode === "berserk") {
      name = "Attack Up";
      color = "#dc2626";
      description = "+40% ATK & +20% Crit Chance for 6s.";
      effect = {
        attackBonusRatio: 0.4,
        critBonus: 0.2,
        durationSeconds: 6.0,
        kind: "stat-buff",
        label: "Attack Up",
      };
    } else if (draft.defenseMode === "iron-skin") {
      name = "Defense Up";
      color = "#78716c";
      description = "+12 flat Defense for 6s.";
      effect = {
        defenseBonus: 12,
        durationSeconds: 6.0,
        kind: "stat-buff",
        label: "Defense Up",
      };
    } else if (draft.defenseMode === "heroic-tonic") {
      name = "All-Stats Brew";
      color = "#10b981";
      description =
        "+25 Max HP, +25% speed, +25% atk spd, +20% ATK, +6 DEF (5s).";
      effect = {
        attackBonusRatio: 0.2,
        attackSpeedRatio: 0.25,
        defenseBonus: 6,
        durationSeconds: 5.0,
        kind: "stat-buff",
        label: "All-Stats Brew",
        maxHealthFlat: 25,
        moveSpeedRatio: 0.25,
      };
    } else if (draft.defenseMode === "directional-shield") {
      name = "Front Shield";
      color = "#38bdf8";
      description =
        "Curved 120° moving shield blocking frontal hits & shots (60 HP, 5s).";
      effect = {
        arcRad: 2.1,
        durationSeconds: 5.0,
        kind: "directional-shield",
        shieldHp: 60,
      };
    } else if (draft.defenseMode === "orbiting-shields") {
      name = "Spinning Shields";
      color = "#f59e0b";
      description = "3 spinning shield plates blocking incoming shots (7s).";
      effect = {
        count: 3,
        durationSeconds: 7.0,
        kind: "orbiting-shields",
        radius: 1.25,
      };
    } else {
      name = "Custom Barrier";
      color = "#22c55e";
      description = "35-HP shield with 10 contact thorns for 5s.";
      effect = {
        amount: 35,
        durationSeconds: 5,
        kind: "barrier",
        thornsDamage: 10,
      };
    }
  } else if (draft.abilityFamily === "aura-cast") {
    const aura = AURA_CATALOG[draft.auraId];
    name = `Cast ${aura.name}`;
    color = aura.color;
    description = aura.description;
    effect = { auraId: draft.auraId, kind: "activate-aura" };
  } else if (draft.companionSkillMode === "buff") {
    const buffKind = draft.companionBuffKind ?? "frenzy";
    const infuseStatuses = draft.companionStatuses.map(buildStatusPayload);
    name =
      infuseStatuses.length > 0
        ? `Pack ${buffKind} + ${draft.companionStatuses.join("/")}`
        : `Companion ${buffKind}`;
    color = "#eab308";
    description =
      infuseStatuses.length > 0
        ? `Grants ${buffKind} to all companions for 4s and infuses attacks with ${draft.companionStatuses.join(", ")}.`
        : `Grants ${buffKind} to all active companions for 4s.`;
    effect = {
      buff: { durationSeconds: 4, kind: buffKind, magnitude: 0.45 },
      infuseStatuses: infuseStatuses.length > 0 ? infuseStatuses : undefined,
      kind: "buff-companions",
    };
  } else if (draft.companionSkillMode === "command") {
    name = "Pack Command";
    color = "#f59e0b";
    description =
      "Mark a target in your aim direction, ordering all companions to focus-fire with haste.";
    effect = {
      color,
      focusRadius: 10.5,
      hasteSeconds: 3.0,
      kind: "command-companions",
      markKind: draft.markKind,
    };
  } else if (draft.companionSkillMode === "rally") {
    const formLabel = PACK_FORMATION_CATALOG[draft.packFormation].label;
    name = `Pack Rally (${formLabel})`;
    color = "#10b981";
    description = `Recall all companions into ${formLabel} formation, healing 35% HP, cleansing stun, and granting shields.`;
    effect = {
      color,
      formation: draft.packFormation,
      healRatio: 0.35,
      kind: "rally-companions",
      shieldAmount: 24,
      shockwaveRadius: 2.8,
    };
  } else if (draft.companionSkillMode === "sacrifice") {
    name = "Soul Sacrifice";
    color = "#ef4444";
    description =
      "Detonate your weakest (or temporary) companion in a massive blast, restoring health.";
    effect = {
      blastRadius: Math.max(2.5, draft.burstRadius),
      color,
      damageMultiplier: 3.2,
      healRatio: 0.35,
      kind: "sacrifice-companion",
      manaRestore: 20,
    };
  } else if (draft.companionSkillMode === "fuse") {
    name = "Alpha Fusion";
    color = "#a855f7";
    description =
      "Merge 2+ active companions into an Alpha Fused Giant with combined stats, statuses, and bonds.";
    effect = {
      color,
      kind: "fuse-companions",
      synergyBonus: 1.3,
    };
  } else if (draft.companionSkillMode === "possess") {
    name = "Charm Foe";
    color = "#ec4899";
    description =
      "Temporarily possess a nearby enemy in your aim direction to fight for your pack.";
    effect = {
      color,
      durationSeconds: 5.0,
      kind: "possess-enemy",
      range: 8.5,
    };
  } else {
    const comp = COMPANION_ARCHETYPES[draft.summonId];
    const packMods: CompanionModifier[] = [
      ...draft.companionModKeys.map((k) => COMPANION_MODIFIER_PRESETS[k]),
      ...draft.companionRangedKeys.map((rk) => ({
        kind: "ranged-modifier" as const,
        modifier: RANGED_MODIFIER_PRESETS[rk],
      })),
    ];
    const statuses = draft.companionStatuses.map(buildStatusPayload);
    name = `Call ${comp.name}`;
    color = comp.bodyColor;
    description = comp.roleSummary
      ? `Summons ${comp.name} — ${comp.roleSummary}.`
      : `Summons a ${comp.combatRole} ${comp.name}.`;
    effect = {
      archetypeId: draft.summonId,
      formation: draft.packFormation,
      kind: "summon-companion",
      modifiers: packMods.length > 0 ? packMods : undefined,
      relations:
        draft.companionRelationKeys.length > 0
          ? [...draft.companionRelationKeys]
          : undefined,
      statuses: statuses.length > 0 ? statuses : undefined,
    };
  }

  const usesPowerLabSpine =
    draft.root === "ability" &&
    (draft.abilityFamily === "beam" ||
      draft.abilityFamily === "combo-weapon" ||
      draft.abilityFamily === "movement" ||
      draft.abilityFamily === "construct" ||
      draft.abilityRangeOverride !== null ||
      draft.abilityCountOverride !== null ||
      (draft.resourceKeys?.length ?? 0) > 0 ||
      (draft.companionRelationKeys?.length ?? 0) > 0 ||
      (draft.abilityFamily === "ranged" &&
        ((draft.rangedWeapon ?? "arcane-bolt") !== "arcane-bolt" ||
          (draft.rangedImpactStatuses?.length ?? 0) > 0 ||
          (draft.projectileBehaviorKeys?.length ?? 0) > 0)) ||
      (draft.abilityFamily === "melee" &&
        ((draft.meleeBehaviorKeys?.length ?? 0) > 0 ||
          (draft.meleeImpactStatuses?.length ?? 0) > 0)) ||
      (draft.abilityFamily === "burst-zone" &&
        (draft.areaImpactStatuses?.length ?? 0) > 0));
  const powerRecipe = usesPowerLabSpine
    ? draftToPowerRecipe(draft, `sandbox-ab-${idSuffix}`)
    : undefined;

  return {
    color,
    cooldownSeconds: Math.max(0.25, draft.abilityCooldown),
    description,
    effect,
    id: `sandbox-ab-${idSuffix}`,
    manaCost: Math.max(0, draft.abilityManaCost),
    maxCharges:
      draft.abilityMaxCharges > 1 ? draft.abilityMaxCharges : undefined,
    name,
    powerRecipe,
  };
}

/**
 * Compiles the current `SandboxDraft` into a custom `ItemDefinition` plus its
 * attached `ItemPickupEffects` bundle (passives, triggers, loops, modifiers).
 */
export function buildCustomItemFromDraft(
  draft: SandboxDraft,
  idSuffix: string,
): { item: ItemDefinition; onPickup: ItemPickupEffects } {
  const passives = draft.itemPassiveIds.map((id) => PASSIVE_CATALOG[id]);
  const passiveTriggers = draft.itemTriggerIds.map(
    (id) => PASSIVE_TRIGGER_CATALOG[id],
  );
  const cooldownRefundRules = draft.itemCooldownLoopIds.map(
    (id) => COOLDOWN_LOOP_CATALOG[id],
  );
  const rangedModifiers: ProjectileModifier[] = draft.itemRangedKeys.map(
    (k) => RANGED_MODIFIER_PRESETS[k],
  );
  const meleeModifiers: MeleeModifier[] = draft.itemMeleeKeys.map(
    (k) => MELEE_MODIFIER_PRESETS[k],
  );
  const companionModifiers: CompanionModifier[] =
    draft.itemCompanionModKeys.map((k) => COMPANION_MODIFIER_PRESETS[k]);

  const tags: string[] = [];
  if (draft.itemAttackBonus > 0) tags.push(`+${draft.itemAttackBonus} ATK`);
  if (draft.itemHpBonus > 0) tags.push(`+${draft.itemHpBonus} HP`);
  if (draft.itemSpeedBonus > 0) tags.push(`+${draft.itemSpeedBonus} SPD`);
  for (const p of passives) tags.push(p.name);
  for (const t of passiveTriggers) tags.push(t.name);
  for (const c of cooldownRefundRules) tags.push(c.name);
  if (rangedModifiers.length > 0)
    tags.push(`Ranged ×${rangedModifiers.length}`);
  if (meleeModifiers.length > 0) tags.push(`Melee ×${meleeModifiers.length}`);
  if (draft.itemAuraIds.length > 0)
    tags.push(`Aura ×${draft.itemAuraIds.length}`);
  if (companionModifiers.length > 0) {
    tags.push(`Pack ×${companionModifiers.length}`);
  }

  const primaryTag = tags[0] ?? "Custom Relic";
  const color = draft.itemRarity === "relic" ? "#f59e0b" : "#38bdf8";

  const item: ItemDefinition = {
    attackBonus: Math.max(0, draft.itemAttackBonus),
    color,
    description: tags.length > 0 ? tags.join(" · ") : "Sandbox test relic.",
    flavor: "Forged in the Admin Sandbox tree.",
    id: `sandbox-item-${idSuffix}`,
    maxHealthBonus: Math.max(0, draft.itemHpBonus),
    moveSpeedBonus: Math.max(0, draft.itemSpeedBonus),
    name:
      passives[0]?.name ??
      passiveTriggers[0]?.name ??
      cooldownRefundRules[0]?.name ??
      "Sandbox Relic",
    rarity: draft.itemRarity,
    shortTag: primaryTag,
  };

  return {
    item,
    onPickup: {
      auraIds: draft.itemAuraIds.length > 0 ? draft.itemAuraIds : undefined,
      companionModifiers:
        companionModifiers.length > 0 ? companionModifiers : undefined,
      cooldownRefundRules:
        cooldownRefundRules.length > 0 ? cooldownRefundRules : undefined,
      meleeModifiers: meleeModifiers.length > 0 ? meleeModifiers : undefined,
      passives: passives.length > 0 ? passives : undefined,
      passiveTriggers: passiveTriggers.length > 0 ? passiveTriggers : undefined,
      rangedModifiers: rangedModifiers.length > 0 ? rangedModifiers : undefined,
    },
  };
}

/** Builds aura modifiers from the current draft sliders/toggles. */
export function buildAuraModifiersFromDraft(
  draft: SandboxDraft,
): AuraModifier[] {
  const mods: AuraModifier[] = [];
  if (draft.auraSizeMult !== 1) {
    mods.push({ kind: "size", multiplier: draft.auraSizeMult });
  }
  if (draft.auraTickSpeedMult !== 1) {
    mods.push({ kind: "tick-speed", multiplier: draft.auraTickSpeedMult });
  }
  if (draft.auraPotencyMult !== 1) {
    mods.push({ kind: "potency", multiplier: draft.auraPotencyMult });
  }
  if (draft.auraDurationMult !== 1) {
    mods.push({ kind: "duration", multiplier: draft.auraDurationMult });
  }
  if (draft.auraExtraStatus) {
    mods.push({
      effect: buildStatusPayload(draft.auraExtraStatus),
      kind: "status",
    });
  }
  return mods;
}

/** Builds a concise summary for the sticky bottom summon bar. */
export function getSandboxDraftSummary(
  draft: SandboxDraft,
): SandboxPreviewSummary {
  if (draft.root === "ability") {
    const ab = buildCustomAbilityFromDraft(draft, "preview");
    const tags = [`${ab.cooldownSeconds}s CD`, `${ab.manaCost} MP`];
    if (ab.maxCharges && ab.maxCharges > 1) tags.push(`${ab.maxCharges} chg`);
    return { color: ab.color, tags, title: ab.name };
  }
  if (draft.root === "item") {
    const { item } = buildCustomItemFromDraft(draft, "preview");
    return {
      color: item.color,
      tags: item.description.split(" · ").slice(0, 4),
      title: `Item · ${item.name}`,
    };
  }
  if (draft.root === "companion") {
    const comp = COMPANION_ARCHETYPES[draft.companionArchetypeId];
    const tags: string[] = [comp.combatRole];
    if (draft.companionModKeys.length > 0) {
      tags.push(`${draft.companionModKeys.length} mods`);
    }
    if (draft.companionStatuses.length > 0) {
      tags.push(draft.companionStatuses.join(", "));
    }
    if (draft.companionBuffKind) tags.push(`+${draft.companionBuffKind}`);
    return { color: comp.bodyColor, tags, title: `Companion · ${comp.name}` };
  }
  if (draft.root === "aura") {
    const aura = AURA_CATALOG[draft.auraId];
    const tags = [
      `size ${draft.auraSizeMult}×`,
      `tick ${draft.auraTickSpeedMult}×`,
    ];
    if (draft.auraExtraStatus) tags.push(draft.auraExtraStatus);
    return { color: aura.color, tags, title: `Aura · ${aura.name}` };
  }
  const label =
    draft.enemyKind === "meadow-boss"
      ? "Meadow Golem"
      : draft.enemyKind === "sprite"
        ? "Bramble Sprite"
        : "Ink Slime";
  const tags = [`×${draft.enemyCount}`];
  if (draft.enemyAlpha) tags.push("Alpha");
  return { color: "#dc2626", tags, title: `Enemy · ${label}` };
}

/** Only one launch pattern or strike pattern can survive composition. Orbit uses
 * its own radius, angular speed, hit cooldown and path instead of flight stats. */
export const flightGroups: readonly (readonly RangedPresetKey[])[] = [
  ["coneTriple", "ringBurst", "staggeredBurst"],
  ["boomerang", "recallBlade"],
  ["orbitGuard", "boomerang"],
  ["orbitGuard", "homing"],
  ["orbitGuard", "recallBlade"],
  ["orbitGuard", "fastBolt"],
  ["orbitGuard", "farRange"],
  ["orbitGuard", "pierceTwo"],
  ["orbitGuard", "chainLightning"],
  ["orbitGuard", "splitShards"],
];
export const strikeGroups: readonly (readonly MeleePresetKey[])[] = [
  ["crossSlash", "daggerFlurry", "ringWhirlwind"],
];

/** Return the first active blocker, never blocking removal of an existing selection. */
function blocker<T extends string>(
  keys: readonly T[],
  key: T,
  groups: readonly (readonly T[])[],
) {
  if (keys.includes(key)) return undefined;
  return keys.find((k) =>
    groups.some((group) => group.includes(key) && group.includes(k)),
  );
}

/** Toggle an available choice, retaining the original picks on an incompatible add. */
export function selectModifier<T extends string>(
  keys: readonly T[],
  key: T,
  groups: readonly (readonly T[])[],
  remove = true,
): T[] {
  if (blocker(keys, key, groups) || (!remove && keys.includes(key)))
    return [...keys];
  return toggleDraftKey(keys, key);
}

/** Derive locks for independent draft branches, including modifiers inherited
 * from gear, backed by the centralized `PowerNodeRegistry` validation engine. */
export function sandboxLocks(
  d: SandboxDraft,
  run: Pick<
    GameplayState,
    | "rangedModifiers"
    | "meleeModifiers"
    | "companions"
    | "auraModifiers"
    | "passives"
    | "passiveTriggers"
    | "cooldownRefundRules"
  >,
) {
  const registry = createDefaultPowerRegistry();
  const revalidation = revalidateDraftAgainstLoadout(
    d,
    run,
    draftToPowerRecipe,
    registry,
  );
  /** Resolve a shot choice against the local pattern and existing gear. */
  function ranged(key: RangedPresetKey, item = false, validate = false) {
    const keys = item ? d.itemRangedKeys : d.rangedKeys;
    if (!validate && keys.includes(key)) return;
    const conflict = blocker(keys, key, flightGroups);
    if (conflict) return `Remove ${RANGED_PRESET_LABELS[conflict].label} first`;
    const modToAdd = RANGED_MODIFIER_PRESETS[key];
    const kind = modToAdd.kind;
    const cappedStat = getCappedRangedStatByGear(run.rangedModifiers, modToAdd);
    if (cappedStat) return `Gear has capped ${cappedStat}`;
    for (const mod of run.rangedModifiers) {
      if (mod.kind === "orbit" && kind !== "multi-shot")
        return "Gear already uses Orbit";
      if (
        kind === "orbit" &&
        mod.kind !== "multi-shot" &&
        mod.kind !== "charge"
      )
        return `Gear uses ${mod.kind}`;
      if (kind === mod.kind && !["speed", "range", "pierce"].includes(kind))
        return `Gear already sets ${kind}`;
    }
    const probeRecipe = draftToPowerRecipe(
      {
        ...createDefaultSandboxDraft(),
        abilityFamily: "ranged",
        projectileBehaviorKeys: item
          ? []
          : [...(d.projectileBehaviorKeys ?? [])],
        rangedKeys: validate ? keys.filter((k) => k !== key) : [...keys],
        root: "ability",
      },
      "ranged-check",
    );
    const check = checkNodeCompatibility(
      probeRecipe,
      `ranged-preset:${key}`,
      run,
      registry,
    );
    if (!check.allowed) return check.reason;
  }
  /** Check extended projectile behavior compatibility without blocking removal. */
  function projectileBehavior(bKey: ExtendedProjectileBehaviorKind) {
    const existing = d.projectileBehaviorKeys ?? [];
    if (existing.includes(bKey)) return;
    const probeRecipe = draftToPowerRecipe(
      {
        ...createDefaultSandboxDraft(),
        abilityFamily: "ranged",
        projectileBehaviorKeys: [...existing],
        rangedKeys: [...d.rangedKeys],
        root: "ability",
      },
      "proj-behavior-check",
    );
    const check = checkNodeCompatibility(
      probeRecipe,
      `proj-behavior:${bKey}`,
      run,
      registry,
    );
    if (!check.allowed) return check.reason;
  }
  /** Check strike pattern and duplicate on-hit statuses in both directions. */
  function melee(key: MeleePresetKey, item = false, validate = false) {
    const keys = item ? d.itemMeleeKeys : d.meleeKeys;
    if (!validate && keys.includes(key)) return;
    const conflict = blocker(keys, key, strikeGroups);
    if (conflict) return `Remove ${MELEE_PRESET_LABELS[conflict].label} first`;
    const mod = MELEE_MODIFIER_PRESETS[key];
    const cappedStat = getCappedMeleeStatByGear(run.meleeModifiers, mod);
    if (cappedStat) return `Gear has capped ${cappedStat}`;
    if (
      mod.kind === "multi-strike" &&
      run.meleeModifiers.some((m) => m.kind === "multi-strike")
    )
      return "Gear already sets a strike pattern";
    if (mod.kind === "status") {
      if (!item && mod.effect.kind === d.sharedStatus)
        return `Remove extra ${d.sharedStatus} first`;
      if (
        run.meleeModifiers.some(
          (m) => m.kind === "status" && covers(m.effect, mod.effect),
        )
      )
        return `Gear already applies ${mod.effect.kind}`;
    }
    const probeRecipe = draftToPowerRecipe(
      {
        ...createDefaultSandboxDraft(),
        abilityFamily: "melee",
        meleeBehaviorKeys: item ? [] : [...(d.meleeBehaviorKeys ?? [])],
        meleeKeys: validate ? keys.filter((k) => k !== key) : [...keys],
        root: "ability",
      },
      "melee-check",
    );
    const check = checkNodeCompatibility(
      probeRecipe,
      `melee-preset:${key}`,
      run,
      registry,
    );
    if (!check.allowed) return check.reason;
  }
  /** Check extended melee behavior compatibility without blocking removal. */
  function meleeBehavior(bKey: ExtendedMeleeBehaviorKind) {
    const existing = d.meleeBehaviorKeys ?? [];
    if (existing.includes(bKey)) return;
    const probeRecipe = draftToPowerRecipe(
      {
        ...createDefaultSandboxDraft(),
        abilityFamily: "melee",
        meleeBehaviorKeys: [...existing],
        meleeKeys: [...d.meleeKeys],
        root: "ability",
      },
      "melee-behavior-check",
    );
    const check = checkNodeCompatibility(
      probeRecipe,
      `melee-behavior:${bKey}`,
      run,
      registry,
    );
    if (!check.allowed) return check.reason;
  }
  /** Status merging takes the maximum of each field rather than summing stacks. */
  function covers(
    existing: ReturnType<typeof buildStatusPayload>,
    extra: ReturnType<typeof buildStatusPayload>,
  ) {
    return (
      existing.kind === extra.kind &&
      existing.durationSeconds >= extra.durationSeconds &&
      existing.magnitude >= extra.magnitude
    );
  }
  /** Identify an equivalent or stronger on-hit effect from the selected strike or gear. */
  function status(st: MeleeStatusEffectId, validate = false) {
    if (!validate && st === d.sharedStatus) return;
    for (const key of d.meleeKeys) {
      const m = MELEE_MODIFIER_PRESETS[key];
      if (m.kind === "status" && m.effect.kind === st)
        return `Already in ${MELEE_PRESET_LABELS[key].label}`;
    }
    if (
      run.meleeModifiers.some(
        (m) => m.kind === "status" && covers(m.effect, buildStatusPayload(st)),
      )
    )
      return `Gear already applies ${st}`;
  }
  const role = COMPANION_ARCHETYPES[d.companionArchetypeId].combatRole;
  const hasRanged =
    role === "ranged" || run.companions.some((c) => c.combatRole === "ranged");
  /** Only enable pack effects with a recipient in the resulting party. */
  function pack(key: CompanionModPresetKey) {
    if (d.companionModKeys.includes(key)) return;
    if (key === "rangedMultiShot" && !hasRanged)
      return "Choose a ranged ally first";
    if (key === "venomFangs") {
      if (d.companionStatuses.includes("bleed"))
        return "Remove extra bleed first";
    }
  }
  /** Both melee and ranged companion attacks carry ongoing status payloads. */
  function packStatus(st: MeleeStatusEffectId) {
    if (d.companionStatuses.includes(st)) return;
    if (st === "bleed" && d.companionModKeys.includes("venomFangs"))
      return "Already in Venom Fangs";
  }
  /** Prevent changing the summon into a role that cannot use the selected upgrades. */
  function ally(id: CompanionArchetypeId) {
    if (id === d.companionArchetypeId) return;
    const next = COMPANION_ARCHETYPES[id].combatRole;
    if (
      next === "melee" &&
      d.companionModKeys.includes("rangedMultiShot") &&
      !run.companions.some((c) => c.combatRole === "ranged")
    )
      return "Remove Cone ×3 first";
  }
  /** Extra aura payloads persist globally. Only block ones already covered by a global modifier. */
  function auraStatus(st: MeleeStatusEffectId, validate = false) {
    if (!validate && st === d.auraExtraStatus) return;
    if (
      run.auraModifiers.some(
        (m) => m.kind === "status" && covers(m.effect, buildStatusPayload(st)),
      )
    )
      return `Auras already apply ${st}`;
  }
  /** The run deduplicates these three item properties by id. */
  function unique(
    field: "itemPassiveIds" | "itemTriggerIds" | "itemCooldownLoopIds",
    id: string,
    validate = false,
  ) {
    if (!validate && d[field].some((key) => key === id)) return;
    const entries = {
      itemCooldownLoopIds: run.cooldownRefundRules,
      itemPassiveIds: run.passives,
      itemTriggerIds: run.passiveTriggers,
    };
    const match = entries[field].find((entry) => entry.id === id);
    if (match) return `${match.name} is already active`;
  }
  /** Search shortcuts must respect the same constraints as direct selection. */
  function search(entry: SandboxSearchEntry) {
    const patch = entry.patch;
    if (patch?.rangedKeys?.[0]) return ranged(patch.rangedKeys[0]);
    if (patch?.meleeKeys?.[0]) return melee(patch.meleeKeys[0]);
    if (
      d.root === "ability" &&
      d.abilityFamily === "ranged" &&
      patch?.projectileBehaviorKeys?.[0]
    ) {
      return projectileBehavior(patch.projectileBehaviorKeys[0]);
    }
    if (
      d.root === "ability" &&
      d.abilityFamily === "melee" &&
      patch?.meleeBehaviorKeys?.[0]
    ) {
      return meleeBehavior(patch.meleeBehaviorKeys[0]);
    }
    for (const field of [
      "itemPassiveIds",
      "itemTriggerIds",
      "itemCooldownLoopIds",
    ] as const) {
      const id = patch?.[field]?.[0];
      if (id) return unique(field, id);
    }
    if (patch?.companionArchetypeId) return ally(patch.companionArchetypeId);
    if (
      entry.featureId &&
      d.root === "ability" &&
      (!entry.family || entry.family === d.abilityFamily)
    ) {
      const check = checkNodeCompatibility(
        draftToPowerRecipe(d, "search-check"),
        entry.featureId,
        run,
        registry,
      );
      if (!check.allowed) return check.reason;
    }
  }
  /** Gear can change while another branch has a saved draft. Keep selections removable. */
  function action() {
    const item = d.root === "item";
    if (d.root === "aura" && d.auraExtraStatus)
      return auraStatus(d.auraExtraStatus, true);
    if (!item && d.root !== "ability") return;
    if (
      !item &&
      d.abilityFamily === "construct" &&
      d.constructEntityKeys.length === 0
    ) {
      return "Choose at least one construct entity";
    }
    if (
      !item &&
      d.abilityFamily === "movement" &&
      d.movementMechanicKeys.length > 1
    ) {
      return "Only one movement mechanic can be equipped at a time";
    }
    if (!item && d.abilityFamily === "melee" && d.sharedStatus) {
      const reason = status(d.sharedStatus, true);
      if (reason) return reason;
    }
    if (item)
      for (const field of [
        "itemPassiveIds",
        "itemTriggerIds",
        "itemCooldownLoopIds",
      ] as const)
        for (const id of d[field]) {
          const reason = unique(field, id, true);
          if (reason) return reason;
        }
    if (item || d.abilityFamily === "ranged")
      for (const key of item ? d.itemRangedKeys : d.rangedKeys) {
        const reason = ranged(key, item, true);
        if (reason) return `${RANGED_PRESET_LABELS[key].label}: ${reason}`;
      }
    if (item || d.abilityFamily === "melee")
      for (const key of item ? d.itemMeleeKeys : d.meleeKeys) {
        const reason = melee(key, item, true);
        if (reason) return `${MELEE_PRESET_LABELS[key].label}: ${reason}`;
      }
    if (!item && revalidation.report.blockingDiagnostics.length > 0) {
      return revalidation.report.blockingDiagnostics[0]?.message;
    }
  }
  const diagnostics =
    d.root === "ability"
      ? validateEffectivePowerRecipe(
          draftToPowerRecipe(d, "diagnostics"),
          run,
          {
            entryPath: "ui",
            registry,
          },
        ).diagnostics
      : [];
  return {
    action: action(),
    ally,
    auraStatus,
    diagnostics,
    melee,
    meleeBehavior,
    pack,
    packStatus,
    projectileBehavior,
    ranged,
    revalidation,
    search,
    status,
    unique,
  };
}

/**
 * Reconstructs a `SandboxDraft` from an equipped `ActiveAbilityDefinition` so
 * players can click any equipped hotbar slot (`LMB`, `RMB`, `Q`, `E`), tweak
 * it in the Power Lab, and save/overwrite it back to that slot.
 *
 * Uses `powerRecipeToDraft` when `ability.powerRecipe` is present for lossless
 * round-trips (Combo Weapons, Beams, extended behaviors/statuses, etc.), and
 * falls back cleanly to mapping legacy `ability.effect` payloads otherwise.
 * @param ability - Equipped ability to load into the builder
 * @param baseDraft - Clean fallback draft template
 * @returns Hydrated `SandboxDraft` matching the equipped ability
 */
export function abilityToSandboxDraft(
  ability: ActiveAbilityDefinition,
  baseDraft: SandboxDraft = createDefaultSandboxDraft(),
): SandboxDraft {
  if (ability.powerRecipe) {
    return powerRecipeToDraft(ability.powerRecipe, baseDraft);
  }

  const next: SandboxDraft = {
    ...baseDraft,
    abilityCooldown: Math.max(0.25, ability.cooldownSeconds),
    abilityManaCost: Math.max(0, ability.manaCost),
    abilityMaxCharges: Math.max(1, ability.maxCharges ?? 1),
    root: "ability",
  };

  const effect = ability.effect;
  switch (effect.kind) {
    case "melee-cast": {
      next.abilityFamily = "melee";
      next.meleeKeys = [];
      next.meleeImpactStatuses = [];
      next.sharedStatus = null;
      for (const mod of effect.modifiers) {
        if (mod.kind === "weapon") {
          next.meleeWeapon = mod.weaponKind;
        } else if (mod.kind === "status") {
          next.meleeImpactStatuses.push(mod.effect.kind);
        } else {
          const presetKey = (
            Object.keys(MELEE_MODIFIER_PRESETS) as MeleePresetKey[]
          ).find((k) => {
            const preset = MELEE_MODIFIER_PRESETS[k];
            return (
              preset.kind === mod.kind &&
              JSON.stringify(preset) === JSON.stringify(mod)
            );
          });
          if (presetKey && !next.meleeKeys.includes(presetKey)) {
            next.meleeKeys.push(presetKey);
          }
        }
      }
      break;
    }
    case "ranged-cast": {
      next.abilityFamily = "ranged";
      next.rangedKeys = [];
      next.rangedImpactStatuses = [];
      for (const mod of effect.modifiers) {
        if (mod.kind === "weapon") {
          next.rangedWeapon = mod.weaponKind;
        } else if (mod.kind === "status") {
          next.rangedImpactStatuses.push(mod.effect.kind);
        } else {
          const presetKey = (
            Object.keys(RANGED_MODIFIER_PRESETS) as RangedPresetKey[]
          ).find((k) => {
            const preset = RANGED_MODIFIER_PRESETS[k];
            return (
              preset.kind === mod.kind &&
              JSON.stringify(preset) === JSON.stringify(mod)
            );
          });
          if (presetKey && !next.rangedKeys.includes(presetKey)) {
            next.rangedKeys.push(presetKey);
          }
        }
      }
      break;
    }
    case "aoe-burst":
      next.abilityFamily = "burst-zone";
      next.burstZoneMode = "aoe-burst";
      next.burstRadius = effect.radius;
      if (effect.statusEffect) {
        next.areaImpactStatuses = [effect.statusEffect.kind];
      }
      break;
    case "lightning-zap":
      next.abilityFamily = "burst-zone";
      next.burstZoneMode = "lightning-zap";
      next.burstRadius = effect.radius;
      if (effect.statusEffect) {
        next.areaImpactStatuses = [effect.statusEffect.kind];
      }
      break;
    case "ground-zone":
      next.abilityFamily = "burst-zone";
      next.burstZoneMode = "ground-zone";
      next.groundZoneKind = effect.zoneKind;
      next.burstRadius = effect.radius;
      if (effect.statusEffect) {
        next.areaImpactStatuses = [effect.statusEffect.kind];
      }
      break;
    case "apply-mark":
      next.abilityFamily = "burst-zone";
      next.burstZoneMode = "apply-mark";
      next.markKind = effect.mark.kind;
      next.burstRadius = effect.radius;
      break;
    case "detonate-marks":
      next.abilityFamily = "burst-zone";
      next.burstZoneMode = "detonate-marks";
      next.burstRadius = effect.radius;
      break;
    case "barrier":
      next.abilityFamily = "defense";
      next.defenseMode = "barrier";
      break;
    case "heal":
      next.abilityFamily = "defense";
      next.defenseMode = "heal";
      break;
    case "fortify":
      next.abilityFamily = "defense";
      next.defenseMode = "fortify";
      break;
    case "reflect-ward":
      next.abilityFamily = "defense";
      next.defenseMode = "reflect-ward";
      break;
    case "parry-stance":
      next.abilityFamily = "defense";
      next.defenseMode = "parry-stance";
      break;
    case "activate-aura":
      next.abilityFamily = "aura-cast";
      next.auraId = effect.auraId;
      break;
    case "summon-companion":
      next.abilityFamily = "companion-skill";
      next.companionSkillMode = "summon";
      next.summonId = effect.archetypeId;
      break;
    case "buff-companions":
      next.abilityFamily = "companion-skill";
      next.companionSkillMode = "buff";
      if (
        effect.buff.kind === "frenzy" ||
        effect.buff.kind === "haste" ||
        effect.buff.kind === "shield"
      ) {
        next.companionBuffKind = effect.buff.kind;
      }
      break;
  }

  return next;
}
