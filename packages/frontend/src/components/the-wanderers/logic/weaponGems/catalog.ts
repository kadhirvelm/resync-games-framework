import { ALL_BEAM_PRESET_KEYS, BEAM_PRESET_LABELS } from "../beamSkills";
import {
  type ExtendedMeleeBehaviorKind,
  MELEE_BEHAVIOR_CATALOG,
} from "../meleeBehaviors";
import {
  MELEE_PRESET_LABELS,
  MELEE_WEAPON_CATALOG,
  MELEE_WEAPON_ORDER,
  type MeleePresetKey,
  type MeleeWeaponKind,
} from "../meleeSkills";
import {
  type ExtendedProjectileBehaviorKind,
  PROJECTILE_BEHAVIOR_CATALOG,
} from "../projectileBehaviors";
import {
  RANGED_PRESET_LABELS,
  RANGED_WEAPON_CATALOG,
  RANGED_WEAPON_ORDER,
  type RangedPresetKey,
  type RangedWeaponKind,
} from "../rangedProjectiles";
import { type ExtendedStatusId, STATUS_CATALOG } from "../statusReactions";
import type {
  BeamWeaponKind,
  WeaponBaseDefinition,
  WeaponBaseFamily,
  WeaponGemCut,
  WeaponGemDefinition,
  WeaponGemRarity,
} from "./types";

/** Display metadata for the 3 base weapon families. */
export const WEAPON_FAMILY_META: Record<
  WeaponBaseFamily,
  { accentBg: string; color: string; label: string; tagline: string }
> = {
  beam: {
    accentBg: "#f3e8ff",
    color: "#9333ea",
    label: "Beam",
    tagline: "Focused piercing rays & channeled arcs",
  },
  melee: {
    accentBg: "#ffedd5",
    color: "#ea580c",
    label: "Melee",
    tagline: "Close-range strikes, arcs & weapon arts",
  },
  ranged: {
    accentBg: "#e0f2fe",
    color: "#0284c7",
    label: "Ranged",
    tagline: "Projectiles, volleys & trick-shot payloads",
  },
};

/** Rarity colors matching the Wanderer sketchbook palette. */
export const WEAPON_GEM_RARITY_COLORS: Record<WeaponGemRarity, string> = {
  common: "#64748b",
  epic: "#9333ea",
  rare: "#2563eb",
  relic: "#d97706",
  uncommon: "#16a34a",
};

/** Starter base weapon ID granted to every Wanderer on slot 0 (LMB). */
export const STARTER_WEAPON_BASE_ID = "melee:punch";

/** Beam base weapon catalog (5 distinct beam foci). */
export const BEAM_WEAPON_CATALOG: Record<
  BeamWeaponKind,
  {
    baseBeamWidth: number;
    baseCooldown: number;
    baseManaCost: number;
    color: string;
    description: string;
    name: string;
    rarity: WeaponGemRarity;
    tagline: string;
  }
> = {
  "arc-conduit": {
    baseBeamWidth: 0.65,
    baseCooldown: 0.85,
    baseManaCost: 14,
    color: "#06b6d4",
    description:
      "A humming copper-and-quartz conductor built for snappy piercing lightning rays.",
    name: "Arc Conduit",
    rarity: "rare",
    tagline: "Snappy, low-cost voltaic ray",
  },
  "frost-ray": {
    baseBeamWidth: 0.78,
    baseCooldown: 0.95,
    baseManaCost: 15,
    color: "#38bdf8",
    description:
      "A glacial prism wand that projects a crisp, broad lance of winter light.",
    name: "Glacier Prism",
    rarity: "uncommon",
    tagline: "Wide crystalline beam focus",
  },
  "prism-staff": {
    baseBeamWidth: 0.7,
    baseCooldown: 0.9,
    baseManaCost: 14,
    color: "#a855f7",
    description:
      "Balanced three-faceted staff channeling clean arcane beams ready for any gem mix.",
    name: "Prism Staff",
    rarity: "common",
    tagline: "Versatile arcane beam focus",
  },
  "solar-lance": {
    baseBeamWidth: 0.95,
    baseCooldown: 1.15,
    baseManaCost: 18,
    color: "#f59e0b",
    description:
      "Heavy brass sun-mirror that unleashes a scorching wide corridor of light.",
    name: "Solar Lance",
    rarity: "epic",
    tagline: "Heavy wide sunbeam projector",
  },
  "void-siphon": {
    baseBeamWidth: 0.6,
    baseCooldown: 0.8,
    baseManaCost: 12,
    color: "#7c3aed",
    description:
      "Razor-thin twilight tuning fork with rapid cast cadence for combo gems.",
    name: "Void Siphon",
    rarity: "epic",
    tagline: "Rapid needle-thin twilight ray",
  },
};

