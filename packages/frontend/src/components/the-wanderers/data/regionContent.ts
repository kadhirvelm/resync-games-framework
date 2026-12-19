import type { GridPoint } from "../logic/wandererSimulation";

/** Evolution affinity path chosen by picking 1 of 3 options at a wild boost altar. */
export type AffinityPath = "ember" | "frost" | "verdant";

/** One of the three branching evolution choices offered by a Wild Evolution Boost. */
export interface EvolutionChoiceOption {
  accentBg: string;
  color: string;
  id: AffinityPath;
  mechanicalNote: string;
  name: string;
  scaleLabel: string;
  tagline: string;
  visualNote: string;
}

/** Three distinct evolution paths offered when touching a Wild Evolution Altar. */
export const EVOLUTION_CHOICES: readonly [
  EvolutionChoiceOption,
  EvolutionChoiceOption,
  EvolutionChoiceOption,
] = [
  {
    accentBg: "#ffedd5",
    color: "#f97316",
    id: "ember",
    mechanicalNote:
      "+22% Base ATK & Burn DoT (0.35× Base ATK/s), trade-off: -0.2 Speed.",
    name: "Ember Giant",
    scaleLabel: "Heavy (118%)",
    tagline: "Towering apex bruiser",
    visualNote: "Blazing flame horns, heavy frame & ember aura",
  },
  {
    accentBg: "#e0f2fe",
    color: "#38bdf8",
    id: "frost",
    mechanicalNote:
      "Attacks Chill (-45% enemy speed) + 0.25× Base ATK shatter & +0.45 Speed.",
    name: "Frost Wisp",
    scaleLabel: "Nimble (88%)",
    tagline: "Swift crystal-ringed striker",
    visualNote: "Orbiting ice shards, compact agile form & frost halo",
  },
  {
    accentBg: "#dcfce7",
    color: "#22c55e",
    id: "verdant",
    mechanicalNote:
      "Attacks siphon life (+4 HP on hit, scaling with Base ATK) & +25 Max HP.",
    name: "Verdant Warden",
    scaleLabel: "Sturdy (106%)",
    tagline: "Antlered meadow guardian",
    visualNote: "Sprouting leaf antlers, emerald wreath & drifting spores",
  },
];

/** Active boost ability identifiers mapped onto the bottom ability bar. */
export type BoostAbilityId = "ink-nova";

/** Rarity tier for curated world relics. */
export type ItemRarity = "rare" | "relic";

/** Fixed-upgrade item found in the world (same bonus every run). */
export interface ItemDefinition {
  attackBonus: number;
  color: string;
  description: string;
  flavor: string;
  id: string;
  maxHealthBonus: number;
  moveSpeedBonus: number;
  name: string;
  rarity: ItemRarity;
  shortTag: string;
}

/** Static placement of a world item on the map. */
export interface WorldItemSpawn {
  hidden?: boolean;
  id: string;
  itemId: string;
  point: GridPoint;
}

/** Wild boost that grants either a branching affinity evolution or an active ability. */
export interface BoostDefinition {
  abilityId?: BoostAbilityId;
  affinity?: AffinityPath;
  color: string;
  description: string;
  id: string;
  kind: "ability" | "evolution";
  name: string;
  shortTag: string;
}

/** Static placement of a wild boost shrine on the map. */
export interface WorldBoostSpawn {
  boostId: string;
  id: string;
  point: GridPoint;
}

/** Curated enemy archetype definition. */
export interface EnemyArchetype {
  aggroRadius: number;
  attackCooldownSeconds: number;
  attackDamage: number;
  attackRange: number;
  bodyColor: string;
  isBoss: boolean;
  kind: "meadow-boss" | "slime" | "sprite";
  leashRadius: number;
  maxHealth: number;
  moveSpeed: number;
  name: string;
  projectileSpeed: number;
  radius: number;
  ring: 1 | 2 | 3;
  slamRadius: number;
  telegraphSeconds: number;
  xpReward: number;
}

