import { getEnemyVisualPaths } from "../../data/enemyVisualSet";
import { getHeroPortraitForEvolution } from "../../data/heroVisualSet";
import {
  type AffinityPath,
  ENEMY_ARCHETYPES,
  REGION_CONSTRUCT_BOSS_SPAWNS,
  REGION_CONSTRUCT_ENEMY_SPAWNS,
  REGION_ENEMY_SPAWNS,
  REGION_ITEMS,
} from "../../data/regionContent";
import { getWeaponIconSrc } from "../../data/weaponVisualSet";
import {
  ENEMY_MOVEMENT_CATALOG,
  ENEMY_STARTER_PRESETS,
} from "../enemyLab/catalog";
import {
  EVOLUTION_BRANCH_FORMS,
  EVOLUTION_BRANCH_ORDER,
  EVOLUTION_CLASS_CATALOG,
  EVOLUTION_TIER3_BY_PARENT,
  type EvolutionTier2FormId,
  type EvolutionTierSpec,
} from "../evolutions";
import { ELEMENTAL_REACTIONS } from "../statusReactions";
import {
  WEAPON_BASE_LIST,
  WEAPON_FAMILY_META,
  WEAPON_GEM_LIST,
  WEAPON_GEM_RARITY_COLORS,
} from "../weaponGems/catalog";
import type {
  WeaponBaseFamily,
  WeaponGemDefinition,
  WeaponGemRarity,
} from "../weaponGems/types";
import { dealWildsEnemies } from "../wildsRun";
import { getTowerFloorForX } from "../worldMap";
import type {
  CompendiumCatalogEntry,
  CompendiumCategory,
  CompendiumEnemyTier,
  CompendiumFloorKey,
} from "./types";

const AFFINITY_LABELS: Record<AffinityPath, string> = {
  ember: "Ember",
  frost: "Frost",
  verdant: "Earth",
};

const RARITY_ORDER: Record<WeaponGemRarity, number> = {
  common: 0,
  epic: 3,
  rare: 2,
  relic: 4,
  uncommon: 1,
};

const RARITY_LABELS: Record<WeaponGemRarity, string> = {
  common: "Common",
  epic: "Epic",
  rare: "Rare",
  relic: "Relic",
  uncommon: "Uncommon",
};

const FAMILY_ORDER: Record<WeaponBaseFamily | "universal", number> = {
  beam: 2,
  melee: 0,
  ranged: 1,
  universal: 3,
};

const FLOOR_META: Record<
  CompendiumFloorKey,
  { accentBg: string; accentColor: string; label: string }
> = {
  "floor-1": {
    accentBg: "#dcfce7",
    accentColor: "#15803d",
    label: "Floor 1 · Mossroot Hollow",
  },
  "floor-2": {
    accentBg: "#e0f2fe",
    accentColor: "#0284c7",
    label: "Floor 2 · Frostspire Reach",
  },
  "floor-3": {
    accentBg: "#ffedd5",
    accentColor: "#ea580c",
    label: "Floor 3 · Ember Caldera",
  },
  "floor-4": {
    accentBg: "#f3e8ff",
    accentColor: "#7e22ce",
    label: "Floor 4 · Astral Threshold",
  },
};

/**
 * Converts a display name into a stable kebab-case slug.
 * @param name - Raw entity display name
 * @returns Normalized slug
 */
export function slugifyCompendiumName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Canonical Compendium entry ID for a base weapon.
 * @param baseId - Weapon base ID (e.g. `"melee:punch"`)
 * @returns Compendium entry ID
 */
export function getWeaponCompendiumId(baseId: string): string {
  return `weapon:${baseId}`;
}

/**
 * Canonical Compendium entry ID for a weapon gem.
 * @param gemId - Weapon gem ID
 * @returns Compendium entry ID
 */
export function getGemCompendiumId(gemId: string): string {
  return `gem:${gemId}`;
}