export const BEAM_WEAPON_ORDER: readonly BeamWeaponKind[] = [
  "prism-staff",
  "frost-ray",
  "arc-conduit",
  "solar-lance",
  "void-siphon",
];

const MELEE_WEAPON_RARITY: Record<MeleeWeaponKind, WeaponGemRarity> = {
  anchor: "epic",
  claws: "uncommon",
  greatsword: "rare",
  katana: "epic",
  nunchucks: "rare",
  polearm: "rare",
  punch: "common",
  scythe: "epic",
  shield: "uncommon",
  spear: "common",
  "twin-daggers": "uncommon",
  warhammer: "rare",
  whip: "uncommon",
};

const RANGED_WEAPON_RARITY: Record<RangedWeaponKind, WeaponGemRarity> = {
  "arcane-bolt": "common",
  bow: "common",
  chakram: "rare",
  crossbow: "uncommon",
  "grenade-launcher": "relic",
  "hand-cannon": "epic",
  "machine-gun": "rare",
  pistol: "uncommon",
  "repeater-crossbow": "rare",
  shotgun: "rare",
  "skull-cannon": "epic",
  "sniper-rifle": "epic",
  "throwing-cards": "uncommon",
  torches: "uncommon",
};

/** Builds the complete catalog of base weapons across Melee, Ranged, and Beam. */
function buildWeaponBaseCatalog(): Record<string, WeaponBaseDefinition> {
  const catalog: Record<string, WeaponBaseDefinition> = {};

  for (const key of MELEE_WEAPON_ORDER) {
    const spec = MELEE_WEAPON_CATALOG[key];
    const id = `melee:${key}`;
    catalog[id] = {
      baseCooldown: Number(
        Math.max(0.22, 0.55 / spec.speedMultiplier).toFixed(2),
      ),
      baseManaCost: 0,
      color: spec.color,
      description: spec.description,
      family: "melee",
      id,
      name: spec.label,
      rarity: MELEE_WEAPON_RARITY[key],
      tagline: spec.hint,
      weaponKey: key,
    };
  }

  for (const key of RANGED_WEAPON_ORDER) {
    const spec = RANGED_WEAPON_CATALOG[key];
    const id = `ranged:${key}`;
    catalog[id] = {
      baseCooldown: Number(
        Math.max(0.46, 0.72 * (spec.cooldownMultiplier ?? 1)).toFixed(2),
      ),
      baseManaCost: 11,
      color: spec.color,
      description: spec.description,
      family: "ranged",
      id,
      name: spec.label,
      rarity: RANGED_WEAPON_RARITY[key],
      tagline: spec.hint,
      weaponKey: key,
    };
  }

  for (const key of BEAM_WEAPON_ORDER) {
    const spec = BEAM_WEAPON_CATALOG[key];
    const id = `beam:${key}`;
    catalog[id] = {
      baseBeamWidth: spec.baseBeamWidth,
      baseCooldown: spec.baseCooldown,
      baseManaCost: spec.baseManaCost,
      color: spec.color,
      description: spec.description,
      family: "beam",
      id,
      name: spec.name,
      rarity: spec.rarity,
      tagline: spec.tagline,
      weaponKey: key,
    };
  }

  return catalog;
}

/** Lookup map of every base weapon by `id` (`melee:*`, `ranged:*`, `beam:*`). */
export const WEAPON_BASE_CATALOG: Readonly<
  Record<string, WeaponBaseDefinition>
> = buildWeaponBaseCatalog();

/** Ordered list of all base weapons (Melee, Ranged, then Beam). */
export const WEAPON_BASE_LIST: readonly WeaponBaseDefinition[] =
  Object.values(WEAPON_BASE_CATALOG);

/** Curated universal elemental & tactical status gems usable on any weapon family. */
const UNIVERSAL_STATUS_GEM_KEYS: readonly ExtendedStatusId[] = [
  "burn",
  "chill",
  "wet",
  "shock",
  "bleed",
  "poison",
  "oiled",
  "brittle",
  "corrosion",
  "gravity",
  "suspension",
  "stun",
  "petrified",
  "confusion",
  "doom",
  "exposed",
];

const ALL_FAMILIES: readonly WeaponBaseFamily[] = ["melee", "ranged", "beam"];