/** Static enemy placement in the curated region. */
export interface WorldEnemySpawn {
  id: string;
  isAlpha?: boolean;
  kind: EnemyArchetype["kind"];
  point: GridPoint;
}

/** Forageable wild flora cluster for safe scavenging (HP + small XP). */
export interface ForageSpot {
  healAmount: number;
  id: string;
  name: string;
  point: GridPoint;
  xpAmount: number;
}

/** Baked-in world lore marker discovered by walking close to it. */
export interface LoreSpot {
  id: string;
  point: GridPoint;
  radius: number;
  text: string;
  title: string;
}

/**
 * Visual descriptor for character stages 1–4.
 * Hand-drawn stage sprites can replace `spriteSrc` per level later without
 * touching simulation logic.
 */
export interface CharacterVisualStage {
  auraColor: string;
  crestCount: number;
  label: string;
  scaleBonus: number;
  stage: 1 | 2 | 3 | 4;
}

/** Stage 1–4 visual progression table for the base wanderer. */
export const CHARACTER_VISUAL_STAGES: readonly [
  CharacterVisualStage,
  CharacterVisualStage,
  CharacterVisualStage,
  CharacterVisualStage,
] = [
  {
    auraColor: "rgba(232, 156, 61, 0)",
    crestCount: 0,
    label: "Stage I · Wanderer",
    scaleBonus: 1,
    stage: 1,
  },
  {
    auraColor: "rgba(232, 156, 61, 0.22)",
    crestCount: 1,
    label: "Stage II · Seeker",
    scaleBonus: 1.04,
    stage: 2,
  },
  {
    auraColor: "rgba(245, 158, 11, 0.3)",
    crestCount: 2,
    label: "Stage III · Wayfarer",
    scaleBonus: 1.08,
    stage: 3,
  },
  {
    auraColor: "rgba(234, 179, 8, 0.38)",
    crestCount: 3,
    label: "Stage IV · Ascendant",
    scaleBonus: 1.12,
    stage: 4,
  },
];

/** Fixed-upgrade rare relics curated for Region 1 (Sunlit Meadow). */
export const REGION_ITEMS: Record<string, ItemDefinition> = {
  "clover-locket": {
    attackBonus: 0,
    color: "#34d399",
    description: "+35 Max HP & full heal burst",
    flavor:
      "A tarnished brass locket enclosing a pressed four-leaf clover. Someone kept it close.",
    id: "clover-locket",
    maxHealthBonus: 35,
    moveSpeedBonus: 0,
    name: "Clover Locket",
    rarity: "rare",
    shortTag: "+35 HP",
  },
  "iron-rebar-blade": {
    attackBonus: 7,
    color: "#f59e0b",
    description: "+7 Attack",
    flavor:
      "A snapped rod of ribbed steel wrapped in cloth tape — surprisingly balanced.",
    id: "iron-rebar-blade",
    maxHealthBonus: 0,
    moveSpeedBonus: 0,
    name: "Ribbed Steel Rod",
    rarity: "rare",
    shortTag: "+7 ATK",
  },
  "sunstone-core": {
    attackBonus: 10,
    color: "#fb923c",
    description: "+10 Attack, +25 Max HP, +0.6 Speed",
    flavor:
      "A warm amber shard humming faintly like distant power lines before a storm.",
    id: "sunstone-core",
    maxHealthBonus: 25,
    moveSpeedBonus: 0.6,
    name: "Sunstone Relic",
    rarity: "relic",
    shortTag: "+10 ATK · +25 HP · +0.6 SPD",
  },
};

/** Curated static rare item pedestals (fewer, higher impact). */
export const REGION_ITEM_SPAWNS: readonly WorldItemSpawn[] = [
  {
    id: "item-rebar-blade",
    itemId: "iron-rebar-blade",
    point: { x: 5.4, y: -2.4 },
  },
  {
    id: "item-clover-locket",
    itemId: "clover-locket",
    point: { x: 13.4, y: -4.6 },
  },
  {
    hidden: true,
    id: "item-sunstone-core",
    itemId: "sunstone-core",
    point: { x: 20.4, y: -3.6 },
  },
];