/**
 * Canonical Compendium entry ID for a Tier-1 evolution (`ember` / `frost` / `verdant`).
 * @param affinity - Elemental path
 * @returns Compendium entry ID
 */
export function getTier1EvolutionCompendiumId(affinity: AffinityPath): string {
  return `evo:${affinity}`;
}

/**
 * Canonical Compendium entry ID for a Tier-2 or Tier-3 branching evolution form.
 * @param formId - Branching form ID (e.g. `"ember-titan"`)
 * @returns Compendium entry ID
 */
export function getBranchEvolutionCompendiumId(formId: string): string {
  return `evo:${formId}`;
}

/**
 * Canonical Compendium entry ID for an enemy or boss by canonical display name.
 * @param enemyName - Enemy or boss display name
 * @param isBoss - Whether the enemy is a Tower Boss
 * @returns Compendium entry ID
 */
export function getEnemyCompendiumId(
  enemyName: string,
  isBoss = false,
): string {
  const prefix = isBoss ? "boss" : "enemy";
  return `${prefix}:${slugifyCompendiumName(enemyName)}`;
}

/**
 * Canonical Compendium entry ID for a Tower relic.
 * @param relicId - Relic ID from `REGION_ITEMS`
 * @returns Compendium entry ID
 */
export function getRelicCompendiumId(relicId: string): string {
  return `relic:${relicId}`;
}

/** Resolve gem family for the field guide. */
function resolveGemFamily(
  gem: WeaponGemDefinition,
): WeaponBaseFamily | "universal" {
  if (gem.compatibleFamilies.length === 1) {
    return gem.compatibleFamilies[0] ?? "universal";
  }
  return "universal";
}

/** Build gem reaction hint for the field guide. */
function buildGemReactionHint(gem: WeaponGemDefinition): string | undefined {
  if (gem.kind !== "status") return undefined;
  return (
    ELEMENTAL_REACTIONS.filter(
      (r) => r.primary === gem.key || r.secondary === gem.key,
    )
      .map((r) => {
        const partner = r.primary === gem.key ? r.secondary : r.primary;
        return `+ ${partner.replaceAll("-", " ")} → ${r.label}: ${r.effectSummary}.`;
      })
      .join("\n") || undefined
  );
}

/** Format evolution stat summary for the field guide. */
function formatEvolutionStatSummary(spec: EvolutionTierSpec): string[] {
  const chips: string[] = [];
  const atkPct = Math.round((spec.baseAttackMult - 1) * 100);
  if (atkPct !== 0) chips.push(`${atkPct > 0 ? "+" : ""}${atkPct}% Attack`);
  if (spec.maxHealthBonus > 0) chips.push(`+${spec.maxHealthBonus} Max HP`);
  if (spec.defenseBonus > 0) chips.push(`+${spec.defenseBonus} Defense`);
  if (spec.moveSpeedBonus !== 0) {
    const pct = Math.round(spec.moveSpeedBonus * 100);
    chips.push(`${pct > 0 ? "+" : ""}${pct}% Speed`);
  }
  if (spec.burnRatio > 0) {
    chips.push(`Burn ${Math.round(spec.burnRatio * 100)}%`);
  }
  if (spec.frostRatio > 0) {
    chips.push(`Frost +${Math.round(spec.frostRatio * 100)}%`);
  }
  if (spec.leechRatio > 0) {
    chips.push(`Leech ${Math.round(spec.leechRatio * 100)}%`);
  }
  return chips;
}

/** Infer floor key for x for the field guide. */
function inferFloorKeyForX(x: number): CompendiumFloorKey {
  const floor = getTowerFloorForX(x).floorNumber;
  if (floor === 1) return "floor-1";
  if (floor === 2) return "floor-2";
  if (floor === 3) return "floor-3";
  return "floor-4";
}