const GEM_CUT_BY_KIND: Record<WeaponGemDefinition["kind"], WeaponGemCut> = {
  "beam-preset": "prism",
  "melee-behavior": "octagon",
  "melee-preset": "diamond",
  passive: "teardrop",
  "proj-behavior": "marquise",
  "ranged-preset": "hex",
  status: "teardrop",
};

const MELEE_GEM_PALETTE = [
  "#ea580c",
  "#dc2626",
  "#d97706",
  "#e11d48",
  "#b45309",
  "#f97316",
];

const RANGED_GEM_PALETTE = [
  "#0284c7",
  "#2563eb",
  "#0891b2",
  "#4f46e5",
  "#0ea5e9",
  "#14b8a6",
];

const BEAM_GEM_PALETTE = [
  "#9333ea",
  "#7c3aed",
  "#c026d3",
  "#6366f1",
  "#a855f7",
  "#ec4899",
];

/** Builds the complete catalog of installable gems from our Power Lab foundations. */
function buildWeaponGemCatalog(): Record<string, WeaponGemDefinition> {
  const catalog: Record<string, WeaponGemDefinition> = {};

  // 1. Melee Preset Gems
  const meleePresetKeys = Object.keys(MELEE_PRESET_LABELS) as MeleePresetKey[];
  meleePresetKeys.forEach((key, idx) => {
    const meta = MELEE_PRESET_LABELS[key];
    const id = `gem:melee-preset:${key}`;
    catalog[id] = {
      color: MELEE_GEM_PALETTE[idx % MELEE_GEM_PALETTE.length] ?? "#ea580c",
      compatibleFamilies: ["melee"],
      cut: GEM_CUT_BY_KIND["melee-preset"],
      description: meta.hint,
      featureId: `melee-preset:${key}`,
      id,
      key,
      kind: "melee-preset",
      name: `${meta.label} Gem`,
      rarity: idx % 3 === 0 ? "rare" : "uncommon",
      tagline: meta.hint,
    };
  });

  // 2. Extended Melee Behavior Gems
  const meleeBehaviorKeys = Object.keys(
    MELEE_BEHAVIOR_CATALOG,
  ) as ExtendedMeleeBehaviorKind[];
  meleeBehaviorKeys.forEach((key, idx) => {
    const meta = MELEE_BEHAVIOR_CATALOG[key];
    const id = `gem:melee-behavior:${key}`;
    catalog[id] = {
      color:
        MELEE_GEM_PALETTE[(idx + 2) % MELEE_GEM_PALETTE.length] ?? "#ea580c",
      compatibleFamilies: ["melee"],
      cut: GEM_CUT_BY_KIND["melee-behavior"],
      description: meta.hint,
      featureId: `melee-behavior:${key}`,
      id,
      key,
      kind: "melee-behavior",
      name: `${meta.label} Gem`,
      rarity: idx % 4 === 0 ? "epic" : "rare",
      tagline: meta.hint,
    };
  });

  // 3. Ranged Preset Gems
  const rangedPresetKeys = Object.keys(
    RANGED_PRESET_LABELS,
  ) as RangedPresetKey[];
  rangedPresetKeys.forEach((key, idx) => {
    const meta = RANGED_PRESET_LABELS[key];
    const id = `gem:ranged-preset:${key}`;
    catalog[id] = {
      color: RANGED_GEM_PALETTE[idx % RANGED_GEM_PALETTE.length] ?? "#0284c7",
      compatibleFamilies: ["ranged"],
      cut: GEM_CUT_BY_KIND["ranged-preset"],
      description: meta.hint,
      featureId: `ranged-preset:${key}`,
      id,
      key,
      kind: "ranged-preset",
      name: `${meta.label} Gem`,
      rarity:
        key === "orbitGuard" || key === "chainLightning" ? "epic" : "uncommon",
      tagline: meta.hint,
    };
  });

  // 4. Extended Projectile Behavior Gems
  const projBehaviorKeys = Object.keys(
    PROJECTILE_BEHAVIOR_CATALOG,
  ) as ExtendedProjectileBehaviorKind[];
  projBehaviorKeys.forEach((key, idx) => {
    const meta = PROJECTILE_BEHAVIOR_CATALOG[key];
    const id = `gem:proj-behavior:${key}`;
    catalog[id] = {
      color:
        RANGED_GEM_PALETTE[(idx + 3) % RANGED_GEM_PALETTE.length] ?? "#0284c7",
      compatibleFamilies: ["ranged"],
      cut: GEM_CUT_BY_KIND["proj-behavior"],
      description: meta.hint,
      featureId: `proj-behavior:${key}`,
      id,
      key,
      kind: "proj-behavior",
      name: `${meta.label} Gem`,
      rarity: idx % 4 === 0 ? "epic" : "rare",
      tagline: meta.hint,
    };
  });

  // 5. Beam Preset Gems
  ALL_BEAM_PRESET_KEYS.forEach((key, idx) => {
    const meta = BEAM_PRESET_LABELS[key];
    const id = `gem:beam-preset:${key}`;
    catalog[id] = {
      color: BEAM_GEM_PALETTE[idx % BEAM_GEM_PALETTE.length] ?? "#9333ea",
      compatibleFamilies: ["beam"],
      cut: GEM_CUT_BY_KIND["beam-preset"],
      description: meta.hint,
      featureId: `beam-preset:${key}`,
      id,
      key,
      kind: "beam-preset",
      name: `${meta.label} Gem`,
      rarity: key === "overflow" || key === "sweeping" ? "epic" : "rare",
      tagline: meta.hint,
    };
  });

  // 6. Universal Elemental & Status Gems (fit Melee, Ranged, and Beam!)
  for (const statusKey of UNIVERSAL_STATUS_GEM_KEYS) {
    const meta = STATUS_CATALOG[statusKey];
    const id = `gem:status:${statusKey}`;
    catalog[id] = {
      color: meta.color,
      compatibleFamilies: ALL_FAMILIES,
      cut: GEM_CUT_BY_KIND.status,
      description: `Infuses hits with ${meta.label}: ${meta.hint}.`,
      featureId: `status:${statusKey}`,
      id,
      key: statusKey,
      kind: "status",
      name: `${meta.label} Gem`,
      rarity:
        statusKey === "doom" ||
        statusKey === "gravity" ||
        statusKey === "suspension"
          ? "epic"
          : "uncommon",
      tagline: meta.hint,
    };
  }

  // 7. Rare Universal Siphon Gem (very low 1% lifesteal on weapon hits only)
  catalog["gem:passive:blood-clemency"] = {
    color: "#dc2626",
    compatibleFamilies: ALL_FAMILIES,
    cut: GEM_CUT_BY_KIND.passive,
    description: "Restores 1% of damage dealt by this weapon as Health.",
    featureId: "passive:blood-clemency",
    id: "gem:passive:blood-clemency",
    key: "blood-clemency",
    kind: "passive",
    name: "Siphon Gem",
    rarity: "rare",
    tagline: "1% lifesteal on weapon hits",
  };

  return catalog;
}