/** Wild boosts: 1-of-3 evolution altar + tacked-on active ability. */
export const REGION_BOOSTS: Record<string, BoostDefinition> = {
  "ink-nova": {
    abilityId: "ink-nova",
    color: "#a855f7",
    description: "Unlocks [1] Ink Nova · Burst scales with Base Attack",
    id: "ink-nova",
    kind: "ability",
    name: "Ink Nova",
    shortTag: "[1] Ink Nova",
  },
  "wild-evolution": {
    color: "#eab308",
    description: "Choose 1 of 3 evolutions to transform your form & attacks",
    id: "wild-evolution",
    kind: "evolution",
    name: "Evolution Altar",
    shortTag: "Choose 1 of 3",
  },
};

/** Static boost shrine placements for Region 1. */
export const REGION_BOOST_SPAWNS: readonly WorldBoostSpawn[] = [
  {
    boostId: "wild-evolution",
    id: "boost-wild-evolution",
    point: { x: 8.6, y: -8.8 },
  },
  {
    boostId: "ink-nova",
    id: "boost-ink-nova",
    point: { x: 10.4, y: -12.8 },
  },
];

/** Curated enemy archetypes for Region 1 (2 simple enemies + 1 simple boss). */
export const ENEMY_ARCHETYPES: Record<EnemyArchetype["kind"], EnemyArchetype> =
  {
    "meadow-boss": {
      aggroRadius: 7.5,
      attackCooldownSeconds: 2.1,
      attackDamage: 24,
      attackRange: 2.8,
      bodyColor: "#658354",
      isBoss: true,
      kind: "meadow-boss",
      leashRadius: 11,
      maxHealth: 420,
      moveSpeed: 1.95,
      name: "Meadow Golem",
      projectileSpeed: 0,
      radius: 1.05,
      ring: 3,
      slamRadius: 3.1,
      telegraphSeconds: 0.8,
      xpReward: 180,
    },
    slime: {
      aggroRadius: 5.5,
      attackCooldownSeconds: 1.35,
      attackDamage: 12,
      attackRange: 1.25,
      bodyColor: "#6db784",
      isBoss: false,
      kind: "slime",
      leashRadius: 9,
      maxHealth: 62,
      moveSpeed: 1.65,
      name: "Ink Slime",
      projectileSpeed: 0,
      radius: 0.5,
      ring: 1,
      slamRadius: 1.35,
      telegraphSeconds: 0.48,
      xpReward: 28,
    },
    sprite: {
      aggroRadius: 6.8,
      attackCooldownSeconds: 1.8,
      attackDamage: 16,
      attackRange: 4.8,
      bodyColor: "#d97757",
      isBoss: false,
      kind: "sprite",
      leashRadius: 10.5,
      maxHealth: 96,
      moveSpeed: 2.25,
      name: "Bramble Sprite",
      projectileSpeed: 6.4,
      radius: 0.46,
      ring: 2,
      slamRadius: 0,
      telegraphSeconds: 0.55,
      xpReward: 48,
    },
  };

/** Deliberately placed enemies in concentric rings from Origin Clearing to Sunlit Meadow. */
export const REGION_ENEMY_SPAWNS: readonly WorldEnemySpawn[] = [
  // Inner Ring (Ring 1 — Ink Slimes)
  { id: "slime-1", kind: "slime", point: { x: 7.2, y: -3.5 } },
  { id: "slime-2", kind: "slime", point: { x: 5.4, y: -7.8 } },
  { id: "slime-3", kind: "slime", point: { x: 9.6, y: -2.2 } },
  { id: "slime-4", kind: "slime", point: { x: -5.5, y: -5.2 } },
  // Outer Ring (Ring 2 — Bramble Sprites, Alpha Predator & flanking Slimes)
  { id: "sprite-1", kind: "sprite", point: { x: 13.8, y: -6.4 } },
  { id: "sprite-2", kind: "sprite", point: { x: 12.2, y: -12.4 } },
  {
    id: "sprite-3",
    isAlpha: true,
    kind: "sprite",
    point: { x: 17.2, y: -6.8 },
  },
  { id: "slime-5", kind: "slime", point: { x: 14.5, y: -9.5 } },
  { id: "slime-6", kind: "slime", point: { x: 8.5, y: -13.2 } },
  // Region Boss (Sunlit Meadow Glade)
  {
    id: "boss-meadow-golem",
    kind: "meadow-boss",
    point: { x: 17.5, y: -12.5 },
  },
];