/** Infer enemy role label for the field guide. */
function inferEnemyRoleLabel(
  name: string,
  tier: CompendiumEnemyTier,
  packRole?: string,
): string {
  if (tier === "boss") return "Tower Floor Boss";
  if (tier === "alpha") return "Alpha Relic Guardian";
  const lower = name.toLowerCase();
  if (lower.includes("burrower")) return "Subterranean Ambusher";
  if (lower.includes("mimic")) return "Disguised Chest Lurker";
  if (
    lower.includes("prism") ||
    lower.includes("spire") ||
    lower.includes("conduit")
  ) {
    return "Arcane Construct";
  }
  if (lower.includes("skirmisher") || lower.includes("wing")) {
    return "Ranged Flanker";
  }
  if (lower.includes("caller")) return "Pack Summoner";
  if (lower.includes("shell")) return "Armored Charger";
  if (lower.includes("hopper") || lower.includes("impling")) {
    return "Volatile Striker";
  }
  if (lower.includes("slime")) return "Swarm Frontliner";
  if (packRole === "flanker") return "Mobile Flanker";
  if (packRole === "leader") return "Pack Leader";
  return "Tower Denizen";
}

/** Specific tells and earned counterplay for encounters with custom attack cycles. */
const FIELD_NOTES: Record<string, [string, string]> = {
  "Astral Archon": [
    "The last guardian of the Tower has more than one life.",
    "Keep mana in reserve when its first health bar runs out. The fight is not over.",
  ],
  "Bramble Sprite": [
    "A thorn lunge follows its ranged attacks. Watch for roots at your feet.",
    "Keep moving through the snare warning and save your dodge for the lunge.",
  ],
  "Cinder Wyrm": [
    "The guardian of the caldera turns open ground into a dangerous place to linger.",
    "Move along the edge of each warning zone to preserve a clear route back.",
  ],
  "Fire Elemental": [
    "A charging guardian that breaks the ground with magma slams.",
    "Step off the fissure line before attacking. Leave a clear lane to dodge its charge.",
  ],
  "Frostbound Monolith": [
    "A guardian of the frozen heights. Its attack pattern changes as its health falls.",
    "Fight near the middle so the arena wall never cuts off your escape.",
  ],
  "Hoarfrost Warden": [
    "A sweeping cleave punishes anyone who follows too closely after an ice charge.",
    "Cross the charge path at a right angle, then wait outside the cleave.",
  ],
  "Moss Slime": [
    "A lone slime looks harmless. Its neighbors close in as soon as the pack stirs.",
    "Pull the pack into a narrow line so one swing catches several slimes.",
  ],
  "Mossroot Golem": [
    "A stone guardian with enough reach to close the arena in a leap.",
    "Wait for the landing mark to settle before dodging out of it.",
  ],
  Phoenix: [
    "Feathers fan out before the bird plunges back to earth.",
    "Slip between the feathers at range. Dodge across the expanding ring, not along it.",
  ],
};

/** Build weapon entries for the field guide. */
function buildWeaponEntries(): CompendiumCatalogEntry[] {
  const sorted = [...WEAPON_BASE_LIST].sort((a, b) => {
    const famDiff = FAMILY_ORDER[a.family] - FAMILY_ORDER[b.family];
    if (famDiff !== 0) return famDiff;
    const rarDiff = RARITY_ORDER[a.rarity] - RARITY_ORDER[b.rarity];
    if (rarDiff !== 0) return rarDiff;
    return a.name.localeCompare(b.name);
  });

  return sorted.map((w) => {
    const familyMeta = WEAPON_FAMILY_META[w.family];
    const rarityLabel = RARITY_LABELS[w.rarity];
    return {
      accentBg: familyMeta.accentBg,
      accentColor: w.color || familyMeta.color,
      category: "weapons",
      description: w.description,
      filterGroup: w.family,
      id: getWeaponCompendiumId(w.id),
      imageUrl: getWeaponIconSrc(w.weaponKey),
      mysteryHint: `An undiscovered ${rarityLabel} ${familyMeta.label} weapon. Search Tower pedestals, defeat Floor Bosses, or forge it with Bram in Haven Town.`,
      name: w.name,
      seenHint: `Spotted in the wilds! Pick up this ${familyMeta.label.toLowerCase()} weapon or forge it in Haven Town to record its full entry.`,
      subtitle: `${rarityLabel} · ${familyMeta.label}`,
      weapon: {
        baseCooldown: w.baseCooldown,
        baseId: w.id,
        baseManaCost: w.baseManaCost,
        family: w.family,
        familyLabel: familyMeta.label,
        rarity: w.rarity,
        tagline: w.tagline,
      },
    };
  });
}