/** Lookup map of every installable weapon gem by `id`. */
export const WEAPON_GEM_CATALOG: Readonly<Record<string, WeaponGemDefinition>> =
  buildWeaponGemCatalog();

/** Ordered list of all installable weapon gems. */
export const WEAPON_GEM_LIST: readonly WeaponGemDefinition[] =
  Object.values(WEAPON_GEM_CATALOG);

/**
 * Looks up a base weapon blueprint by its canonical `id`.
 * @param baseId - Weapon base ID (e.g. `"melee:sword"`, `"ranged:bow"`, `"beam:prism-staff"`)
 * @returns Weapon blueprint or `undefined`
 */
export function getWeaponBaseById(
  baseId: string,
): WeaponBaseDefinition | undefined {
  return WEAPON_BASE_CATALOG[baseId];
}

/**
 * Looks up a gem blueprint by its canonical `id`.
 * @param gemId - Gem ID (e.g. `"gem:ranged-preset:orbit"`, `"gem:status:burn"`)
 * @returns Gem blueprint or `undefined`
 */
export function getWeaponGemById(
  gemId: string,
): WeaponGemDefinition | undefined {
  return WEAPON_GEM_CATALOG[gemId];
}

/**
 * Returns all base weapons belonging to the given family.
 * @param family - `"melee"`, `"ranged"`, or `"beam"`
 * @returns Filtered list of base weapon blueprints
 */
export function getWeaponsByFamily(
  family: WeaponBaseFamily,
): readonly WeaponBaseDefinition[] {
  return WEAPON_BASE_LIST.filter((w) => w.family === family);
}

/**
 * Returns all gems compatible with the given weapon family (including universal status gems).
 * @param family - `"melee"`, `"ranged"`, or `"beam"`
 * @returns Filtered list of gem blueprints
 */
export function getGemsForFamily(
  family: WeaponBaseFamily,
): readonly WeaponGemDefinition[] {
  return WEAPON_GEM_LIST.filter((g) => g.compatibleFamilies.includes(family));
}