/**
 * Curated forageable Sunberry clusters — safe wild sustenance for low-HP
 * scavenging vs high-risk predator hunting (Everything is Crab ecosystem rule).
 */
export const REGION_FORAGE_SPOTS: readonly ForageSpot[] = [
  {
    healAmount: 10,
    id: "forage-1",
    name: "Sunberry Cluster",
    point: { x: 3.4, y: -4.6 },
    xpAmount: 10,
  },
  {
    healAmount: 10,
    id: "forage-2",
    name: "Sunberry Cluster",
    point: { x: 9.8, y: -5.4 },
    xpAmount: 10,
  },
  {
    healAmount: 12,
    id: "forage-3",
    name: "Dewcap Mushroom",
    point: { x: 6.4, y: -12.2 },
    xpAmount: 12,
  },
  {
    healAmount: 12,
    id: "forage-4",
    name: "Sunberry Cluster",
    point: { x: 15.8, y: -9.8 },
    xpAmount: 12,
  },
  {
    healAmount: 14,
    id: "forage-5",
    name: "Golden Dewcap",
    point: { x: 11.2, y: 3.6 },
    xpAmount: 14,
  },
];

/**
 * Baked-in world lore fragments discovered through exploration.
 * Per the Wanderer lore doc: the post-apocalyptic Earth setting is a slow-burn
 * secret pieced together from small clues — never announced outright.
 */
export const REGION_LORE_SPOTS: readonly LoreSpot[] = [
  {
    id: "lore-containment-post",
    point: { x: 2.3, y: 1.2 },
    radius: 2.1,
    text: "Stamped into the wood: 'SECTOR 01 — CONTAINMENT DIRECTIVE. Clear the pocket. No extraction until the perimeter holds.'",
    title: "Containment Marker",
  },
  {
    id: "lore-rusted-sign",
    point: { x: 10.2, y: -7.6 },
    radius: 2.3,
    text: "Bent green sheet metal half-swallowed by meadow roots. Faded white block letters still read: 'SPEED LIMIT 3'… the rest is rusted away.",
    title: "Half-Buried Metal Sign",
  },
  {
    id: "lore-brass-casings",
    point: { x: 14.8, y: -11.2 },
    radius: 2.3,
    text: "Dozens of tiny hollow brass cylinders packed into the soil around a glassed crater. Whatever came through stopped bleeding from lead.",
    title: "Tarnished Brass Casings",
  },
  {
    id: "lore-glass-slab",
    point: { x: 19.6, y: -3.9 },
    radius: 2.3,
    text: "A pocket-sized black glass mirror with a bitten fruit etched on the back. Scratched beside it: 'The others left through the sky. Someone had to stay.'",
    title: "Cracked Glass Slab",
  },
];

/**
 * Returns the visual stage descriptor for a given character level (clamped 1–4).
 * @param level - Current character level
 * @returns Visual stage descriptor for rendering
 */
export function getCharacterVisualStage(level: number): CharacterVisualStage {
  const index = Math.min(
    CHARACTER_VISUAL_STAGES.length - 1,
    Math.max(0, Math.floor(level) - 1),
  );
  return CHARACTER_VISUAL_STAGES[index] ?? CHARACTER_VISUAL_STAGES[0];
}