/** Build gem entries for the field guide. */
function buildGemEntries(): CompendiumCatalogEntry[] {
  const sorted = [...WEAPON_GEM_LIST].sort((a, b) => {
    const famA = resolveGemFamily(a);
    const famB = resolveGemFamily(b);
    const famDiff = FAMILY_ORDER[famA] - FAMILY_ORDER[famB];
    if (famDiff !== 0) return famDiff;
    const rarDiff = RARITY_ORDER[a.rarity] - RARITY_ORDER[b.rarity];
    if (rarDiff !== 0) return rarDiff;
    return a.name.localeCompare(b.name);
  });

  return sorted.map((g) => {
    const family = resolveGemFamily(g);
    const familyLabel =
      family === "universal" ? "Universal" : WEAPON_FAMILY_META[family].label;
    const rarityLabel = RARITY_LABELS[g.rarity];
    const accentBg =
      family === "universal" ? "#fef3c7" : WEAPON_FAMILY_META[family].accentBg;
    return {
      accentBg,
      accentColor: g.color || WEAPON_GEM_RARITY_COLORS[g.rarity],
      category: "gems",
      description: g.description,
      filterGroup: family,
      gem: {
        compatibleFamilies: g.compatibleFamilies,
        cut: g.cut,
        family,
        gemId: g.id,
        rarity: g.rarity,
        reactionHint: buildGemReactionHint(g),
        tagline: g.tagline,
      },
      id: getGemCompendiumId(g.id),
      mysteryHint: `An undiscovered ${rarityLabel} ${familyLabel} Gem. Look for glowing gem plinths in the Tower, defeat bosses, or craft with Lyra in Haven Town.`,
      name: g.name,
      seenHint: `Glimpsed on a plinth! Collect or socket this ${familyLabel.toLowerCase()} gem to record its full properties.`,
      subtitle: `${rarityLabel} · ${familyLabel} Gem`,
    };
  });
}

/** Build evolution entries for the field guide. */
function buildEvolutionEntries(): CompendiumCatalogEntry[] {
  const entries: CompendiumCatalogEntry[] = [];
  const affinities: readonly AffinityPath[] = ["ember", "frost", "verdant"];

  for (const affinity of affinities) {
    const affLabel = AFFINITY_LABELS[affinity];
    const tier1 = EVOLUTION_CLASS_CATALOG[affinity][1];
    const tier2Ids = EVOLUTION_BRANCH_ORDER[affinity][2];
    const tier1Id = getTier1EvolutionCompendiumId(affinity);

    entries.push({
      accentBg: tier1.accentBg,
      accentColor: tier1.color,
      category: "evolutions",
      description: tier1.mechanicalNote,
      evolution: {
        affinity,
        childIds: tier2Ids.map(getBranchEvolutionCompendiumId),
        classAbilityCombo: tier1.classAbility.combo,
        classAbilityDescription: tier1.classAbility.description,
        classAbilityIconUrl: tier1.classAbility.iconUrl,
        classAbilityName: tier1.classAbility.name,
        mechanicalNote: tier1.mechanicalNote,
        movementCombo: tier1.movementAbility?.combo,
        movementDescription: tier1.movementAbility?.description,
        movementMechanic: tier1.movementAbility?.mechanic,
        movementName: tier1.movementAbility?.name,
        parentId: null,
        perks: tier1.perks ?? [],
        statSummary: formatEvolutionStatSummary(tier1),
        tagline: tier1.tagline,
        tier: 1,
        unlockLevel: 10,
      },
      filterGroup: affinity,
      id: tier1Id,
      imageUrl: getHeroPortraitForEvolution(affinity),
      mysteryHint: `A Tier 1 ${affLabel} Evolution unlocked at Level 10 inside the Tower.`,
      name: tier1.name,
      seenHint: `Glimpsed at Level 10! Choose the ${affLabel} path to record this form and unlock its 3 specializations.`,
      subtitle: `Lv. 10 · ${affLabel} Path`,
    });

    for (const t2FormId of tier2Ids) {
      const t2Spec = EVOLUTION_BRANCH_FORMS[t2FormId];
      if (!t2Spec) continue;
      const t3Children =
        EVOLUTION_TIER3_BY_PARENT[t2FormId as EvolutionTier2FormId] ?? [];
      const t2CompId = getBranchEvolutionCompendiumId(t2FormId);

      entries.push({
        accentBg: t2Spec.accentBg,
        accentColor: t2Spec.color,
        category: "evolutions",
        description: t2Spec.mechanicalNote,
        evolution: {
          affinity,
          archetypeLabel: t2Spec.archetypeLabel,
          childIds: t3Children.map(getBranchEvolutionCompendiumId),
          classAbilityCombo: t2Spec.classAbility.combo,
          classAbilityDescription: t2Spec.classAbility.description,
          classAbilityIconUrl: t2Spec.classAbility.iconUrl,
          classAbilityName: t2Spec.classAbility.name,
          formId: t2FormId,
          mechanicalNote: t2Spec.mechanicalNote,
          movementCombo: t2Spec.movementAbility?.combo,
          movementDescription: t2Spec.movementAbility?.description,
          movementMechanic: t2Spec.movementAbility?.mechanic,
          movementName: t2Spec.movementAbility?.name,
          parentId: tier1Id,
          perks: t2Spec.perks ?? [],
          statSummary: formatEvolutionStatSummary(t2Spec),
          tagline: t2Spec.tagline,
          tier: 2,
          unlockLevel: 20,
        },
        filterGroup: affinity,
        id: t2CompId,
        imageUrl: getHeroPortraitForEvolution(affinity, t2FormId),
        mysteryHint: `A Tier 2 ${affLabel} Specialization branching from the Lv. 10 ${affLabel} form. Reach Level 20 on the ${affLabel} path.`,
        name: t2Spec.name,
        seenHint: `Offered as a Level 20 specialization! Evolve into this ${affLabel} form to record its full moveset and reveal its 3 Apex branches.`,
        subtitle: `Lv. 20 · ${affLabel} ${t2Spec.archetypeLabel}`,
      });

      for (const t3FormId of t3Children) {
        const t3Spec = EVOLUTION_BRANCH_FORMS[t3FormId];
        if (!t3Spec) continue;
        entries.push({
          accentBg: t3Spec.accentBg,
          accentColor: t3Spec.color,
          category: "evolutions",
          description: t3Spec.mechanicalNote,
          evolution: {
            affinity,
            archetypeLabel: t3Spec.archetypeLabel,
            childIds: [],
            classAbilityCombo: t3Spec.classAbility.combo,
            classAbilityDescription: t3Spec.classAbility.description,
            classAbilityIconUrl: t3Spec.classAbility.iconUrl,
            classAbilityName: t3Spec.classAbility.name,
            formId: t3FormId,
            mechanicalNote: t3Spec.mechanicalNote,
            movementCombo: t3Spec.movementAbility?.combo,
            movementDescription: t3Spec.movementAbility?.description,
            movementMechanic: t3Spec.movementAbility?.mechanic,
            movementName: t3Spec.movementAbility?.name,
            parentId: t2CompId,
            perks: t3Spec.perks ?? [],
            statSummary: formatEvolutionStatSummary(t3Spec),
            tagline: t3Spec.tagline,
            tier: 3,
            unlockLevel: 30,
          },
          filterGroup: affinity,
          id: getBranchEvolutionCompendiumId(t3FormId),
          imageUrl: getHeroPortraitForEvolution(affinity, t3FormId),
          mysteryHint: `A Tier 3 ${affLabel} Apex form unlocked at Level 30 from one of the Lv. 20 ${affLabel} specializations.`,
          name: t3Spec.name,
          seenHint: `Glimpsed at the Level 30 Apex Awakening! Claim this pinnacle ${affLabel} form to record its mastery.`,
          subtitle: `Lv. 30 · ${affLabel} Apex (${t3Spec.archetypeLabel})`,
        });
      }
    }
  }

  return entries;
}

/** Build enemy entries for the field guide directly from live world spawns and seeded variants. */
function buildEnemyEntries(): CompendiumCatalogEntry[] {
  const byId = new Map<string, CompendiumCatalogEntry>();

  for (const spawn of REGION_ENEMY_SPAWNS) {
    const arch = ENEMY_ARCHETYPES[spawn.kind];
    if (!arch) continue;
    const id = getEnemyCompendiumId(arch.name, false);
    if (byId.has(id)) continue;
    const floorKey = inferFloorKeyForX(spawn.point.x);
    const floorMeta = FLOOR_META[floorKey];
    const enemyTier: CompendiumEnemyTier = spawn.isAlpha ? "alpha" : "regular";
    const visualKey =
      spawn.visualSetKey ?? (spawn.kind === "slime" ? "moss-slime" : undefined);
    const portrait = visualKey
      ? getEnemyVisualPaths(visualKey)?.portrait
      : undefined;
    const roleLabel = inferEnemyRoleLabel(arch.name, enemyTier, spawn.packRole);

    byId.set(id, {
      accentBg: floorMeta.accentBg,
      accentColor: floorMeta.accentColor,
      category: "enemies",
      description:
        spawn.compendiumNote ?? FIELD_NOTES[arch.name]?.[0] ?? roleLabel,
      enemy: {
        enemyTier,
        floorKey,
        floorLabel: floorMeta.label,
        masteryThreshold: enemyTier === "regular" ? 5 : 2,
        roleLabel,
        veteranNote:
          spawn.compendiumCounterplay ??
          FIELD_NOTES[arch.name]?.[1] ??
          roleLabel,
      },
      filterGroup: floorKey,
      id,
      imageUrl: portrait,
      mysteryHint:
        enemyTier === "alpha"
          ? `An uncharted Alpha Relic Guardian patrolling ${floorMeta.label.split(" · ")[0]}.`
          : `An uncharted creature roaming ${floorMeta.label.split(" · ")[0]}.`,
      name: arch.name,
      seenHint: `Encountered in ${floorMeta.label}! Defeat this foe in combat to record its full bestiary entry.`,
      subtitle: `${roleLabel} · ${floorMeta.label}`,
    });
  }

  // Include every optional seeded role swap / reinforcement variant by sampling both RNG extremes.
  for (const spawn of [
    ...REGION_CONSTRUCT_ENEMY_SPAWNS,
    ...dealWildsEnemies(() => 0),
    ...dealWildsEnemies(() => 0.9999),
  ]) {
    const name = spawn.nameOverride ?? spawn.presetId;
    const id = getEnemyCompendiumId(name, false);
    if (byId.has(id)) continue;
    const floorKey = inferFloorKeyForX(spawn.point.x);
    const floorMeta = FLOOR_META[floorKey];
    const enemyTier: CompendiumEnemyTier = spawn.isAlpha ? "alpha" : "regular";
    const portrait = spawn.visualSetKey
      ? getEnemyVisualPaths(spawn.visualSetKey)?.portrait
      : undefined;
    const preset = ENEMY_STARTER_PRESETS.find((p) => p.id === spawn.presetId);
    const behavior = preset && ENEMY_MOVEMENT_CATALOG[preset.movementBehavior];
    const roleLabel =
      enemyTier === "regular" && behavior
        ? behavior.label
        : inferEnemyRoleLabel(name, enemyTier, spawn.packRole);

    byId.set(id, {
      accentBg: floorMeta.accentBg,
      accentColor: spawn.accentColorOverride ?? floorMeta.accentColor,
      category: "enemies",
      description:
        spawn.compendiumNote ??
        FIELD_NOTES[name]?.[0] ??
        behavior?.summary ??
        roleLabel,
      enemy: {
        enemyTier,
        floorKey,
        floorLabel: floorMeta.label,
        masteryThreshold: enemyTier === "regular" ? 5 : 2,
        roleLabel,
        veteranNote:
          spawn.compendiumCounterplay ??
          FIELD_NOTES[name]?.[1] ??
          behavior?.counterplay ??
          roleLabel,
      },
      filterGroup: floorKey,
      id,
      imageUrl: portrait,
      mysteryHint:
        enemyTier === "alpha"
          ? `An uncharted Alpha Relic Guardian patrolling ${floorMeta.label.split(" · ")[0]}.`
          : `An uncharted creature roaming ${floorMeta.label.split(" · ")[0]}.`,
      name,
      seenHint: `Encountered in ${floorMeta.label}! Defeat this foe in combat to record its full bestiary entry.`,
      subtitle: `${roleLabel} · ${floorMeta.label}`,
    });
  }

  for (const boss of REGION_CONSTRUCT_BOSS_SPAWNS) {
    const name = boss.nameOverride ?? boss.id;
    const id = getEnemyCompendiumId(name, true);
    if (byId.has(id)) continue;
    const floorKey = inferFloorKeyForX(boss.point.x);
    const floorMeta = FLOOR_META[floorKey];
    const portrait = boss.visualSetKey
      ? getEnemyVisualPaths(boss.visualSetKey)?.portrait
      : undefined;
    const roleLabel = "Tower Floor Boss";

    byId.set(id, {
      accentBg: floorMeta.accentBg,
      accentColor: boss.accentColorOverride ?? floorMeta.accentColor,
      category: "enemies",
      description:
        boss.compendiumNote ?? FIELD_NOTES[name]?.[0] ?? floorMeta.label,
      enemy: {
        enemyTier: "boss",
        floorKey,
        floorLabel: floorMeta.label,
        masteryThreshold: 2,
        roleLabel,
        subtitle: boss.subtitleOverride,
        veteranNote:
          boss.compendiumCounterplay ??
          FIELD_NOTES[name]?.[1] ??
          floorMeta.label,
      },
      filterGroup: "boss",
      id,
      imageUrl: portrait,
      mysteryHint: `A colossal Tower Boss awaiting challengers on ${floorMeta.label.split(" · ")[0]}.`,
      name,
      seenHint: `Awakened in ${floorMeta.label}! Vanquish this Tower Boss to record its full entry.`,
      subtitle: boss.subtitleOverride ?? `${roleLabel} · ${floorMeta.label}`,
    });
  }

  const floorOrder: Record<CompendiumFloorKey, number> = {
    "floor-1": 0,
    "floor-2": 1,
    "floor-3": 2,
    "floor-4": 3,
  };
  const tierOrder: Record<CompendiumEnemyTier, number> = {
    alpha: 1,
    boss: 2,
    regular: 0,
  };

  return Array.from(byId.values()).sort((a, b) => {
    const fA = floorOrder[a.enemy?.floorKey ?? "floor-1"];
    const fB = floorOrder[b.enemy?.floorKey ?? "floor-1"];
    if (fA !== fB) return fA - fB;
    const tA = tierOrder[a.enemy?.enemyTier ?? "regular"];
    const tB = tierOrder[b.enemy?.enemyTier ?? "regular"];
    if (tA !== tB) return tA - tB;
    return a.name.localeCompare(b.name);
  });
}

/** Build relic entries for the field guide. */
function buildRelicEntries(): CompendiumCatalogEntry[] {
  const sorted = Object.values(REGION_ITEMS).sort((a, b) => {
    const rDiff = RARITY_ORDER[a.rarity] - RARITY_ORDER[b.rarity];
    if (rDiff !== 0) return rDiff;
    return a.name.localeCompare(b.name);
  });

  return sorted.map((item) => {
    const rarityLabel = item.rarity === "rare" ? "Rare Relic" : "Relic";
    return {
      accentBg: "#fef3c7",
      accentColor: item.color || "#d97706",
      category: "relics",
      description: item.description,
      filterGroup: item.rarity,
      id: getRelicCompendiumId(item.id),
      imageUrl: "/the-wanderers/pickups/relic-emblem.png",
      mysteryHint: `An undiscovered ${rarityLabel.toLowerCase()} hidden in the Tower. Defeat Alpha Relic Guardians or explore secret chambers.`,
      name: item.name,
      relic: {
        attackBonus: item.attackBonus,
        flavor: item.flavor,
        maxHealthBonus: item.maxHealthBonus,
        moveSpeedBonus: item.moveSpeedBonus,
        rarity: item.rarity,
        relicId: item.id,
        shortTag: item.shortTag,
      },
      seenHint: `Spotted in the Tower! Claim this relic to permanently record its blessing.`,
      subtitle: `${rarityLabel} · ${item.shortTag}`,
    };
  });
}

/** Complete, deterministically ordered Compendium catalog across all 5 categories. */
export const COMPENDIUM_CATALOG: readonly CompendiumCatalogEntry[] = [
  ...buildWeaponEntries(),
  ...buildGemEntries(),
  ...buildEvolutionEntries(),
  ...buildEnemyEntries(),
  ...buildRelicEntries(),
];

/** Fast O(1) lookup map from Compendium entry ID to catalog definition. */
export const COMPENDIUM_CATALOG_BY_ID: Readonly<
  Record<string, CompendiumCatalogEntry>
> = Object.fromEntries(COMPENDIUM_CATALOG.map((entry) => [entry.id, entry]));

/** Pre-grouped Compendium catalog entries keyed by category. */
export const COMPENDIUM_CATALOG_BY_CATEGORY: Readonly<
  Record<CompendiumCategory, readonly CompendiumCatalogEntry[]>
> = {
  enemies: COMPENDIUM_CATALOG.filter((e) => e.category === "enemies"),
  evolutions: COMPENDIUM_CATALOG.filter((e) => e.category === "evolutions"),
  gems: COMPENDIUM_CATALOG.filter((e) => e.category === "gems"),
  relics: COMPENDIUM_CATALOG.filter((e) => e.category === "relics"),
  weapons: COMPENDIUM_CATALOG.filter((e) => e.category === "weapons"),
};

/** Lookup map from normalized enemy name slug to its canonical Compendium ID. */
const ENEMY_ID_BY_SLUG: Readonly<Record<string, string>> = Object.fromEntries(
  COMPENDIUM_CATALOG_BY_CATEGORY.enemies.map((entry) => [
    slugifyCompendiumName(entry.name),
    entry.id,
  ]),
);

/**
 * Resolves a live enemy or boss display name to its canonical Compendium entry ID,
 * or `null` for non-catalog entities (like training dummies or custom lab summons).
 * @param enemyName - Enemy display name from `EnemyInstance.name`
 * @param isBoss - Whether the enemy is a boss
 * @returns Canonical Compendium entry ID or `null`
 */
export function resolveEnemyCompendiumId(
  enemyName: string,
  isBoss = false,
): string | null {
  const direct = getEnemyCompendiumId(enemyName, isBoss);
  if (COMPENDIUM_CATALOG_BY_ID[direct]) return direct;
  const slug = slugifyCompendiumName(enemyName);
  if (ENEMY_ID_BY_SLUG[slug]) return ENEMY_ID_BY_SLUG[slug];
  if (slug.startsWith("alpha-")) {
    const stripped = slug.slice("alpha-".length);
    if (ENEMY_ID_BY_SLUG[stripped]) return ENEMY_ID_BY_SLUG[stripped];
  }
  return null;
}
